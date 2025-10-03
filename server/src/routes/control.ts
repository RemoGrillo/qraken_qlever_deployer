import { Router } from 'express';
import path from 'path';
import {
  checkDockerAvailable,
  ensureQleverImage,
  buildIndexAndStartServer,
  stopServer,
} from '../services/qlever-docker-simple';
import { getEndpointStatus, countTriples } from '../services/stats';
import {
  StartEndpointRequest,
  StartEndpointResponse,
  StopEndpointResponse,
} from '../types';

const router = Router();
const DATA_DIR = path.join(__dirname, '../../data');

let cachedTriples = 0;

router.post('/start', async (req, res) => {
  try {
    const { files, port = 7001 }: StartEndpointRequest = req.body;

    if (!files || files.length === 0) {
      return res.status(400).json({ error: 'No files provided' });
    }

    // Check Docker availability
    const dockerAvailable = await checkDockerAvailable();
    if (!dockerAvailable) {
      return res.status(503).json({
        error: 'Docker is not running. Please start Docker Desktop and try again.',
      });
    }

    // Ensure QLever image is available
    await ensureQleverImage();

    // Build index and start server
    const datasetName = `dataset_${Date.now()}`;
    const endpointUrl = await buildIndexAndStartServer(files, DATA_DIR, datasetName, port);

    // Wait for server to be fully ready with retries
    console.log('⏳ Waiting for QLever server to be ready...');
    
    // Health check with exponential backoff
    const maxRetries = 30; // Up to 30 retries
    const initialDelay = 1000; // Start with 1 second
    let delay = initialDelay;
    let serverReady = false;
    
    // Import Docker to check container status
    const Docker = require('dockerode');
    const docker = new Docker();
    const { getState } = require('../services/qlever-docker-simple');
    
    for (let i = 0; i < maxRetries; i++) {
      await new Promise(resolve => setTimeout(resolve, delay));
      
      // First check if container is still running
      const state = getState();
      if (state.containerId) {
        try {
          const container = docker.getContainer(state.containerId);
          const containerInfo = await container.inspect();
          
          if (containerInfo.State.Status === 'exited') {
            console.error(`❌ Server container has exited with code ${containerInfo.State.ExitCode}`);
            
            // Get logs to show what went wrong
            const logs = await container.logs({
              stdout: true,
              stderr: true,
              tail: 50
            });
            console.error('Container logs:', logs.toString());
            
            // Clean up failed container
            await container.remove();
            
            throw new Error(`Server container exited with code ${containerInfo.State.ExitCode}`);
          }
        } catch (dockerErr: any) {
          if (dockerErr.statusCode !== 404) { // 404 means container was removed
            console.error('Docker error:', dockerErr.message);
          }
        }
      }
      
      try {
        // Try a simple ping query to check if server is ready
        const response = await fetch(`${endpointUrl}/?query=${encodeURIComponent('SELECT * WHERE { ?s ?p ?o } LIMIT 1')}`);
        if (response.ok) {
          console.log('✅ QLever server is ready!');
          serverReady = true;
          break;
        }
      } catch (err) {
        // Server not ready yet, continue retrying
        console.log(`⏳ Server not ready yet, retrying... (attempt ${i + 1}/${maxRetries})`);
      }
      
      // Increase delay for next retry (exponential backoff with cap)
      delay = Math.min(delay * 1.5, 10000); // Cap at 10 seconds
    }

    if (!serverReady) {
      throw new Error('QLever server failed to start within timeout period');
    }

    // Count triples
    try {
      cachedTriples = await countTriples(endpointUrl);
      console.log(`✅ Counted ${cachedTriples} triples`);
    } catch (err) {
      console.log('⚠️ Could not count triples immediately, will retry later');
      console.error('Triple counting error:', err);
      cachedTriples = 0;
    }

    const response: StartEndpointResponse = {
      status: 'running',
      endpointUrl,
    };

    res.json(response);
  } catch (error) {
    console.error('Error starting endpoint:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

router.post('/stop', async (req, res) => {
  try {
    await stopServer();
    cachedTriples = 0;

    const response: StopEndpointResponse = {
      status: 'stopped',
    };

    res.json(response);
  } catch (error) {
    console.error('Error stopping endpoint:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

router.get('/status', async (req, res) => {
  try {
    const status = await getEndpointStatus(cachedTriples);
    res.json(status);
  } catch (error) {
    console.error('Error getting status:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

router.post('/recount-triples', async (req, res) => {
  try {
    const status = await getEndpointStatus();
    if (!status.endpointUrl) {
      return res.status(400).json({ error: 'No endpoint running' });
    }

    cachedTriples = await countTriples(status.endpointUrl);
    res.json({ triples: cachedTriples });
  } catch (error) {
    console.error('Error recounting triples:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

export default router;
