#!/usr/bin/env node
/**
 * QRAKEN Port Loader Utility
 * Loads port configuration from meta_npm.json and sets environment variables
 * This file should be copied to each QRAKEN project that needs dynamic port configuration
 */

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

/**
 * Find meta_npm.json by traversing up directories
 */
function findMetaNpmConfig() {
  let currentDir = __dirname;
  const maxLevels = 10;
  
  for (let i = 0; i < maxLevels; i++) {
    const metaPath = path.join(currentDir, 'meta_npm.json');
    if (fs.existsSync(metaPath)) {
      return JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
    }
    const parentDir = path.dirname(currentDir);
    if (parentDir === currentDir) break; // Reached root
    currentDir = parentDir;
  }
  
  return null;
}

/**
 * Get the project name from package.json or directory name
 */
function getProjectName() {
  // Try to get from package.json first
  const packageJsonPath = path.join(process.cwd(), 'package.json');
  if (fs.existsSync(packageJsonPath)) {
    const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf-8'));
    const name = packageJson.name;
    
    // Map package names to meta_npm.json keys
    const nameMapping = {
      'qraken-knowledge-graph-distiller': 'qraken_knowledge_graph_distiller',
      'qraken-qlever-deployer': 'qraken_qlever_deployer',
      'qlever-manager': 'qraken_qlever_deployer',
      'wikidata-radius-dumper': 'qraken_wikidata_dumper',
      'qraken-chatbot': 'qraken_chatbot',
      'qraken-ntq': 'qraken_NTQ'
    };
    
    return nameMapping[name] || name.replace(/-/g, '_');
  }
  
  // Fallback to directory name
  const dirName = path.basename(process.cwd());
  return dirName;
}

/**
 * Load ports for the current project
 */
function loadPorts() {
  const metaConfig = findMetaNpmConfig();
  const projectName = getProjectName();
  
  if (!metaConfig) {
    console.log('⚠️  meta_npm.json not found, using default ports');
    return null;
  }
  
  if (!metaConfig.applications || !metaConfig.applications[projectName]) {
    console.log(`⚠️  No configuration found for ${projectName} in meta_npm.json`);
    return null;
  }
  
  const appConfig = metaConfig.applications[projectName];
  console.log(`📋 Loading ports from meta_npm.json for ${projectName}:`);
  console.log(`   Backend: ${appConfig.backend}`);
  console.log(`   Frontend: ${appConfig.frontend}`);
  
  return {
    backend: appConfig.backend,
    frontend: appConfig.frontend,
    name: appConfig.name,
    description: appConfig.description
  };
}

/**
 * Set environment variables for ports
 */
function setPortEnvironment() {
  const ports = loadPorts();
  
  if (ports) {
    process.env.BACKEND_PORT = ports.backend;
    process.env.FRONTEND_PORT = ports.frontend;
    process.env.PORT = ports.backend; // For compatibility
    process.env.REACT_APP_BACKEND_PORT = ports.backend; // For React apps
    process.env.NEXT_PUBLIC_BACKEND_PORT = ports.backend; // For Next.js apps
    process.env.VITE_BACKEND_PORT = ports.backend; // For Vite apps
    process.env.VITE_FRONTEND_PORT = ports.frontend; // Frontend port for Vite
  }
  
  return ports;
}

/**
 * Execute a command with the loaded port configuration
 */
function executeWithPorts(command, args = []) {
  const ports = setPortEnvironment();
  
  if (!command) {
    console.error('❌ No command specified');
    process.exit(1);
  }
  
  // Spawn the command with inherited stdio and environment
  const child = spawn(command, args, {
    stdio: 'inherit',
    shell: true,
    env: { ...process.env }
  });
  
  child.on('error', (error) => {
    console.error(`❌ Failed to execute command: ${error.message}`);
    process.exit(1);
  });
  
  child.on('exit', (code) => {
    process.exit(code || 0);
  });
}

// If run directly (not imported)
if (require.main === module) {
  // Get command from arguments
  const args = process.argv.slice(2);
  
  if (args.length === 0) {
    // Just load and display ports
    const ports = loadPorts();
    if (ports) {
      console.log('\n✅ Port configuration loaded successfully');
    }
  } else {
    // Execute command with ports
    const command = args.join(' ');
    executeWithPorts(command);
  }
}

module.exports = {
  findMetaNpmConfig,
  getProjectName,
  loadPorts,
  setPortEnvironment,
  executeWithPorts
};
