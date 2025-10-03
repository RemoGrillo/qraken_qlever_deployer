import { Router } from 'express';
import { getState } from '../services/qlever-docker-simple';
import { QueryRequest, QueryResponse } from '../types';

const router = Router();

router.post('/', async (req, res) => {
  try {
    const { query }: QueryRequest = req.body;

    if (!query) {
      return res.status(400).json({ error: 'No query provided' });
    }

    const state = getState();
    if (state.phase !== 'running') {
      return res.status(503).json({ error: 'Endpoint is not running' });
    }

    const endpointUrl = `http://localhost:${state.port}`;
    const response = await fetch(`${endpointUrl}/?query=${encodeURIComponent(query)}`);
    
    if (!response.ok) {
      const errorText = await response.text();
      return res.status(response.status).json({ error: errorText });
    }

    const data = await response.json() as QueryResponse;
    res.json(data);
  } catch (error) {
    console.error('Error executing query:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

export default router;
