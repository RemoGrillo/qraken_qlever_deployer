import React, { useState, useEffect } from 'react';
import { api, EndpointStatus } from '../lib/api';

interface DashboardProps {
  onQueryClick: () => void;
}

export default function Dashboard({ onQueryClick }: DashboardProps) {
  const [status, setStatus] = useState<EndpointStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>('');

  const fetchStatus = async () => {
    try {
      const data = await api.getStatus();
      setStatus(data);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch status');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStatus();
    const interval = setInterval(fetchStatus, 3000); // Refresh every 3 seconds
    return () => clearInterval(interval);
  }, []);

  const handleStop = async () => {
    if (!confirm('Are you sure you want to stop the endpoint?')) return;
    
    try {
      await api.stopEndpoint();
      await fetchStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to stop endpoint');
    }
  };

  const handleRecount = async () => {
    try {
      const data = await api.recountTriples();
      setStatus(prev => prev ? { ...prev, triples: data.triples } : null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to recount triples');
    }
  };

  const formatUptime = (seconds: number) => {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    return `${h}h ${m}m ${s}s`;
  };

  const getStatusColor = (phase: string) => {
    switch (phase) {
      case 'running': return '#28a745';
      case 'indexing': return '#ffc107';
      case 'error': return '#dc3545';
      default: return '#6c757d';
    }
  };

  if (loading) {
    return (
      <div style={{ padding: '40px', textAlign: 'center' }}>
        <p>Loading...</p>
      </div>
    );
  }

  if (!status) {
    return (
      <div style={{ padding: '40px', textAlign: 'center' }}>
        <p>No status available</p>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: '1000px', margin: '0 auto', padding: '40px 20px' }}>
      <h1 style={{ marginBottom: '30px' }}>Dashboard</h1>

      {error && (
        <div
          style={{
            padding: '10px',
            marginBottom: '20px',
            background: '#f8d7da',
            border: '1px solid #f5c6cb',
            borderRadius: '4px',
            color: '#721c24',
          }}
        >
          {error}
        </div>
      )}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
          gap: '20px',
          marginBottom: '30px',
        }}
      >
        <div style={{ padding: '20px', background: 'white', borderRadius: '8px', boxShadow: '0 2px 4px rgba(0,0,0,0.1)' }}>
          <h3 style={{ marginBottom: '10px', fontSize: '14px', color: '#666' }}>Status</h3>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div
              style={{
                width: '12px',
                height: '12px',
                borderRadius: '50%',
                background: getStatusColor(status.phase),
              }}
            />
            <span style={{ fontSize: '20px', fontWeight: 'bold', textTransform: 'capitalize' }}>
              {status.phase}
            </span>
          </div>
        </div>

        <div style={{ padding: '20px', background: 'white', borderRadius: '8px', boxShadow: '0 2px 4px rgba(0,0,0,0.1)' }}>
          <h3 style={{ marginBottom: '10px', fontSize: '14px', color: '#666' }}>Triples</h3>
          <p style={{ fontSize: '20px', fontWeight: 'bold' }}>{status.triples.toLocaleString()}</p>
        </div>

        <div style={{ padding: '20px', background: 'white', borderRadius: '8px', boxShadow: '0 2px 4px rgba(0,0,0,0.1)' }}>
          <h3 style={{ marginBottom: '10px', fontSize: '14px', color: '#666' }}>Memory</h3>
          <p style={{ fontSize: '20px', fontWeight: 'bold' }}>{status.memMB?.toFixed(1) || '0.0'} MB</p>
        </div>

        <div style={{ padding: '20px', background: 'white', borderRadius: '8px', boxShadow: '0 2px 4px rgba(0,0,0,0.1)' }}>
          <h3 style={{ marginBottom: '10px', fontSize: '14px', color: '#666' }}>CPU</h3>
          <p style={{ fontSize: '20px', fontWeight: 'bold' }}>{status.cpu?.toFixed(1) || '0.0'}%</p>
        </div>

        <div style={{ padding: '20px', background: 'white', borderRadius: '8px', boxShadow: '0 2px 4px rgba(0,0,0,0.1)' }}>
          <h3 style={{ marginBottom: '10px', fontSize: '14px', color: '#666' }}>Uptime</h3>
          <p style={{ fontSize: '20px', fontWeight: 'bold' }}>
            {status.uptimeSec > 0 ? formatUptime(status.uptimeSec) : 'N/A'}
          </p>
        </div>

        <div style={{ padding: '20px', background: 'white', borderRadius: '8px', boxShadow: '0 2px 4px rgba(0,0,0,0.1)' }}>
          <h3 style={{ marginBottom: '10px', fontSize: '14px', color: '#666' }}>Port</h3>
          <p style={{ fontSize: '20px', fontWeight: 'bold' }}>{status.port}</p>
        </div>
      </div>

      {status.endpointUrl && (
        <div style={{ padding: '20px', background: '#e7f3ff', borderRadius: '8px', marginBottom: '20px' }}>
          <h3 style={{ marginBottom: '10px', fontSize: '14px' }}>Endpoint URL</h3>
          <a
            href={status.endpointUrl}
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: '#007bff', wordBreak: 'break-all' }}
          >
            {status.endpointUrl}
          </a>
        </div>
      )}

      {status.datasetPath && (
        <div style={{ padding: '20px', background: '#f8f9fa', borderRadius: '8px', marginBottom: '30px' }}>
          <h3 style={{ marginBottom: '10px', fontSize: '14px' }}>Dataset Path</h3>
          <code style={{ fontSize: '12px', wordBreak: 'break-all' }}>{status.datasetPath}</code>
        </div>
      )}

      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
        {status.running && (
          <>
            <button
              onClick={onQueryClick}
              style={{
                padding: '12px 24px',
                background: '#007bff',
                color: 'white',
                border: 'none',
                borderRadius: '4px',
                cursor: 'pointer',
                fontWeight: 'bold',
              }}
            >
              Open Query Console
            </button>
            <button
              onClick={handleRecount}
              style={{
                padding: '12px 24px',
                background: '#6c757d',
                color: 'white',
                border: 'none',
                borderRadius: '4px',
                cursor: 'pointer',
              }}
            >
              Recount Triples
            </button>
            <button
              onClick={handleStop}
              style={{
                padding: '12px 24px',
                background: '#dc3545',
                color: 'white',
                border: 'none',
                borderRadius: '4px',
                cursor: 'pointer',
              }}
            >
              Stop Endpoint
            </button>
          </>
        )}
      </div>
    </div>
  );
}
