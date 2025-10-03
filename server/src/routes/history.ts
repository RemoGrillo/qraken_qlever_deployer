import { Router } from 'express';
import path from 'path';
import { HistoryService } from '../services/history';
import { QueryHistoryResponse } from '../types';

const router = Router();
const DATA_DIR = path.join(__dirname, '../../data');
const historyService = new HistoryService(DATA_DIR);

router.get('/', (req, res) => {
  try {
    const items = historyService.getHistory();
    const response: QueryHistoryResponse = { items };
    res.json(response);
  } catch (error) {
    console.error('Error getting history:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

router.post('/add', (req, res) => {
  try {
    const { query } = req.body;

    if (!query) {
      return res.status(400).json({ error: 'No query provided' });
    }

    historyService.addQuery(query);
    res.json({ success: true });
  } catch (error) {
    console.error('Error adding to history:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

router.delete('/', (req, res) => {
  try {
    historyService.clearHistory();
    res.json({ success: true });
  } catch (error) {
    console.error('Error clearing history:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

export default router;
