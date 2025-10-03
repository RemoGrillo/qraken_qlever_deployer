import fs from 'fs';
import path from 'path';
import { HistoryItem } from '../types';

const HISTORY_DIR = path.join(__dirname, '../../data/history');

// Ensure history directory exists
if (!fs.existsSync(HISTORY_DIR)) {
  fs.mkdirSync(HISTORY_DIR, { recursive: true });
}

/**
 * Get history file path for an instance
 */
function getHistoryFilePath(instanceId: string): string {
  return path.join(HISTORY_DIR, `${instanceId}.json`);
}

/**
 * Ensure history file exists for an instance
 */
function ensureHistoryFile(instanceId: string): void {
  const filePath = getHistoryFilePath(instanceId);
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, JSON.stringify([]));
  }
}

/**
 * Get query history for an instance
 */
export function getHistory(instanceId: string): HistoryItem[] {
  try {
    ensureHistoryFile(instanceId);
    const content = fs.readFileSync(getHistoryFilePath(instanceId), 'utf-8');
    return JSON.parse(content);
  } catch {
    return [];
  }
}

/**
 * Add query to instance history
 */
export function addToHistory(instanceId: string, query: string): void {
  const history = getHistory(instanceId);
  history.unshift({
    query,
    ts: Date.now(),
  });

  // Keep only last 100 queries
  const trimmed = history.slice(0, 100);
  fs.writeFileSync(
    getHistoryFilePath(instanceId),
    JSON.stringify(trimmed, null, 2)
  );
}

/**
 * Clear history for an instance
 */
export function clearHistory(instanceId: string): void {
  fs.writeFileSync(getHistoryFilePath(instanceId), JSON.stringify([]));
}

// Legacy single-instance support (for backward compatibility)
const LEGACY_HISTORY_FILE = path.join(__dirname, '../../data/query-history.json');

export class HistoryService {
  private historyPath: string;

  constructor(dataDir: string) {
    this.historyPath = path.join(dataDir, 'query-history.json');
    this.ensureHistoryFile();
  }

  private ensureHistoryFile(): void {
    if (!fs.existsSync(this.historyPath)) {
      fs.writeFileSync(this.historyPath, JSON.stringify([]));
    }
  }

  getHistory(): HistoryItem[] {
    try {
      const content = fs.readFileSync(this.historyPath, 'utf-8');
      return JSON.parse(content);
    } catch {
      return [];
    }
  }

  addQuery(query: string): void {
    const history = this.getHistory();
    history.unshift({
      query,
      ts: Date.now(),
    });

    // Keep only last 100 queries
    const trimmed = history.slice(0, 100);
    fs.writeFileSync(this.historyPath, JSON.stringify(trimmed, null, 2));
  }

  clearHistory(): void {
    fs.writeFileSync(this.historyPath, JSON.stringify([]));
  }
}
