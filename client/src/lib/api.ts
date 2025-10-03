const API_BASE = '/api';

// Legacy types
export interface EndpointStatus {
  running: boolean;
  phase: 'idle' | 'indexing' | 'running' | 'error';
  port: number;
  datasetPath: string;
  triples: number;
  cpu: number;
  memMB: number;
  uptimeSec: number;
  endpointUrl?: string;
  error?: string;
}

export interface StartEndpointRequest {
  files: string[];
  port?: number;
}

export interface QueryHistoryItem {
  query: string;
  ts: number;
}

// Multi-instance types
export interface Instance {
  id: string;
  name: string;
  status: 'stopped' | 'indexing' | 'running' | 'error';
  containerId: string | null;
  port: number;
  datasetPath: string;
  createdAt: number;
  lastStarted?: number;
  error?: string;
  triples?: number;
}

export interface CreateInstanceRequest {
  name: string;
  files: string[];
  port?: number;
}

export interface InstanceStats {
  cpu: number;
  memMB: number;
  uptimeSec: number;
  triples: number;
}

export const api = {
  // Endpoint control
  async startEndpoint(data: StartEndpointRequest) {
    const res = await fetch(`${API_BASE}/endpoint/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const error = await res.json();
      throw new Error(error.error || 'Failed to start endpoint');
    }
    return res.json();
  },

  async stopEndpoint() {
    const res = await fetch(`${API_BASE}/endpoint/stop`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    if (!res.ok) throw new Error('Failed to stop endpoint');
    return res.json();
  },

  async getStatus(): Promise<EndpointStatus> {
    const res = await fetch(`${API_BASE}/endpoint/status`);
    if (!res.ok) throw new Error('Failed to get status');
    return res.json();
  },

  async recountTriples() {
    const res = await fetch(`${API_BASE}/endpoint/recount-triples`, {
      method: 'POST',
    });
    if (!res.ok) throw new Error('Failed to recount triples');
    return res.json();
  },

  // Query execution
  async executeQuery(query: string) {
    const res = await fetch(`${API_BASE}/query`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query }),
    });
    if (!res.ok) {
      const error = await res.json();
      throw new Error(error.error || 'Query failed');
    }
    return res.json();
  },

  // History
  async getHistory(): Promise<QueryHistoryItem[]> {
    const res = await fetch(`${API_BASE}/history`);
    if (!res.ok) throw new Error('Failed to get history');
    const data = await res.json();
    return data.items;
  },

  async addToHistory(query: string) {
    const res = await fetch(`${API_BASE}/history/add`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query }),
    });
    if (!res.ok) throw new Error('Failed to add to history');
    return res.json();
  },

  async clearHistory() {
    const res = await fetch(`${API_BASE}/history`, {
      method: 'DELETE',
    });
    if (!res.ok) throw new Error('Failed to clear history');
    return res.json();
  },

  // Multi-instance management
  async listInstances(): Promise<Instance[]> {
    const res = await fetch(`${API_BASE}/instances`);
    if (!res.ok) throw new Error('Failed to list instances');
    return res.json();
  },

  async getInstance(id: string): Promise<Instance> {
    const res = await fetch(`${API_BASE}/instances/${id}`);
    if (!res.ok) throw new Error('Failed to get instance');
    return res.json();
  },

  async createInstance(data: CreateInstanceRequest) {
    const res = await fetch(`${API_BASE}/instances`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const error = await res.json();
      throw new Error(error.error || 'Failed to create instance');
    }
    return res.json();
  },

  async startInstance(id: string) {
    const res = await fetch(`${API_BASE}/instances/${id}/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    if (!res.ok) {
      const error = await res.json();
      throw new Error(error.error || 'Failed to start instance');
    }
    return res.json();
  },

  async stopInstance(id: string) {
    const res = await fetch(`${API_BASE}/instances/${id}/stop`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    if (!res.ok) throw new Error('Failed to stop instance');
    return res.json();
  },

  async deleteInstance(id: string) {
    const res = await fetch(`${API_BASE}/instances/${id}`, {
      method: 'DELETE',
    });
    if (!res.ok) throw new Error('Failed to delete instance');
    return res.json();
  },

  async getInstanceStats(id: string): Promise<InstanceStats> {
    const res = await fetch(`${API_BASE}/instances/${id}/stats`);
    if (!res.ok) throw new Error('Failed to get instance stats');
    return res.json();
  },

  async queryInstance(id: string, query: string) {
    const res = await fetch(`${API_BASE}/instances/${id}/query`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query }),
    });
    if (!res.ok) {
      const error = await res.json();
      throw new Error(error.error || 'Query failed');
    }
    return res.json();
  },

  async getInstanceHistory(id: string): Promise<QueryHistoryItem[]> {
    const res = await fetch(`${API_BASE}/instances/${id}/history`);
    if (!res.ok) throw new Error('Failed to get history');
    const data = await res.json();
    return data.items;
  },

  async addToInstanceHistory(id: string, query: string) {
    const res = await fetch(`${API_BASE}/instances/${id}/history`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query }),
    });
    if (!res.ok) throw new Error('Failed to add to history');
    return res.json();
  },

  async recountInstanceTriples(id: string) {
    const res = await fetch(`${API_BASE}/instances/${id}/recount-triples`, {
      method: 'POST',
    });
    if (!res.ok) throw new Error('Failed to recount triples');
    return res.json();
  },
};
