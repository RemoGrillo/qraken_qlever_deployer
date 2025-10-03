import Docker from 'dockerode';
import path from 'path';
import fs from 'fs';
import os from 'os';

const docker = new Docker();
const QLEVER_IMAGE = 'adfreiburg/qlever';
const DEFAULT_PORT = 7001;

// Detect platform for cross-architecture compatibility
// Try native ARM64 first, fallback to amd64 emulation if needed
const IS_ARM64 = os.arch() === 'arm64';
let DOCKER_PLATFORM: string | undefined = undefined;

interface QleverState {
  containerId: string | null;
  phase: 'idle' | 'indexing' | 'running' | 'error';
  datasetPath: string;
  port: number;
  error?: string;
  startTime?: number;
}

const state: QleverState = {
  containerId: null,
  phase: 'idle',
  datasetPath: '',
  port: DEFAULT_PORT,
};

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
    const arch = IS_ARM64 ? ' (ARM64)' : '';
    console.log(`✅ QLever image already available${arch}`);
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

export async function buildIndexAndStartServer(
  files: string[],
  dataDir: string,
  datasetName: string,
  port: number = DEFAULT_PORT
): Promise<string> {
  state.phase = 'indexing';
  const workDir = path.join(dataDir, 'indices', datasetName);
  
  // Create work directory
  if (!fs.existsSync(workDir)) {
    fs.mkdirSync(workDir, { recursive: true });
  }

  // Merge input files
  const inputFile = path.join(workDir, 'input.ttl');
  const writeStream = fs.createWriteStream(inputFile);
  
  for (const file of files) {
    const content = fs.readFileSync(file);
    writeStream.write(content);
  }
  writeStream.end();
  
  await new Promise<void>(resolve => writeStream.on('finish', () => resolve()));

  // Create settings.json for IndexBuilderMain with input file configuration
  const settingsJson = {
    "input-files": ["/data/input.ttl"],
    "file-format": "ttl",
    "prefixes-external": [],
    "ascii-prefixes-only": false,
    "num-triples-per-batch": 100000
  };
  
  fs.writeFileSync(
    path.join(workDir, `${datasetName}.settings.json`), 
    JSON.stringify(settingsJson, null, 2)
  );

  console.log(`📝 Building index for ${files.length} file(s)...`);

  // Build index using IndexBuilderMain directly
  // This runs the actual binary inside the container, not the qlever orchestrator
  const uid = process.getuid?.() || 1000;
  const gid = process.getgid?.() || 1000;
  
  // We need to override the entrypoint to run the binary directly
  // Use --kg-input-file instead of stdin piping
  // Build all 6 permutations for full query support and patterns
  const indexContainer = await docker.createContainer({
    Image: QLEVER_IMAGE,
    Entrypoint: ['/qlever/IndexBuilderMain'],  // Direct binary path
    Cmd: [
      '--index-basename', `/data/${datasetName}`,
      '--kg-input-file', '/data/input.ttl',
      '--settings-file', `/data/${datasetName}.settings.json`,
      '--file-format', 'ttl'
      // Removed --only-pso-and-pos-permutations to build all 6 permutations
    ],
    User: `${uid}:${gid}`,  // Use Docker's User field like -u flag
    WorkingDir: '/data',
    HostConfig: {
      Binds: [`${workDir}:/data:rw`],
    },
  });

  await indexContainer.start();
  
  // Stream logs in real-time
  const logStream = await indexContainer.logs({
    follow: true,
    stdout: true,
    stderr: true
  });
  
  logStream.on('data', (chunk) => {
    console.log('[QLever Index]', chunk.toString());
  });

  const indexResult = await indexContainer.wait();
  await indexContainer.remove();

  if (indexResult.StatusCode !== 0) {
    throw new Error(`Index building failed with code ${indexResult.StatusCode}`);
  }

  console.log('✅ Index built successfully');

  // Stop any existing server container
  if (state.containerId) {
    try {
      const container = docker.getContainer(state.containerId);
      await container.stop();
      await container.remove();
    } catch (err) {
      // Ignore
    }
  }

  // Start server using ServerMain binary directly
  console.log(`🚀 Starting QLever server on port ${port}...`);
  
  // We need to override the entrypoint to run the binary directly
  // Use correct argument names from ServerMain help output
  const serverContainer = await docker.createContainer({
    Image: QLEVER_IMAGE,
    Entrypoint: ['/qlever/ServerMain'],  // Direct path to binary, override entrypoint
    Cmd: [
      '--index-basename', `/data/${datasetName}`,
      '-j', '4',  // --num-simultaneous-queries (NOT --num-threads)
      '--port', String(port),
      '-s', '30s',  // --default-query-timeout (NOT --timeout)
      '-m', '2G',  // --memory-max-size (NOT --memory-for-queries)
      '-c', '1G'  // --cache-max-size (this one was already correct)
    ],
    User: `${uid}:${gid}`,  // Use Docker's User field like -u flag
    WorkingDir: '/data',
    ExposedPorts: {
      [`${port}/tcp`]: {},
    },
    HostConfig: {
      Binds: [`${workDir}:/data:rw`],
      PortBindings: {
        [`${port}/tcp`]: [{ HostPort: String(port) }],
      },
      AutoRemove: false,  // Don't auto-remove so we can inspect if it fails
    },
  });

  await serverContainer.start();
  
  // Stream server logs immediately to see what's happening
  const serverLogStream = await serverContainer.logs({
    follow: true,
    stdout: true,
    stderr: true
  });
  
  console.log('[QLever Server] Starting ServerMain...');
  
  // Set up log streaming
  serverLogStream.on('data', (chunk) => {
    console.log('[QLever Server]', chunk.toString());
  });
  
  // Monitor container status
  setTimeout(async () => {
    try {
      const containerInfo = await serverContainer.inspect();
      if (containerInfo.State.Status === 'exited') {
        console.error(`❌ Server container exited with code ${containerInfo.State.ExitCode}`);
        console.error(`Exit error: ${containerInfo.State.Error || 'Unknown error'}`);
        
        // Get final logs
        const logs = await serverContainer.logs({
          stdout: true,
          stderr: true,
          tail: 100
        });
        console.error('Last logs from container:', logs.toString());
        
        // Clean up failed container
        await serverContainer.remove();
        throw new Error(`Server failed to start: exited with code ${containerInfo.State.ExitCode}`);
      }
    } catch (err) {
      console.error('Error checking container status:', err);
    }
  }, 2000); // Check after 2 seconds
  
  state.containerId = serverContainer.id;
  state.phase = 'running';
  state.port = port;
  state.datasetPath = workDir;
  state.startTime = Date.now();

  console.log(`✅ QLever server container started (ID: ${serverContainer.id.substring(0, 12)})`);
  console.log(`⏳ Waiting for server to be ready at http://localhost:${port}...`);
  return `http://localhost:${port}`;
}

export async function stopServer(): Promise<void> {
  if (!state.containerId) {
    console.log('ℹ️ No container running');
    return;
  }

  try {
    const container = docker.getContainer(state.containerId);
    await container.stop();
    await container.remove();
    console.log('✅ QLever server stopped');
  } catch (err) {
    console.error('Error stopping container:', err);
  } finally {
    state.containerId = null;
    state.phase = 'idle';
    state.startTime = undefined;
  }
}

export async function getContainerStats(): Promise<{ cpu: number; memMB: number }> {
  if (!state.containerId) {
    return { cpu: 0, memMB: 0 };
  }

  try {
    const container = docker.getContainer(state.containerId);
    const stats = await container.stats({ stream: false });
    
    // Calculate CPU percentage
    const cpuDelta = stats.cpu_stats.cpu_usage.total_usage - stats.precpu_stats.cpu_usage.total_usage;
    const systemDelta = stats.cpu_stats.system_cpu_usage - stats.precpu_stats.system_cpu_usage;
    const cpuPercent = (cpuDelta / systemDelta) * stats.cpu_stats.online_cpus * 100;

    // Calculate memory in MB
    const memMB = stats.memory_stats.usage / (1024 * 1024);

    return {
      cpu: Math.round(cpuPercent * 100) / 100,
      memMB: Math.round(memMB * 100) / 100,
    };
  } catch {
    return { cpu: 0, memMB: 0 };
  }
}

export function getState(): QleverState {
  return { ...state };
}

export function getUptime(): number {
  if (!state.startTime) return 0;
  return Math.floor((Date.now() - state.startTime) / 1000);
}
