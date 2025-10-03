import Docker from 'dockerode';
import path from 'path';
import fs from 'fs';
import { DockerStats } from '../types';

const docker = new Docker();
const QLEVER_IMAGE = 'adfreiburg/qlever';
const DEFAULT_PORT = 7001;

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
    console.log('✅ QLever image already available');
  } catch {
    console.log('📥 Pulling QLever image (this may take a few minutes)...');
    await new Promise<void>((resolve, reject) => {
      docker.pull(QLEVER_IMAGE, (err: Error | null, stream: NodeJS.ReadableStream) => {
        if (err) {
          reject(err);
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

  // Copy files to work directory
  const inputFile = path.join(workDir, 'input.ttl');
  const writeStream = fs.createWriteStream(inputFile);
  
  for (const file of files) {
    const content = fs.readFileSync(file);
    writeStream.write(content);
  }
  writeStream.end();

  console.log(`📝 Building index and starting server for ${files.length} file(s)...`);

  // Create Qleverfile
  const qleverfile = `[data]
NAME = ${datasetName}
GET_DATA_CMD = echo "Data already present"

[index]
INPUT_FILES = input.ttl
CAT_INPUT_FILES = cat \${INPUT_FILES}
SETTINGS_JSON = {}

[server]
PORT = ${port}
ACCESS_TOKEN = 
MEMORY_FOR_QUERIES = 2G
CACHE_MAX_SIZE = 1G
TIMEOUT = 30s
`;

  fs.writeFileSync(path.join(workDir, 'Qleverfile'), qleverfile);

  // Stop any existing container
  if (state.containerId) {
    try {
      const container = docker.getContainer(state.containerId);
      await container.stop();
      await container.remove();
    } catch (err) {
      // Ignore errors
    }
  }

  // Run QLever with index + start command
  console.log('🚀 Starting QLever container...');
  
  const container = await docker.createContainer({
    Image: QLEVER_IMAGE,
    Cmd: ['/bin/bash', '-c', 'qlever index && qlever start'],
    Env: [
      `UID=${process.getuid?.() || 1000}`,
      `GID=${process.getgid?.() || 1000}`
    ],
    ExposedPorts: {
      [`${port}/tcp`]: {},
    },
    HostConfig: {
      Binds: [`${workDir}:/data:rw`],
      PortBindings: {
        [`${port}/tcp`]: [{ HostPort: String(port) }],
      },
    },
    WorkingDir: '/data',
  });

  await container.start();
  
  state.containerId = container.id;
  state.phase = 'running';
  state.port = port;
  state.datasetPath = workDir;
  state.startTime = Date.now();

  console.log(`✅ QLever container started with ID: ${container.id.substring(0, 12)}`);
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

export async function getContainerStats(): Promise<DockerStats> {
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
