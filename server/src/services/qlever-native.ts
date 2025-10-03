import { spawn, ChildProcess } from 'child_process';
import path from 'path';
import fs from 'fs';
import pidusage from 'pidusage';

const QLEVER_REPO = path.join(__dirname, '../../qlever-repo');
const QLEVER_BUILD = path.join(QLEVER_REPO, 'build');
const INDEX_BUILDER = path.join(QLEVER_BUILD, 'IndexBuilderMain');
const SERVER_MAIN = path.join(QLEVER_BUILD, 'ServerMain');
const DEFAULT_PORT = 7001;

interface QleverState {
  serverProcess: ChildProcess | null;
  phase: 'idle' | 'indexing' | 'running' | 'error';
  datasetPath: string;
  port: number;
  error?: string;
  startTime?: number;
}

const state: QleverState = {
  serverProcess: null,
  phase: 'idle',
  datasetPath: '',
  port: DEFAULT_PORT,
};

export async function checkQleverInstalled(): Promise<boolean> {
  return fs.existsSync(INDEX_BUILDER) && fs.existsSync(SERVER_MAIN);
}

export async function setupQLever(): Promise<void> {
  if (await checkQleverInstalled()) {
    console.log('✅ QLever already installed');
    return;
  }

  // Check if repo already exists
  const repoExists = fs.existsSync(QLEVER_REPO);
  
  if (!repoExists) {
    console.log('📥 Cloning QLever repository...');
    
    await new Promise<void>((resolve, reject) => {
      const clone = spawn('git', ['clone', 'https://github.com/ad-freiburg/qlever.git', QLEVER_REPO]);
      
      clone.on('close', (code) => {
        if (code === 0) {
          console.log('✅ Repository cloned');
          resolve();
        } else {
          reject(new Error('Failed to clone QLever repository'));
        }
      });

      clone.on('error', reject);
    });
  } else {
    console.log('📁 QLever repository already exists, proceeding to build...');
  }

  // Create build directory
  if (!fs.existsSync(QLEVER_BUILD)) {
    fs.mkdirSync(QLEVER_BUILD, { recursive: true });
  }

  console.log('🔨 Building QLever (this may take several minutes)...');

  // Run cmake with LLVM compiler settings and ICU paths
  await new Promise<void>((resolve, reject) => {
    // Use Homebrew LLVM clang to avoid AppleClang detection issue
    const llvmPath = '/opt/homebrew/opt/llvm/bin';
    const icuPath = '/opt/homebrew/opt/icu4c@77';
    
    const cmake = spawn('cmake', [
      '..',
      `-DCMAKE_CXX_COMPILER=${llvmPath}/clang++`,
      `-DCMAKE_C_COMPILER=${llvmPath}/clang`,
      `-DICU_ROOT=${icuPath}`,
      `-DCMAKE_PREFIX_PATH=${icuPath}`
    ], { 
      cwd: QLEVER_BUILD,
      env: {
        ...process.env,
        CC: `${llvmPath}/clang`,
        CXX: `${llvmPath}/clang++`,
        PATH: `${llvmPath}:${process.env.PATH}`,
        LDFLAGS: `-L${icuPath}/lib`,
        CPPFLAGS: `-I${icuPath}/include`,
        PKG_CONFIG_PATH: `${icuPath}/lib/pkgconfig`
      }
    });
    
    let stderr = '';
    let stdout = '';
    
    cmake.stdout?.on('data', (data) => {
      stdout += data;
      console.log(`[CMake] ${data}`);
    });
    
    cmake.stderr?.on('data', (data) => {
      stderr += data;
      console.error(`[CMake Error] ${data}`);
    });
    
    cmake.on('close', (code) => {
      if (code === 0) {
        console.log('✅ CMake configuration complete');
        resolve();
      } else {
        reject(new Error(`CMake configuration failed with code ${code}. Error: ${stderr}`));
      }
    });

    cmake.on('error', (err) => {
      reject(new Error(`Failed to spawn cmake: ${err.message}. Is cmake in your PATH?`));
    });
  });

  // Run make
  console.log('🔧 Compiling QLever with make -j4 (this will take 10-15 minutes)...');
  await new Promise<void>((resolve, reject) => {
    const make = spawn('make', ['-j4'], { cwd: QLEVER_BUILD });
    
    make.stdout?.on('data', (data) => {
      const output = data.toString();
      // Only log progress percentages to avoid spam
      if (output.includes('%]') || output.includes('Built target')) {
        console.log(`[Make] ${output.trim()}`);
      }
    });
    
    make.stderr?.on('data', (data) => {
      console.error(`[Make Error] ${data}`);
    });
    
    make.on('close', (code) => {
      if (code === 0) {
        console.log('✅ QLever built successfully');
        resolve();
      } else {
        reject(new Error(`Build failed with code ${code}`));
      }
    });

    make.on('error', reject);
  });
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

  console.log(`📝 Building index for ${files.length} file(s)...`);

  const indexPrefix = path.join(workDir, 'index');

  // Build index
  await new Promise<void>((resolve, reject) => {
    const indexBuilder = spawn(INDEX_BUILDER, [
      '-i', inputFile,
      '-F', 'ttl',
      '-f', indexPrefix,
      '-l'
    ]);

    indexBuilder.stdout?.on('data', (data) => {
      console.log(`[IndexBuilder] ${data}`);
    });

    indexBuilder.stderr?.on('data', (data) => {
      console.error(`[IndexBuilder] ${data}`);
    });

    indexBuilder.on('close', (code) => {
      if (code === 0) {
        console.log('✅ Index built successfully');
        resolve();
      } else {
        reject(new Error(`IndexBuilder exited with code ${code}`));
      }
    });

    indexBuilder.on('error', reject);
  });

  // Start server
  console.log(`🚀 Starting QLever server on port ${port}...`);

  const serverProcess = spawn(SERVER_MAIN, [
    '-i', indexPrefix,
    '-p', String(port)
  ], {
    detached: true,
    stdio: 'ignore'
  });

  serverProcess.unref();

  state.serverProcess = serverProcess;
  state.phase = 'running';
  state.port = port;
  state.datasetPath = workDir;
  state.startTime = Date.now();

  console.log(`✅ QLever server running at http://localhost:${port} (PID: ${serverProcess.pid})`);
  return `http://localhost:${port}`;
}

export async function stopServer(): Promise<void> {
  if (!state.serverProcess) {
    console.log('ℹ️ No server running');
    return;
  }

  try {
    state.serverProcess.kill('SIGTERM');
    console.log('✅ QLever server stopped');
  } catch (err) {
    console.error('Error stopping server:', err);
  } finally {
    state.serverProcess = null;
    state.phase = 'idle';
    state.startTime = undefined;
  }
}

export async function getProcessStats(): Promise<{ cpu: number; memMB: number }> {
  if (!state.serverProcess?.pid) {
    return { cpu: 0, memMB: 0 };
  }

  try {
    const stats = await pidusage(state.serverProcess.pid);
    return {
      cpu: Math.round(stats.cpu * 100) / 100,
      memMB: Math.round((stats.memory / (1024 * 1024)) * 100) / 100,
    };
  } catch {
    return { cpu: 0, memMB: 0 };
  }
}

export function getState(): QleverState {
  return { ...state, serverProcess: state.serverProcess ? {} as ChildProcess : null };
}

export function getUptime(): number {
  if (!state.startTime) return 0;
  return Math.floor((Date.now() - state.startTime) / 1000);
}
