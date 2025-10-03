import { getContainerStats, getState, getUptime } from './qlever-docker-simple';
import { EndpointStatus } from '../types';

export async function getEndpointStatus(triples: number = 0): Promise<EndpointStatus> {
  const state = getState();
  const stats = await getContainerStats();
  const uptime = getUptime();

  return {
    running: state.phase === 'running',
    phase: state.phase,
    port: state.port,
    datasetPath: state.datasetPath,
    triples,
    cpu: stats.cpu,
    memMB: stats.memMB,
    uptimeSec: uptime,
    endpointUrl: state.phase === 'running' ? `http://localhost:${state.port}` : undefined,
    error: state.error,
  };
}

export async function countTriples(endpointUrl: string): Promise<number> {
  try {
    const query = 'SELECT (COUNT(*) AS ?c) WHERE { ?s ?p ?o } LIMIT 1';
    const response = await fetch(`${endpointUrl}/?query=${encodeURIComponent(query)}`);
    const data = await response.json() as any;
    
    if (data.results?.bindings?.[0]?.c?.value) {
      return parseInt(data.results.bindings[0].c.value, 10);
    }
    return 0;
  } catch (err) {
    console.error('Error counting triples:', err);
    return 0;
  }
}
