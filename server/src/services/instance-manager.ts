import Docker from 'dockerode';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { Instance, InstanceStats } from '../types';
import { instanceRegistry } from './instance-registry';

const docker = new Docker();
const QLEVER_IMAGE = 'adfreiburg/qlever';

/**
 * Detect the RDF file format from file extensions.
 * All files must be the same format. Supports: ttl, nt, nq.
 */
function detectFileFormat(files: string[]): string {
  const extToFormat: Record<string, string> = {
    '.ttl': 'ttl',
    '.nt': 'nt',
    '.nq': 'nq',
  };

  const formats = new Set(
    files.map(f => {
      const ext = path.extname(f).toLowerCase();
      return extToFormat[ext] || 'ttl'; // default to ttl
    })
  );

  if (formats.size > 1) {
    console.warn('⚠️ Mixed file formats detected, using the first file\'s format');
  }

  const ext = path.extname(files[0]).toLowerCase();
  return extToFormat[ext] || 'ttl';
}

export async function checkDockerAvailable(): Promise<boolean> {
  try {
    await docker.ping();
    return true;
  } catch {
    return false;
  }
}

export async function ensureQleverImage(): Promise<void> {
  try {
    await docker.getImage(QLEVER_IMAGE).inspect();
    console.log('✅ QLever image already available');
  } catch {
    console.log('📥 Pulling QLever image (this may take a few minutes)...');
    
    await new Promise<void>((resolve, reject) => {
      docker.pull(QLEVER_IMAGE, (err: Error | null, stream: NodeJS.ReadableStream | undefined) => {
        if (err) {
          reject(err);
          return;
        }
        if (!stream) {
          reject(new Error('No stream returned from Docker pull'));
          return;
        }
        docker.modem.followProgress(stream, (err: Error | null) => {
          if (err) reject(err);
          else resolve();
        });
      });
    });
    console.log('✅ QLever image pulled successfully');
  }
}

/**
 * Build index and start server for a new instance
 */
export async function createAndStartInstance(
  instanceId: string,
  files: string[],
  dataDir: string
): Promise<string> {
  const instance = instanceRegistry.get(instanceId);
  if (!instance) {
    throw new Error(`Instance ${instanceId} not found`);
  }

  const workDir = instance.datasetPath;
  
  // Create work directory
  if (!fs.existsSync(workDir)) {
    fs.mkdirSync(workDir, { recursive: true });
  }

  // Update status to indexing
  instanceRegistry.update(instanceId, { status: 'indexing' });

  try {
    // Copy each input file separately to the work directory (do NOT concatenate!)
    // Concatenating TTL files causes QLever's parallel parser to fail when it
    // encounters @prefix declarations in the middle of the stream.
    const containerInputFiles: string[] = [];
    for (let i = 0; i < files.length; i++) {
      const srcFile = files[i];
      const ext = path.extname(srcFile).toLowerCase();
      const destName = `input_${i}${ext}`;
      fs.copyFileSync(srcFile, path.join(workDir, destName));
      containerInputFiles.push(`/data/${destName}`);
    }

    // Detect file format from extensions
    const fileFormat = detectFileFormat(files);

    // Create settings.json for IndexBuilderMain
    // Note: input-files is NOT read by IndexBuilderMain binary directly;
    // it's only used by the QLever Python orchestrator. We pass files via CLI.
    const settingsJson = {
      "prefixes-external": [],
      "ascii-prefixes-only": false,
      "num-triples-per-batch": 100000
    };
    
    fs.writeFileSync(
      path.join(workDir, `${instance.name}.settings.json`), 
      JSON.stringify(settingsJson, null, 2)
    );

    // Build the glob pattern for input files (e.g. /data/input_*.nq)
    const inputExt = path.extname(files[0]).toLowerCase();
    const inputGlob = `/data/input_*${inputExt}`;

    console.log(`📝 [${instance.name}] Building index for ${files.length} file(s) (format: ${fileFormat}, glob: ${inputGlob})...`);

    // Build index
    // We use sh -c as entrypoint so the glob pattern gets shell-expanded
    const uid = process.getuid?.() || 1000;
    const gid = process.getgid?.() || 1000;
    
    // IMPORTANT: don't hard-code a path like `/qlever/IndexBuilderMain`.
    // Newer `adfreiburg/qlever` images ship the binary in `/app/` (and put
    // it on $PATH), while older tags kept it in `/qlever/`. Calling it by
    // bare name lets the shell resolve it via $PATH regardless of the tag,
    // and we fall back to the old path for really old images.
    const indexCmd =
      `(command -v IndexBuilderMain >/dev/null 2>&1 && IndexBuilderMain ` +
      `|| /app/IndexBuilderMain 2>/dev/null ` +
      `|| /qlever/IndexBuilderMain)` +
      ` --index-basename /data/${instance.name}` +
      ` --settings-file /data/${instance.name}.settings.json` +
      ` --kg-input-file ${inputGlob}` +
      ` --file-format ${fileFormat}`;

    const indexContainer = await docker.createContainer({
      Image: QLEVER_IMAGE,
      Entrypoint: ['sh', '-c'],
      Cmd: [indexCmd],
      User: `${uid}:${gid}`,
      WorkingDir: '/data',
      HostConfig: {
        Binds: [`${workDir}:/data:rw`],
      },
    });

    await indexContainer.start();

    // Capture the log stream: stream to console (live) AND keep the tail
    // so we can surface it in the error message if the build fails. Without
    // this the user only sees "Index building failed with code 127" with no
    // hint of what actually went wrong inside the container.
    const logStream = await indexContainer.logs({
      follow: true,
      stdout: true,
      stderr: true,
    });

    const logTail: string[] = [];
    const MAX_TAIL_LINES = 80;
    logStream.on('data', (chunk) => {
      const text = chunk.toString();
      console.log(`[${instance.name} Index]`, text);
      // Keep last N lines for the error message
      const lines = text.split('\n').filter((l: string) => l.length > 0);
      for (const line of lines) {
        logTail.push(line);
        if (logTail.length > MAX_TAIL_LINES) logTail.shift();
      }
    });

    const indexResult = await indexContainer.wait();
    await indexContainer.remove();

    if (indexResult.StatusCode !== 0) {
      const code = indexResult.StatusCode;
      const hint =
        code === 127
          ? ' (exit 127 = "command not found" in container; likely Docker VM disk full, ' +
            'a missing binary in the QLever image, or a broken glob)'
          : code === 137
          ? ' (exit 137 = SIGKILL, usually OOM — give Docker more memory)'
          : '';
      const tail = logTail.length
        ? `\n\n── Last ${logTail.length} log line(s) from QLever IndexBuilder ──\n` +
          logTail.join('\n')
        : '';
      throw new Error(`Index building failed with code ${code}${hint}${tail}`);
    }

    console.log(`✅ [${instance.name}] Index built successfully`);

    // Start the server
    return await startInstance(instanceId);

  } catch (error) {
    instanceRegistry.update(instanceId, { 
      status: 'error',
      error: error instanceof Error ? error.message : 'Unknown error'
    });
    throw error;
  }
}

/**
 * Start an existing instance (resume from stopped state)
 */
export async function startInstance(instanceId: string): Promise<string> {
  const instance = instanceRegistry.get(instanceId);
  if (!instance) {
    throw new Error(`Instance ${instanceId} not found`);
  }

  // Check if index files exist
  const indexFiles = fs.readdirSync(instance.datasetPath);
  const hasIndex = indexFiles.some(f => f.includes(instance.name) && !f.endsWith('.ttl'));
  
  if (!hasIndex) {
    throw new Error('Index files not found. Instance needs to be rebuilt.');
  }

  console.log(`🚀 [${instance.name}] Starting QLever server on port ${instance.port}...`);
  
  const uid = process.getuid?.() || 1000;
  const gid = process.getgid?.() || 1000;
  
  const containerName = `qlever-${instanceId}`;
  
  // Remove existing container with same name if it exists
  try {
    const oldContainer = docker.getContainer(containerName);
    await oldContainer.remove({ force: true });
  } catch {
    // Container doesn't exist, that's fine
  }

  // Same reasoning as for IndexBuilderMain: resolve the binary via $PATH
  // (with fallbacks to /app/ and /qlever/) so we work across image versions.
  const serverCmd =
    `exec "$(command -v ServerMain 2>/dev/null ` +
    `|| (test -x /app/ServerMain && echo /app/ServerMain) ` +
    `|| echo /qlever/ServerMain)" ` +
    `--index-basename /data/${instance.name} ` +
    `-j 4 ` +
    `--port ${instance.port} ` +
    `-s 30s ` +
    `-m 2G ` +
    `-c 1G`;

  const serverContainer = await docker.createContainer({
    name: containerName,
    Image: QLEVER_IMAGE,
    Entrypoint: ['sh', '-c'],
    Cmd: [serverCmd],
    User: `${uid}:${gid}`,
    WorkingDir: '/data',
    ExposedPorts: {
      [`${instance.port}/tcp`]: {},
    },
    HostConfig: {
      Binds: [`${instance.datasetPath}:/data:rw`],
      PortBindings: {
        [`${instance.port}/tcp`]: [{ HostPort: String(instance.port) }],
      },
      AutoRemove: false,
    },
  });

  await serverContainer.start();
  
  // Stream server logs
  const serverLogStream = await serverContainer.logs({
    follow: true,
    stdout: true,
    stderr: true
  });
  
  serverLogStream.on('data', (chunk) => {
    console.log(`[${instance.name} Server]`, chunk.toString());
  });
  
  // Monitor container status
  setTimeout(async () => {
    try {
      const containerInfo = await serverContainer.inspect();
      if (containerInfo.State.Status === 'exited') {
        console.error(`❌ [${instance.name}] Server container exited with code ${containerInfo.State.ExitCode}`);
        instanceRegistry.update(instanceId, { 
          status: 'error',
          error: `Container exited with code ${containerInfo.State.ExitCode}`
        });
      }
    } catch (err) {
      console.error(`Error checking container status for ${instance.name}:`, err);
    }
  }, 2000);
  
  // Update instance
  instanceRegistry.update(instanceId, {
    containerId: serverContainer.id,
    status: 'running',
    lastStarted: Date.now(),
    error: undefined
  });

  const endpointUrl = `http://localhost:${instance.port}`;
  console.log(`✅ [${instance.name}] Server started at ${endpointUrl}`);
  
  return endpointUrl;
}

/**
 * Stop an instance
 */
export async function stopInstance(instanceId: string): Promise<void> {
  const instance = instanceRegistry.get(instanceId);
  if (!instance) {
    throw new Error(`Instance ${instanceId} not found`);
  }

  if (!instance.containerId) {
    console.log(`ℹ️ [${instance.name}] No container running`);
    return;
  }

  try {
    const container = docker.getContainer(instance.containerId);
    await container.stop();
    await container.remove();
    console.log(`✅ [${instance.name}] Server stopped`);
  } catch (err) {
    console.error(`Error stopping container for ${instance.name}:`, err);
  } finally {
    instanceRegistry.update(instanceId, {
      containerId: null,
      status: 'stopped'
    });
  }
}

/**
 * Delete an instance (stop + remove files + delete from registry)
 */
export async function deleteInstance(instanceId: string): Promise<void> {
  const instance = instanceRegistry.get(instanceId);
  if (!instance) {
    throw new Error(`Instance ${instanceId} not found`);
  }

  // Stop container if running
  if (instance.containerId) {
    await stopInstance(instanceId);
  }

  // Remove index files
  if (fs.existsSync(instance.datasetPath)) {
    fs.rmSync(instance.datasetPath, { recursive: true, force: true });
    console.log(`🗑️ [${instance.name}] Removed index files`);
  }

  // Remove history file
  const historyFile = path.join(__dirname, '../../data/history', `${instanceId}.json`);
  if (fs.existsSync(historyFile)) {
    fs.unlinkSync(historyFile);
  }

  // Delete from registry
  instanceRegistry.delete(instanceId);
  
  console.log(`✅ [${instance.name}] Instance deleted`);
}

/**
 * Get stats for a specific instance
 */
export async function getInstanceStats(instanceId: string): Promise<InstanceStats> {
  const instance = instanceRegistry.get(instanceId);
  if (!instance || !instance.containerId) {
    return { cpu: 0, memMB: 0, uptimeSec: 0, triples: instance?.triples || 0 };
  }

  try {
    const container = docker.getContainer(instance.containerId);
    const stats = await container.stats({ stream: false });
    
    // Calculate CPU percentage
    const cpuDelta = stats.cpu_stats.cpu_usage.total_usage - stats.precpu_stats.cpu_usage.total_usage;
    const systemDelta = stats.cpu_stats.system_cpu_usage - stats.precpu_stats.system_cpu_usage;
    const cpuPercent = (cpuDelta / systemDelta) * stats.cpu_stats.online_cpus * 100;

    // Calculate memory in MB
    const memMB = stats.memory_stats.usage / (1024 * 1024);

    // Calculate uptime
    const uptimeSec = instance.lastStarted 
      ? Math.floor((Date.now() - instance.lastStarted) / 1000)
      : 0;

    return {
      cpu: Math.round(cpuPercent * 100) / 100,
      memMB: Math.round(memMB * 100) / 100,
      uptimeSec,
      triples: instance.triples || 0
    };
  } catch {
    return { cpu: 0, memMB: 0, uptimeSec: 0, triples: instance.triples || 0 };
  }
}

/**
 * Count triples for an instance
 */
export async function countInstanceTriples(instanceId: string): Promise<number> {
  const instance = instanceRegistry.get(instanceId);
  if (!instance || instance.status !== 'running') {
    return 0;
  }

  try {
    const endpointUrl = `http://localhost:${instance.port}`;
    const query = 'SELECT (COUNT(*) AS ?c) WHERE { ?s ?p ?o } LIMIT 1';
    const response = await fetch(`${endpointUrl}/?query=${encodeURIComponent(query)}`);
    
    if (!response.ok) {
      throw new Error(`Query failed: ${response.statusText}`);
    }

    const data: any = await response.json();
    const count = parseInt(data.results?.bindings?.[0]?.c?.value || '0', 10);
    
    // Update cached count
    instanceRegistry.update(instanceId, { triples: count });
    
    return count;
  } catch (error) {
    console.error(`Error counting triples for ${instance.name}:`, error);
    return 0;
  }
}

/**
 * Sync all instances with Docker on startup
 */
export async function syncInstancesWithDocker(): Promise<void> {
  console.log('🔄 Syncing instances with Docker...');
  
  const instances = instanceRegistry.list();
  
  for (const instance of instances) {
    if (instance.containerId) {
      try {
        const container = docker.getContainer(instance.containerId);
        const info = await container.inspect();
        
        if (info.State.Running) {
          console.log(`✅ [${instance.name}] Container still running`);
          instanceRegistry.update(instance.id, { status: 'running' });
        } else {
          console.log(`⚠️ [${instance.name}] Container not running, updating status`);
          instanceRegistry.update(instance.id, { 
            status: 'stopped',
            containerId: null 
          });
        }
      } catch {
        // Container doesn't exist
        console.log(`⚠️ [${instance.name}] Container not found, updating status`);
        instanceRegistry.update(instance.id, { 
          status: 'stopped',
          containerId: null 
        });
      }
    }
  }
  
  console.log('✅ Instance sync complete');
}
