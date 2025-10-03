import React, { useState, useEffect } from 'react';
import { api, QueryHistoryItem } from '../lib/api';

interface QueryProps {
  onBackClick: () => void;
}

export default function Query({ onBackClick }: QueryProps) {
  const [query, setQuery] = useState('SELECT * WHERE { ?s ?p ?o } LIMIT 10');
  const [results, setResults] = useState<any>(null);
  const [history, setHistory] = useState<QueryHistoryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>('');

  useEffect(() => {
    loadHistory();
  }, []);

  const loadHistory = async () => {
    try {
      const items = await api.getHistory();
      setHistory(items);
    } catch (err) {
      console.error('Failed to load history:', err);
    }
  };

  const handleRun = async () => {
    if (!query.trim()) {
      setError('Please enter a query');
      return;
    }

    setLoading(true);
    setError('');
    setResults(null);

    try {
      const data = await api.executeQuery(query);
      setResults(data);
      await api.addToHistory(query);
      await loadHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Query failed');
    } finally {
      setLoading(false);
    }
  };

  const handleLoadFromHistory = (item: QueryHistoryItem) => {
    setQuery(item.query);
  };

  const handleClearHistory = async () => {
    if (!confirm('Clear all query history?')) return;
    try {
      await api.clearHistory();
      setHistory([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clear history');
    }
  };

  const formatDate = (ts: number) => {
    return new Date(ts).toLocaleString();
  };

  return (
    <div style={{ maxWidth: '1400px', margin: '0 auto', padding: '40px 20px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
        <h1>SPARQL Query Console</h1>
        <button
          onClick={onBackClick}
          style={{
            padding: '8px 16px',
            background: '#6c757d',
            color: 'white',
            border: 'none',
            borderRadius: '4px',
            cursor: 'pointer',
          }}
        >
          ← Back to Dashboard
        </button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 300px', gap: '20px' }}>
        <div>
          <div style={{ marginBottom: '20px' }}>
            <label style={{ display: 'block', marginBottom: '8px', fontWeight: 'bold' }}>
              SPARQL Query
            </label>
            <textarea
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  handleRun();
                }
              }}
              style={{
                width: '100%',
                minHeight: '200px',
                padding: '10px',
                fontFamily: 'monospace',
                fontSize: '14px',
                border: '1px solid #ddd',
                borderRadius: '4px',
                resize: 'vertical',
              }}
              placeholder="Enter your SPARQL query here..."
            />
            <p style={{ fontSize: '12px', color: '#666', marginTop: '5px' }}>
              Press Ctrl/Cmd + Enter to run
            </p>
          </div>

          <button
            onClick={handleRun}
            disabled={loading}
            style={{
              padding: '12px 24px',
              background: loading ? '#6c757d' : '#28a745',
              color: 'white',
              border: 'none',
              borderRadius: '4px',
              cursor: loading ? 'not-allowed' : 'pointer',
              fontWeight: 'bold',
              marginBottom: '20px',
            }}
          >
            {loading ? 'Running...' : 'Run Query'}
          </button>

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

          {results && (
            <div>
              <h2 style={{ marginBottom: '15px' }}>Results</h2>
              {results.results?.bindings?.length > 0 ? (
                <div style={{ overflowX: 'auto' }}>
                  <table
                    style={{
                      width: '100%',
                      borderCollapse: 'collapse',
                      background: 'white',
                      boxShadow: '0 2px 4px rgba(0,0,0,0.1)',
                    }}
                  >
                    <thead>
                      <tr style={{ background: '#f8f9fa' }}>
                        {results.head?.vars?.map((v: string) => (
                          <th
                            key={v}
                            style={{
                              padding: '12px',
                              textAlign: 'left',
                              borderBottom: '2px solid #dee2e6',
                              fontWeight: 'bold',
                            }}
                          >
                            {v}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {results.results.bindings.map((row: any, i: number) => (
                        <tr key={i} style={{ borderBottom: '1px solid #dee2e6' }}>
                          {results.head?.vars?.map((v: string) => (
                            <td
                              key={v}
                              style={{
                                padding: '12px',
                                maxWidth: '400px',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                            >
                              {row[v]?.value || ''}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p style={{ marginTop: '10px', color: '#666', fontSize: '14px' }}>
                    {results.results.bindings.length} result(s)
                  </p>
                </div>
              ) : (
                <p style={{ color: '#666' }}>No results</p>
              )}
            </div>
          )}
        </div>

        <div>
          <div
            style={{
              position: 'sticky',
              top: '20px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
              <h2 style={{ fontSize: '18px' }}>History</h2>
              {history.length > 0 && (
                <button
                  onClick={handleClearHistory}
                  style={{
                    padding: '4px 8px',
                    background: '#dc3545',
                    color: 'white',
                    border: 'none',
                    borderRadius: '3px',
                    cursor: 'pointer',
                    fontSize: '12px',
                  }}
                >
                  Clear
                </button>
              )}
            </div>
            <div
              style={{
                maxHeight: '600px',
                overflowY: 'auto',
                border: '1px solid #ddd',
                borderRadius: '4px',
                background: 'white',
              }}
            >
              {history.length > 0 ? (
                history.map((item, index) => (
                  <div
                    key={index}
                    onClick={() => handleLoadFromHistory(item)}
                    style={{
                      padding: '12px',
                      borderBottom: '1px solid #eee',
                      cursor: 'pointer',
                      transition: 'background 0.2s',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = '#f8f9fa';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = 'white';
                    }}
                  >
                    <pre
                      style={{
                        margin: '0 0 8px 0',
                        fontSize: '12px',
                        fontFamily: 'monospace',
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-word',
                        maxHeight: '100px',
                        overflow: 'hidden',
                      }}
                    >
                      {item.query}
                    </pre>
                    <p style={{ fontSize: '11px', color: '#999', margin: 0 }}>
                      {formatDate(item.ts)}
                    </p>
                  </div>
                ))
              ) : (
                <p style={{ padding: '20px', textAlign: 'center', color: '#999' }}>
                  No history yet
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
