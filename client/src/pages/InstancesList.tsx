import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, Instance } from '../lib/api';

export default function InstancesList() {
  const navigate = useNavigate();
  const [instances, setInstances] = useState<Instance[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>('');
  const [actionLoading, setActionLoading] = useState<string>('');

  const loadInstances = async () => {
    try {
      setLoading(true);
      const data = await api.listInstances();
      setInstances(data);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load instances');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInstances();
    const interval = setInterval(loadInstances, 5000);
    return () => clearInterval(interval);
  }, []);

  const handleStart = async (id: string) => {
    try {
      setActionLoading(id);
      await api.startInstance(id);
      await loadInstances();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to start instance');
    } finally {
      setActionLoading('');
    }
  };

  const handleStop = async (id: string) => {
    try {
      setActionLoading(id);
      await api.stopInstance(id);
      await loadInstances();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to stop instance');
    } finally {
      setActionLoading('');
    }
  };

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`Are you sure you want to delete instance "${name}"? This will remove all index files.`)) {
      return;
    }
    try {
      setActionLoading(id);
      await api.deleteInstance(id);
      await loadInstances();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to delete instance');
    } finally {
      setActionLoading('');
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

  const formatDate = (timestamp: number) => {
    return new Date(timestamp).toLocaleString();
  };

  if (loading && instances.length === 0) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-slate-600 dark:text-slate-400">Loading instances...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-8 max-w-7xl animate-slide-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-8">
        <div>
          <h1 className="text-4xl font-bold bg-gradient-to-r from-blue-600 to-blue-400 bg-clip-text text-transparent">
            QLever Instances
          </h1>
          <p className="text-slate-600 dark:text-slate-400 mt-2">
            Manage your Qlever SPARQL endpoints
          </p>
        </div>
        <button
          onClick={() => navigate('/instances/new')}
          className="btn btn-primary flex items-center gap-2 shadow-lg hover:shadow-xl"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          New Instance
        </button>
      </div>

      {/* Error Message */}
      {error && (
        <div className="mb-6 p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg">
          <div className="flex items-center gap-2">
            <svg className="w-5 h-5 text-red-600 dark:text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <span className="text-red-800 dark:text-red-200">{error}</span>
          </div>
        </div>
      )}

      {/* Empty State */}
      {instances.length === 0 ? (
        <div className="card p-12 text-center">
          <div className="max-w-md mx-auto">
            <div className="mb-4">
              <svg className="w-24 h-24 mx-auto text-slate-300 dark:text-slate-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
              </svg>
            </div>
            <h3 className="text-xl font-semibold mb-2">No instances yet</h3>
            <p className="text-slate-600 dark:text-slate-400 mb-6">
              Create your first QLever instance to get started with SPARQL queries.
            </p>
            <button
              onClick={() => navigate('/instances/new')}
              className="btn btn-primary inline-flex items-center gap-2"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
              Create Instance
            </button>
          </div>
        </div>
      ) : (
        /* Instances Grid */
        <div className="grid gap-6">
          {instances.map((instance) => (
            <div key={instance.id} className="card p-6 hover:shadow-2xl transition-all duration-300">
              <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
                {/* Instance Info */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-3 mb-3">
                    <h2 className="text-2xl font-semibold truncate">{instance.name}</h2>
                    <span className={getStatusBadgeClass(instance.status)}>
                      {instance.status}
                    </span>
                  </div>
                  
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
                    <div className="flex items-center gap-2 text-sm">
                      <svg className="w-4 h-4 text-blue-600 dark:text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 9l3 3-3 3m5 0h3M5 20h14a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                      </svg>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400">Port:</span>
                        <span className="ml-1 font-medium">{instance.port}</span>
                      </div>
                    </div>
                    
                    <div className="flex items-center gap-2 text-sm">
                      <svg className="w-4 h-4 text-green-600 dark:text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                      </svg>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400">Triples:</span>
                        <span className="ml-1 font-medium">
                          {instance.triples?.toLocaleString() || 'N/A'}
                        </span>
                      </div>
                    </div>
                    
                    <div className="flex items-center gap-2 text-sm col-span-2">
                      <svg className="w-4 h-4 text-slate-600 dark:text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                      </svg>
                      <div className="truncate">
                        <span className="text-slate-500 dark:text-slate-400">Created:</span>
                        <span className="ml-1 font-medium text-xs">{formatDate(instance.createdAt)}</span>
                      </div>
                    </div>
                  </div>
                  
                  {instance.error && (
                    <div className="p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg">
                      <p className="text-sm text-red-800 dark:text-red-200 flex items-start gap-2">
                        <svg className="w-4 h-4 mt-0.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                        <span>{instance.error}</span>
                      </p>
                    </div>
                  )}
                </div>
                
                {/* Action Buttons */}
                <div className="flex flex-wrap lg:flex-col gap-2 lg:min-w-[120px]">
                  {instance.status === 'stopped' && (
                    <button
                      onClick={() => handleStart(instance.id)}
                      disabled={actionLoading === instance.id}
                      className="btn btn-success flex-1 lg:flex-none disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {actionLoading === instance.id ? 'Starting...' : 'Start'}
                    </button>
                  )}
                  {instance.status === 'running' && (
                    <button
                      onClick={() => handleStop(instance.id)}
                      disabled={actionLoading === instance.id}
                      className="btn btn-warning flex-1 lg:flex-none disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {actionLoading === instance.id ? 'Stopping...' : 'Stop'}
                    </button>
                  )}
                  <button
                    onClick={() => navigate(`/instances/${instance.id}`)}
                    className="btn btn-primary flex-1 lg:flex-none"
                  >
                    View
                  </button>
                  <button
                    onClick={() => handleDelete(instance.id, instance.name)}
                    disabled={actionLoading === instance.id}
                    className="btn btn-danger flex-1 lg:flex-none disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Delete
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
