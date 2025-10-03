import { Router } from 'express';
import path from 'path';
import { instanceRegistry } from '../services/instance-registry';
import {
  checkDockerAvailable,
  ensureQleverImage,
  createAndStartInstance,
  startInstance,
  stopInstance,
  deleteInstance,
  getInstanceStats,
  countInstanceTriples,
} from '../services/instance-manager';
import { getHistory, addToHistory } from '../services/history';
import { CreateInstanceRequest, CreateInstanceResponse } from '../types';

const router = Router();
const DATA_DIR = path.join(__dirname, '../../data');

/**
 * GET /api/instances - List all instances
 */
router.get('/', async (req, res) => {
  try {
    const instances = instanceRegistry.list();
    res.json(instances);
  } catch (error) {
    console.error('Error listing instances:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * POST /api/instances - Create new instance
 */
router.post('/', async (req, res) => {
  try {
    const { name, files, port }: CreateInstanceRequest = req.body;

    // Validation
    if (!name || !files || files.length === 0) {
      return res.status(400).json({ error: 'Name and files are required' });
    }

    // Check name uniqueness
    if (!instanceRegistry.isNameUnique(name)) {
      return res.status(400).json({ error: 'Instance name already exists' });
    }

    // Check Docker availability
    const dockerAvailable = await checkDockerAvailable();
    if (!dockerAvailable) {
      return res.status(503).json({
        error: 'Docker is not running. Please start Docker Desktop and try again.',
      });
    }

    // Ensure QLever image
    await ensureQleverImage();

    // Assign port
    const assignedPort = port && instanceRegistry.isPortAvailable(port)
      ? port
      : instanceRegistry.findAvailablePort();

    // Create instance record
    const datasetPath = path.join(DATA_DIR, 'indices', name.replace(/[^a-zA-Z0-9_-]/g, '_'));
    const instance = instanceRegistry.create(name, assignedPort, datasetPath);

    // Build index and start server
    const endpointUrl = await createAndStartInstance(instance.id, files, DATA_DIR);

    // Wait for server to be ready
    console.log('⏳ Waiting for QLever server to be ready...');
    
    const maxRetries = 30;
    const initialDelay = 1000;
    let delay = initialDelay;
    let serverReady = false;
    
    for (let i = 0; i < maxRetries; i++) {
      await new Promise(resolve => setTimeout(resolve, delay));
      
      try {
        const response = await fetch(`${endpointUrl}/?query=${encodeURIComponent('SELECT * WHERE { ?s ?p ?o } LIMIT 1')}`);
        if (response.ok) {
          console.log(`✅ [${name}] Server is ready!`);
          serverReady = true;
          break;
        }
      } catch (err) {
        console.log(`⏳ [${name}] Server not ready yet, retrying... (attempt ${i + 1}/${maxRetries})`);
      }
      
      delay = Math.min(delay * 1.5, 10000);
    }

    if (!serverReady) {
      throw new Error('QLever server failed to start within timeout period');
    }

    // Count triples
    try {
      const triples = await countInstanceTriples(instance.id);
      console.log(`✅ [${name}] Counted ${triples} triples`);
    } catch (err) {
      console.log(`⚠️ [${name}] Could not count triples immediately, will retry later`);
    }

    const updatedInstance = instanceRegistry.get(instance.id);
    const response: CreateInstanceResponse = {
      instance: updatedInstance!,
      endpointUrl,
    };

    res.json(response);
  } catch (error) {
    console.error('Error creating instance:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * GET /api/instances/:id - Get instance details
 */
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const instance = instanceRegistry.get(id);

    if (!instance) {
      return res.status(404).json({ error: 'Instance not found' });
    }

    res.json(instance);
  } catch (error) {
    console.error('Error getting instance:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * POST /api/instances/:id/start - Start/resume instance
 */
router.post('/:id/start', async (req, res) => {
  try {
    const { id } = req.params;
    const instance = instanceRegistry.get(id);

    if (!instance) {
      return res.status(404).json({ error: 'Instance not found' });
    }

    if (instance.status === 'running') {
      return res.status(400).json({ error: 'Instance is already running' });
    }

    // Check Docker availability
    const dockerAvailable = await checkDockerAvailable();
    if (!dockerAvailable) {
      return res.status(503).json({
        error: 'Docker is not running. Please start Docker Desktop and try again.',
      });
    }

    const endpointUrl = await startInstance(id);

    // Wait for server to be ready
    const maxRetries = 20;
    let serverReady = false;
    
    for (let i = 0; i < maxRetries; i++) {
      await new Promise(resolve => setTimeout(resolve, 1000));
      
      try {
        const response = await fetch(`${endpointUrl}/?query=${encodeURIComponent('SELECT * WHERE { ?s ?p ?o } LIMIT 1')}`);
        if (response.ok) {
          serverReady = true;
          break;
        }
      } catch (err) {
        // Server not ready yet
      }
    }

    if (serverReady) {
      // Count triples
      try {
        await countInstanceTriples(id);
      } catch (err) {
        console.log(`⚠️ [${instance.name}] Could not count triples`);
      }
    }

    const updatedInstance = instanceRegistry.get(id);
    res.json({ instance: updatedInstance, endpointUrl });
  } catch (error) {
    console.error('Error starting instance:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * POST /api/instances/:id/stop - Stop instance
 */
router.post('/:id/stop', async (req, res) => {
  try {
    const { id } = req.params;
    const instance = instanceRegistry.get(id);

    if (!instance) {
      return res.status(404).json({ error: 'Instance not found' });
    }

    await stopInstance(id);

    const updatedInstance = instanceRegistry.get(id);
    res.json({ instance: updatedInstance });
  } catch (error) {
    console.error('Error stopping instance:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * DELETE /api/instances/:id - Delete instance
 */
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const instance = instanceRegistry.get(id);

    if (!instance) {
      return res.status(404).json({ error: 'Instance not found' });
    }

    await deleteInstance(id);

    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting instance:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * GET /api/instances/:id/stats - Get instance stats
 */
router.get('/:id/stats', async (req, res) => {
  try {
    const { id } = req.params;
    const instance = instanceRegistry.get(id);

    if (!instance) {
      return res.status(404).json({ error: 'Instance not found' });
    }

    const stats = await getInstanceStats(id);
    res.json(stats);
  } catch (error) {
    console.error('Error getting instance stats:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * POST /api/instances/:id/query - Query specific instance
 */
router.post('/:id/query', async (req, res) => {
  try {
    const { id } = req.params;
    const { query } = req.body;

    const instance = instanceRegistry.get(id);
    if (!instance) {
      return res.status(404).json({ error: 'Instance not found' });
    }

    if (instance.status !== 'running') {
      return res.status(400).json({ error: 'Instance is not running' });
    }

    const endpointUrl = `http://localhost:${instance.port}`;
    const response = await fetch(`${endpointUrl}/?query=${encodeURIComponent(query)}`);

    if (!response.ok) {
      throw new Error(`Query failed: ${response.statusText}`);
    }

    const data = await response.json();
    res.json(data);
  } catch (error) {
    console.error('Error executing query:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * GET /api/instances/:id/history - Get query history for instance
 */
router.get('/:id/history', async (req, res) => {
  try {
    const { id } = req.params;
    const instance = instanceRegistry.get(id);

    if (!instance) {
      return res.status(404).json({ error: 'Instance not found' });
    }

    const history = await getHistory(id);
    res.json({ items: history });
  } catch (error) {
    console.error('Error getting history:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * POST /api/instances/:id/history - Add query to instance history
 */
router.post('/:id/history', async (req, res) => {
  try {
    const { id } = req.params;
    const { query } = req.body;

    const instance = instanceRegistry.get(id);
    if (!instance) {
      return res.status(404).json({ error: 'Instance not found' });
    }

    await addToHistory(id, query);
    res.json({ success: true });
  } catch (error) {
    console.error('Error adding to history:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * POST /api/instances/:id/recount-triples - Recount triples for instance
 */
router.post('/:id/recount-triples', async (req, res) => {
  try {
    const { id } = req.params;
    const instance = instanceRegistry.get(id);

    if (!instance) {
      return res.status(404).json({ error: 'Instance not found' });
    }

    if (instance.status !== 'running') {
      return res.status(400).json({ error: 'Instance is not running' });
    }

    const triples = await countInstanceTriples(id);
    res.json({ triples });
  } catch (error) {
    console.error('Error recounting triples:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

export default router;
