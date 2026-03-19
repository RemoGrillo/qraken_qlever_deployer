#!/usr/bin/env node
/**
 * Development script for qraken_qlever_deployer
 * Loads ports from meta_npm.json and starts all services
 */

const { spawn } = require('child_process');
const path = require('path');
const { loadPorts, setPortEnvironment } = require('./port-loader');

// Load and set port environment
const ports = setPortEnvironment();

if (!ports) {
  console.warn('⚠️  Using fallback ports: Backend 3001, Frontend 3000');
  process.env.BACKEND_PORT = '3001';
  process.env.FRONTEND_PORT = '3000';
  process.env.PORT = '3001';
}

const backendPort = process.env.BACKEND_PORT || '3001';
const frontendPort = process.env.FRONTEND_PORT || '3000';

// Start the development servers
const devCommand = `concurrently \
  "npm --prefix server run dev" \
  "npm --prefix client run dev -- --port ${frontendPort}"`;

console.log('🚀 Starting QRAKEN QLever Deployer...');
console.log(`   Backend: http://localhost:${backendPort}`);
console.log(`   Frontend: http://localhost:${frontendPort}`);
console.log('');

// Set environment variables for the child processes
process.env.PORT = backendPort;
process.env.VITE_BACKEND_PORT = backendPort;
process.env.VITE_FRONTEND_PORT = frontendPort;

const child = spawn(devCommand, [], {
  stdio: 'inherit',
  shell: true,
  env: process.env
});

child.on('error', (error) => {
  console.error(`❌ Failed to start development servers: ${error.message}`);
  process.exit(1);
});

child.on('exit', (code) => {
  process.exit(code || 0);
});
