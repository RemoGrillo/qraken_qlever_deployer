import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { api, Instance, InstanceStats, QueryHistoryItem } from '../lib/api';

export default function InstanceDetails() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  
  const [instance, setInstance] = useState<Instance | null>(null);
  const [stats, setStats] = useState<InstanceStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  
  const [query, setQuery] = useState('SELECT * WHERE { ?s ?p ?o } LIMIT 10');
  const [queryResults, setQueryResults] = useState<any>(null);
  const [queryError, setQueryError] = useState('');
  const [queryLoading, setQueryLoading] = useState(false);
  const [history, setHistory] = useState<QueryHistoryItem[]>([]);
  
  const [actionLoading, setActionLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'dashboard' | 'query'>('dashboard');

  const loadInstance = async () => {
    if (!id) return;
    try {
      const data = await api.getInstance(id);
      setInstance(data);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load instance');
    }
  };

  const loadStats = async () => {
    if (!id) return;
    try {
      const data = await api.getInstanceStats(id);
      setStats(data);
    } catch (err) {
      console.error('Failed to load stats:', err);
    }
  };

  const loadHistory = async () => {
    if (!id) return;
    try {
      const data = await api.getInstanceHistory(id);
      setHistory(data);
    } catch (err) {
      console.error('Failed to load history:', err);
    }
  };

  useEffect(() => {
    const init = async () => {
      setLoading(true);
      await loadInstance();
      await loadStats();
      await loadHistory();
      setLoading(false);
    };
    
    init();
    
    const interval = setInterval(() => {
      loadInstance();
      loadStats();
    }, 3000);
    
    return () => clearInterval(interval);
  }, [id]);

  const handleStart = async () => {
    if (!id) return;
    try {
      setActionLoading(true);
      await api.startInstance(id);
      await loadInstance();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to start instance');
    } finally {
      setActionLoading(false);
    }
  };

  const handleStop = async () => {
    if (!id) return;
    try {
      setActionLoading(true);
      await api.stopInstance(id);
      await loadInstance();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to stop instance');
    } finally {
      setActionLoading(false);
    }
  };

  const handleRecountTriples = async () => {
    if (!id) return;
    try {
      setActionLoading(true);
      await api.recountInstanceTriples(id);
      await loadInstance();
      await loadStats();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to recount triples');
    } finally {
      setActionLoading(false);
    }
  };

  const handleExecuteQuery = async () => {
    if (!id || !query.trim()) return;
    
    try {
      setQueryLoading(true);
      setQueryError('');
      const results = await api.queryInstance(id, query);
      setQueryResults(results);
      
      await api.addToInstanceHistory(id, query);
      await loadHistory();
    } catch (err) {
      setQueryError(err instanceof Error ? err.message : 'Query failed');
      setQueryResults(null);
    } finally {
      setQueryLoading(false);
    }
  };

  const getStatusBadgeClass = (status: Instance['status']) => {
    switch (status) {
      case 'running': return 'badge badge-running';
      case 'stopped': return 'badge badge-stopped';
      case 'indexing': return 'badge badge-indexing animate-pulse';
      case 'error': return 'badge badge-error';
      default: return 'badge badge-stopped';
    }
  };

  const formatUptime = (seconds: number) => {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    return `${hours}h ${minutes}m ${secs}s`;
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-slate-600 dark:text-slate-400">Loading instance...</p>
        </div>
      </div>
    );
  }

  if (error || !instance) {
    return (
      <div className="container mx-auto px-4 py-8 max-w-4xl">
        <button
          onClick={() => navigate('/instances')}
          className="btn btn-secondary mb-6 inline-flex items-center gap-2"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
          </svg>
          Back to Instances
        </button>
        <div className="card p-6 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800">
          <p className="text-red-800 dark:text-red-200">{error || 'Instance not found'}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-8 max-w-7xl animate-slide-in">
      <button
        onClick={() => navigate('/instances')}
        className="btn btn-secondary mb-6 inline-flex items-center gap-2"
      >
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
        </svg>
        Back to Instances
      </button>

      {/* Header */}
      <div className="card p-6 mb-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <h1 className="text-3xl font-bold">{instance.name}</h1>
              <span className={getStatusBadgeClass(instance.status)}>
                {instance.status}
              </span>
            </div>
            {instance.status === 'running' && (
              <p className="text-sm text-slate-600 dark:text-slate-400 font-mono">
                http://localhost:{instance.port}
              </p>
            )}
          </div>
          
          <div className="flex flex-wrap gap-2">
            {instance.status === 'stopped' && (
              <button
                onClick={handleStart}
                disabled={actionLoading}
                className="btn btn-success disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {actionLoading ? 'Starting...' : 'Start'}
              </button>
            )}
            {instance.status === 'running' && (
              <>
                <button
                  onClick={handleStop}
                  disabled={actionLoading}
                  className="btn btn-warning disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {actionLoading ? 'Stopping...' : 'Stop'}
                </button>
                <button
                  onClick={handleRecountTriples}
                  disabled={actionLoading}
                  className="btn btn-primary disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Recount Triples
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="mb-6">
        <div className="border-b border-slate-200 dark:border-slate-700">
          <div className="flex gap-4">
            <button
              onClick={() => setActiveTab('dashboard')}
              className={`px-4 py-3 font-medium border-b-2 transition-colors ${
                activeTab === 'dashboard'
                  ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <div className="flex items-center gap-2">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                </svg>
                Dashboard
              </div>
            </button>
            <button
              onClick={() => setActiveTab('query')}
              className={`px-4 py-3 font-medium border-b-2 transition-colors ${
                activeTab === 'query'
                  ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <div className="flex items-center gap-2">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 9l3 3-3 3m5 0h3M5 20h14a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
                Query Console
              </div>
            </button>
          </div>
        </div>
      </div>

      {/* Dashboard Tab */}
      {activeTab === 'dashboard' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          <div className="card p-6">
            <div className="flex items-center gap-3 mb-2">
              <div className="p-2 bg-blue-100 dark:bg-blue-900/30 rounded-lg">
                <svg className="w-5 h-5 text-blue-600 dark:text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 9l3 3-3 3m5 0h3M5 20h14a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
              </div>
              <h3 className="text-sm font-medium text-slate-600 dark:text-slate-400">Port</h3>
            </div>
            <p className="text-3xl font-bold">{instance.port}</p>
          </div>

          <div className="card p-6">
            <div className="flex items-center gap-3 mb-2">
              <div className="p-2 bg-green-100 dark:bg-green-900/30 rounded-lg">
                <svg className="w-5 h-5 text-green-600 dark:text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
              </div>
              <h3 className="text-sm font-medium text-slate-600 dark:text-slate-400">Triples</h3>
            </div>
            <p className="text-3xl font-bold">
              {stats?.triples?.toLocaleString() || instance.triples?.toLocaleString() || 'N/A'}
            </p>
          </div>

          {instance.status === 'running' && stats && (
            <>
              <div className="card p-6">
                <div className="flex items-center gap-3 mb-2">
                  <div className="p-2 bg-purple-100 dark:bg-purple-900/30 rounded-lg">
                    <svg className="w-5 h-5 text-purple-600 dark:text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                    </svg>
                  </div>
                  <h3 className="text-sm font-medium text-slate-600 dark:text-slate-400">CPU</h3>
                </div>
                <p className="text-3xl font-bold">{stats.cpu.toFixed(1)}%</p>
              </div>

              <div className="card p-6">
                <div className="flex items-center gap-3 mb-2">
                  <div className="p-2 bg-amber-100 dark:bg-amber-900/30 rounded-lg">
                    <svg className="w-5 h-5 text-amber-600 dark:text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 7v10c0 2.21 3.582 4 8 4s8-1.79 8-4V7M4 7c0 2.21 3.582 4 8 4s8-1.79 8-4M4 7c0-2.21 3.582-4 8-4s8 1.79 8 4" />
                    </svg>
                  </div>
                  <h3 className="text-sm font-medium text-slate-600 dark:text-slate-400">Memory</h3>
                </div>
                <p className="text-3xl font-bold">{stats.memMB.toFixed(0)} MB</p>
              </div>

              <div className="card p-6">
                <div className="flex items-center gap-3 mb-2">
                  <div className="p-2 bg-cyan-100 dark:bg-cyan-900/30 rounded-lg">
                    <svg className="w-5 h-5 text-cyan-600 dark:text-cyan-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                  </div>
                  <h3 className="text-sm font-medium text-slate-600 dark:text-slate-400">Uptime</h3>
                </div>
                <p className="text-2xl font-bold">{formatUptime(stats.uptimeSec)}</p>
              </div>
            </>
          )}
        </div>
      )}

      {/* Query Tab */}
      {activeTab === 'query' && (
        <div className="grid lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <div className="card p-6">
              <label className="block text-sm font-medium mb-3">SPARQL Query</label>
              <textarea
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                disabled={instance.status !== 'running' || queryLoading}
                className="input font-mono text-sm min-h-[200px] resize-y"
                placeholder="Enter your SPARQL query..."
              />
              <button
                onClick={handleExecuteQuery}
                disabled={instance.status !== 'running' || queryLoading || !query.trim()}
                className="mt-4 btn btn-primary disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {queryLoading ? (
                  <>
                    <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                    Executing...
                  </>
                ) : (
                  'Execute Query'
                )}
              </button>
            </div>

            {queryError && (
              <div className="card p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800">
                <p className="text-red-800 dark:text-red-200">{queryError}</p>
              </div>
            )}

            {queryResults && (
              <div className="card p-6">
                <h3 className="text-lg font-semibold mb-4">Results</h3>
                <div className="overflow-x-auto scrollbar-thin">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-700">
                        {queryResults.head?.vars?.map((v: string) => (
                          <th key={v} className="text-left p-3 font-semibold">
                            {v}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {queryResults.results?.bindings?.map((row: any, i: number) => (
                        <tr key={i} className="hover:bg-slate-50 dark:hover:bg-slate-700/50">
                          {queryResults.head.vars.map((v: string) => (
                            <td key={v} className="p-3 font-mono text-xs">
                              {row[v]?.value || ''}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-4">
                  {queryResults.results?.bindings?.length || 0} results
                </p>
              </div>
            )}
          </div>

          <div className="space-y-4">
            <div className="card p-4">
              <h3 className="font-semibold mb-3 flex items-center gap-2">
                <svg className="w-5 h-5 text-slate-600 dark:text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                Query History
              </h3>
              <div className="space-y-2 max-h-[600px] overflow-y-auto scrollbar-thin">
                {history.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400 text-center py-4">
                    No queries yet
                  </p>
                ) : (
                  history.slice(0, 20).map((item, index) => (
                    <button
                      key={index}
                      onClick={() => setQuery(item.query)}
                      className="w-full text-left p-3 rounded-lg bg-slate-50 dark:bg-slate-700/50 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                    >
                      <p className="font-mono text-xs truncate mb-1">
                        {item.query}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {new Date(item.ts).toLocaleString()}
                      </p>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
