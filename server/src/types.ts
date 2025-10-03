// Legacy types (for backward compatibility)
export interface StartEndpointRequest {
  files: string[];
  folder?: string;
  port?: number;
}

export interface StartEndpointResponse {
  status: 'indexing' | 'running';
  endpointUrl: string;
}

export interface StopEndpointResponse {
  status: 'stopped';
}

export interface EndpointStatus {
  running: boolean;
  phase: 'idle' | 'indexing' | 'running' | 'error';
  port: number;
  datasetPath: string;
  endpointUrl?: string;
  triples: number;
  cpu: number;
  memMB: number;
  uptimeSec: number;
  error?: string;
}

export interface QueryRequest {
  query: string;
}

export interface HistoryItem {
  query: string;
  ts: number;
}

// Multi-instance types
export interface Instance {
  id: string;                    // Unique identifier (UUID)
  name: string;                  // User-friendly name
  status: 'stopped' | 'indexing' | 'running' | 'error';
  containerId: string | null;    // Docker container ID (null when stopped)
  port: number;                  // Server port (7001, 7002, etc.)
  datasetPath: string;           // Path to index files
  createdAt: number;             // Timestamp
  lastStarted?: number;          // Last start timestamp
  error?: string;                // Error message if status is 'error'
  triples?: number;              // Cached triple count
}

export interface CreateInstanceRequest {
  name: string;
  files: string[];
  port?: number;  // Optional, will auto-assign if not provided
}

export interface CreateInstanceResponse {
  instance: Instance;
  endpointUrl: string;
}

export interface InstanceStats {
  cpu: number;
  memMB: number;
  uptimeSec: number;
  triples: number;
}
