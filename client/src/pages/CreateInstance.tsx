import { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';

const MAX_VISIBLE_FILES = 10;
const ACCEPTED_EXTENSIONS = ['.nt', '.ttl', '.nq', '.rdf'];

function isAcceptedFile(name: string): boolean {
  const ext = name.toLowerCase().split('.').pop();
  return ext ? ACCEPTED_EXTENSIONS.includes(`.${ext}`) : false;
}

function isFileRdf(name: string): boolean {
  return name.toLowerCase().endsWith('.rdf');
}

export default function CreateInstance() {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [folderName, setFolderName] = useState<string | null>(null);
  const [port, setPort] = useState('');
  const [loading, setLoading] = useState(false);
  const [converting, setConverting] = useState(false);
  const [error, setError] = useState('');
  const [showConvertDialog, setShowConvertDialog] = useState(false);
  const [pendingSubmit, setPendingSubmit] = useState(false);
  const [converterAvailable, setConverterAvailable] = useState<boolean | null>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  // Check if rapper converter is available on mount
  useEffect(() => {
    fetch('/api/upload/converter-status')
      .then((res) => res.json())
      .then((data) => setConverterAvailable(data.available))
      .catch(() => setConverterAvailable(false));
  }, []);

  // File statistics
  const fileStats = useMemo(() => {
    const rdfCount = selectedFiles.filter((f) => isFileRdf(f.name)).length;
    const ntCount = selectedFiles.filter((f) => f.name.toLowerCase().endsWith('.nt')).length;
    const ttlCount = selectedFiles.filter((f) => f.name.toLowerCase().endsWith('.ttl')).length;
    const nqCount = selectedFiles.filter((f) => f.name.toLowerCase().endsWith('.nq')).length;
    const totalSize = selectedFiles.reduce((sum, f) => sum + f.size, 0);
    return { rdfCount, ntCount, ttlCount, nqCount, totalSize, total: selectedFiles.length };
  }, [selectedFiles]);

  const hasRdfFiles = fileStats.rdfCount > 0;

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const newFiles = Array.from(e.target.files).filter((f) => isAcceptedFile(f.name));
      setSelectedFiles([...selectedFiles, ...newFiles]);
      setFolderName(null);
      e.target.value = '';
    }
  };

  const handleFolderSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const allFiles = Array.from(e.target.files);
      const accepted = allFiles.filter((f) => isAcceptedFile(f.name));

      if (accepted.length === 0) {
        setError('No supported RDF files found in this folder (.nt, .ttl, .nq, .rdf)');
        e.target.value = '';
        return;
      }

      // Extract folder name from webkitRelativePath
      const firstPath = allFiles[0]?.webkitRelativePath || '';
      const folder = firstPath.split('/')[0] || 'Selected folder';

      setSelectedFiles(accepted);
      setFolderName(folder);
      setError('');
      e.target.value = '';
    }
  };

  const handleRemoveFile = (index: number) => {
    setSelectedFiles(selectedFiles.filter((_, i) => i !== index));
    if (selectedFiles.length <= 1) setFolderName(null);
  };

  const handleClearAll = () => {
    setSelectedFiles([]);
    setFolderName(null);
  };

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!name.trim()) {
      setError('Instance name is required');
      return;
    }

    if (selectedFiles.length === 0) {
      setError('At least one file is required');
      return;
    }

    // If there are .rdf files, show the conversion dialog first
    if (hasRdfFiles && !pendingSubmit) {
      if (!converterAvailable) {
        setError(
          'Your selection includes .rdf (RDF/XML) files but the converter tool (rapper/raptor2) is not installed. ' +
            'Install it with: brew install raptor  — then restart the server.'
        );
        return;
      }
      setShowConvertDialog(true);
      return;
    }

    await doCreate();
  };

  const handleConvertAndContinue = () => {
    setShowConvertDialog(false);
    setPendingSubmit(true);
  };

  useEffect(() => {
    if (pendingSubmit) {
      doCreate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingSubmit]);

  const doCreate = async () => {
    try {
      setLoading(true);
      setError('');

      // 1. Upload all files (including .rdf)
      const formData = new FormData();
      selectedFiles.forEach((file) => {
        formData.append('files', file);
      });

      const uploadResponse = await fetch('/api/upload', {
        method: 'POST',
        body: formData,
      });

      if (!uploadResponse.ok) {
        const errBody = await uploadResponse.json().catch(() => ({}));
        throw new Error(errBody.error || 'Failed to upload files');
      }

      let { filePaths, rdfFiles } = (await uploadResponse.json()) as {
        filePaths: string[];
        rdfFiles: string[];
      };

      // 2. If there are .rdf files, convert them (merged into single .nt named after the instance)
      if (rdfFiles && rdfFiles.length > 0) {
        setConverting(true);

        const convertResponse = await fetch('/api/upload/convert', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            filePaths,
            outputName: name.trim(), // Merge all .rdf into {instanceName}.nt
          }),
        });

        if (!convertResponse.ok) {
          const errBody = await convertResponse.json().catch(() => ({}));
          throw new Error(errBody.error || 'Failed to convert RDF/XML files');
        }

        const convertData = await convertResponse.json();
        filePaths = convertData.convertedPaths;
        setConverting(false);
      }

      // 3. Create the QLever instance
      const data = {
        name: name.trim(),
        files: filePaths,
        ...(port && { port: parseInt(port) }),
      };

      await api.createInstance(data);
      navigate('/instances');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create instance');
      setConverting(false);
    } finally {
      setLoading(false);
      setPendingSubmit(false);
    }
  };

  // Files to show in the list (capped at MAX_VISIBLE_FILES)
  const visibleFiles = selectedFiles.slice(0, MAX_VISIBLE_FILES);
  const hiddenCount = selectedFiles.length - MAX_VISIBLE_FILES;

  return (
    <div className="container mx-auto px-4 py-8 max-w-4xl animate-slide-in">
      <button
        onClick={() => navigate('/instances')}
        className="btn btn-secondary mb-6 inline-flex items-center gap-2"
      >
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M10 19l-7-7m0 0l7-7m-7 7h18"
          />
        </svg>
        Back to Instances
      </button>

      <div className="card p-8">
        <div className="mb-8">
          <h1 className="text-3xl font-bold bg-gradient-to-r from-blue-600 to-blue-400 bg-clip-text text-transparent mb-2">
            Create New Instance
          </h1>
          <p className="text-slate-600 dark:text-slate-400">
            Set up a new QLever SPARQL endpoint
          </p>
        </div>

        {error && (
          <div className="mb-6 p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg">
            <div className="flex items-center gap-2">
              <svg
                className="w-5 h-5 text-red-600 dark:text-red-400 flex-shrink-0"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
              <span className="text-red-800 dark:text-red-200">{error}</span>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Instance Name */}
          <div>
            <label className="block text-sm font-medium mb-2">
              Instance Name <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="my-sparql-endpoint"
              disabled={loading}
              className="input"
            />
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              A unique name for this instance
            </p>
          </div>

          {/* File / Folder Selection */}
          <div>
            <label className="block text-sm font-medium mb-2">
              RDF Files (.nt, .ttl, .nq, or .rdf) <span className="text-red-500">*</span>
            </label>

            <div className="flex gap-2 flex-wrap">
              {/* Select Files button */}
              <label
                className={`inline-flex items-center gap-2 btn btn-primary cursor-pointer ${
                  loading ? 'opacity-50 cursor-not-allowed' : ''
                }`}
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
                  />
                </svg>
                Select Files
                <input
                  type="file"
                  multiple
                  accept=".nt,.ttl,.nq,.rdf"
                  onChange={handleFileSelect}
                  disabled={loading}
                  className="hidden"
                />
              </label>

              {/* Select Folder button */}
              <button
                type="button"
                onClick={() => folderInputRef.current?.click()}
                disabled={loading}
                className="btn btn-secondary inline-flex items-center gap-2"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z"
                  />
                </svg>
                Select Folder
              </button>
              <input
                ref={folderInputRef}
                type="file"
                /* @ts-ignore webkitdirectory is not in React types */
                webkitdirectory=""
                directory=""
                multiple
                onChange={handleFolderSelect}
                disabled={loading}
                className="hidden"
              />

              {/* Clear All button */}
              {selectedFiles.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearAll}
                  disabled={loading}
                  className="btn btn-secondary inline-flex items-center gap-2 text-red-600 dark:text-red-400"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                    />
                  </svg>
                  Clear All
                </button>
              )}
            </div>

            {/* Folder summary banner */}
            {folderName && (
              <div className="mt-3 p-3 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg">
                <div className="flex items-center gap-2">
                  <svg
                    className="w-5 h-5 text-blue-600 dark:text-blue-400 flex-shrink-0"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z"
                    />
                  </svg>
                  <div>
                    <p className="text-sm font-medium text-blue-800 dark:text-blue-200">
                      Folder: <span className="font-mono">{folderName}</span>
                    </p>
                    <p className="text-xs text-blue-700 dark:text-blue-300 mt-0.5">
                      {fileStats.total} supported file{fileStats.total !== 1 ? 's' : ''} found
                      ({formatFileSize(fileStats.totalSize)})
                      {fileStats.rdfCount > 0 && (
                        <span>
                          {' '}— <span className="text-amber-600 dark:text-amber-400 font-medium">{fileStats.rdfCount} .rdf</span>
                        </span>
                      )}
                      {fileStats.ttlCount > 0 && <span> · {fileStats.ttlCount} .ttl</span>}
                      {fileStats.ntCount > 0 && <span> · {fileStats.ntCount} .nt</span>}
                      {fileStats.nqCount > 0 && <span> · {fileStats.nqCount} .nq</span>}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* File list (capped at MAX_VISIBLE_FILES) */}
            {selectedFiles.length > 0 && (
              <div className="mt-4 space-y-2">
                {!folderName && (
                  <p className="text-sm text-slate-600 dark:text-slate-400 font-medium">
                    {selectedFiles.length} file{selectedFiles.length !== 1 ? 's' : ''} selected
                    ({formatFileSize(fileStats.totalSize)}):
                  </p>
                )}
                <div
                  className="space-y-2 max-h-72 overflow-y-scroll scrollbar-thin"
                  style={{ overflowY: 'scroll' }}
                >
                  {visibleFiles.map((file, index) => (
                    <div
                      key={index}
                      className={`flex items-center justify-between p-3 rounded-lg border ${
                        isFileRdf(file.name)
                          ? 'bg-amber-50 dark:bg-amber-900/20 border-amber-300 dark:border-amber-700'
                          : 'bg-slate-50 dark:bg-slate-700/50 border-slate-200 dark:border-slate-600'
                      }`}
                    >
                      <div className="flex items-center gap-3 flex-1 min-w-0">
                        <svg
                          className={`w-5 h-5 flex-shrink-0 ${
                            isFileRdf(file.name)
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-blue-600 dark:text-blue-400'
                          }`}
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                          />
                        </svg>
                        <div className="flex-1 min-w-0">
                          <div className="font-medium truncate">
                            {file.name}
                            {isFileRdf(file.name) && (
                              <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                                needs conversion
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {formatFileSize(file.size)}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveFile(index)}
                        disabled={loading}
                        className="ml-3 p-2 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors disabled:opacity-50"
                      >
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M6 18L18 6M6 6l12 12"
                          />
                        </svg>
                      </button>
                    </div>
                  ))}

                  {/* "and N more" indicator */}
                  {hiddenCount > 0 && (
                    <div className="p-3 text-center text-sm text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-700/30 rounded-lg border border-dashed border-slate-300 dark:border-slate-600">
                      … and <strong>{hiddenCount}</strong> more file{hiddenCount !== 1 ? 's' : ''}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* RDF conversion notice */}
            {hasRdfFiles && (
              <div className="mt-3 p-3 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg">
                <div className="flex gap-2">
                  <svg
                    className="w-5 h-5 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4.5c-.77-.833-2.694-.833-3.464 0L3.34 16.5c-.77.833.192 2.5 1.732 2.5z"
                    />
                  </svg>
                  <div>
                    <p className="text-sm font-medium text-amber-800 dark:text-amber-200">
                      {fileStats.rdfCount} RDF/XML file{fileStats.rdfCount > 1 ? 's' : ''} detected
                    </p>
                    <p className="text-xs text-amber-700 dark:text-amber-300 mt-1">
                      These will be converted to N-Triples and merged into a single{' '}
                      <code className="bg-amber-100 dark:bg-amber-900/40 px-1 rounded">
                        {name.trim() || '<instance-name>'}.nt
                      </code>{' '}
                      file using{' '}
                      <code className="bg-amber-100 dark:bg-amber-900/40 px-1 rounded">rapper</code>.
                      {converterAvailable === false && (
                        <span className="block mt-1 text-red-600 dark:text-red-400 font-medium">
                          ⚠️ The rapper tool is not installed. Run:{' '}
                          <code className="bg-red-100 dark:bg-red-900/40 px-1 rounded">
                            brew install raptor
                          </code>
                        </span>
                      )}
                    </p>
                  </div>
                </div>
              </div>
            )}

            <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
              Select individual files or an entire folder. Supported formats: .ttl, .nt, .nq, .rdf (RDF/XML auto-converted).
            </p>
          </div>

          {/* Port */}
          <div>
            <label className="block text-sm font-medium mb-2">
              Port (optional)
            </label>
            <input
              type="number"
              value={port}
              onChange={(e) => setPort(e.target.value)}
              placeholder="7001"
              min="1024"
              max="65535"
              disabled={loading}
              className="input w-48"
            />
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Leave empty to auto-assign the next available port (starting from 7001)
            </p>
          </div>

          {/* Info Box */}
          <div className="p-4 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg">
            <div className="flex gap-3">
              <svg
                className="w-5 h-5 text-blue-600 dark:text-blue-400 flex-shrink-0 mt-0.5"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
              <div>
                <p className="font-medium text-blue-900 dark:text-blue-100 mb-2">What happens next:</p>
                <ul className="space-y-1 text-sm text-blue-800 dark:text-blue-200">
                  {hasRdfFiles && (
                    <li className="flex items-start gap-2">
                      <span>•</span>
                      <span>
                        {fileStats.rdfCount} RDF/XML file{fileStats.rdfCount > 1 ? 's' : ''} will
                        be converted &amp; merged into{' '}
                        <strong>{name.trim() || '<instance-name>'}.nt</strong>
                      </span>
                    </li>
                  )}
                  <li className="flex items-start gap-2">
                    <span>•</span>
                    <span>Index will be built from your RDF files (this may take a while)</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span>•</span>
                    <span>QLever server will start automatically on the specified port</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span>•</span>
                    <span>You can query the endpoint once it's running</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span>•</span>
                    <span>The instance can be stopped and restarted without rebuilding the index</span>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="flex gap-3 pt-4">
            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? (
                <>
                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                  {converting ? 'Converting RDF/XML files...' : 'Creating Instance...'}
                </>
              ) : (
                <>
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M12 4v16m8-8H4"
                    />
                  </svg>
                  Create Instance
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => navigate('/instances')}
              disabled={loading}
              className="btn btn-secondary disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>

      {/* RDF Conversion Confirmation Dialog */}
      {showConvertDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-800 rounded-xl shadow-2xl max-w-lg w-full mx-4 p-6 animate-slide-in">
            <div className="flex items-center gap-3 mb-4">
              <div className="flex-shrink-0 w-10 h-10 rounded-full bg-amber-100 dark:bg-amber-900/40 flex items-center justify-center">
                <svg
                  className="w-6 h-6 text-amber-600 dark:text-amber-400"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                  />
                </svg>
              </div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                RDF/XML Conversion Required
              </h2>
            </div>

            <div className="mb-6">
              <p className="text-slate-700 dark:text-slate-300 mb-3">
                Your selection includes <strong>{fileStats.rdfCount}</strong> RDF/XML file
                {fileStats.rdfCount > 1 ? 's' : ''} that QLever cannot index directly.
              </p>

              <div className="bg-slate-50 dark:bg-slate-700/50 rounded-lg p-3 mb-3">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">
                  Conversion plan:
                </p>
                <div
                  className="space-y-1 max-h-40 overflow-y-scroll"
                  style={{ overflowY: 'scroll' }}
                >
                  {selectedFiles
                    .filter((f) => isFileRdf(f.name))
                    .slice(0, MAX_VISIBLE_FILES)
                    .map((f, i) => (
                      <div
                        key={i}
                        className="text-sm text-slate-600 dark:text-slate-400 flex items-center gap-2"
                      >
                        <svg
                          className="w-4 h-4 text-amber-500 flex-shrink-0"
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                          />
                        </svg>
                        <span className="truncate">{f.name}</span>
                      </div>
                    ))}
                  {fileStats.rdfCount > MAX_VISIBLE_FILES && (
                    <div className="text-sm text-slate-500 dark:text-slate-400 pl-6">
                      … and <strong>{fileStats.rdfCount - MAX_VISIBLE_FILES}</strong> more .rdf file
                      {fileStats.rdfCount - MAX_VISIBLE_FILES !== 1 ? 's' : ''}
                    </div>
                  )}
                </div>

                <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-600">
                  <div className="flex items-center gap-2 text-sm">
                    <svg
                      className="w-4 h-4 text-green-600 dark:text-green-400"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                      />
                    </svg>
                    <span className="text-slate-700 dark:text-slate-300">
                      All merged into →{' '}
                      <strong className="text-green-600 dark:text-green-400">
                        {name.trim() || '<instance-name>'}.nt
                      </strong>
                    </span>
                  </div>
                </div>
              </div>

              <p className="text-sm text-slate-600 dark:text-slate-400">
                The conversion uses{' '}
                <code className="bg-slate-100 dark:bg-slate-700 px-1 rounded">rapper</code> to
                convert each file and merge them into a single N-Triples output. This may take a
                moment depending on file sizes.
              </p>
            </div>

            <div className="flex gap-3 justify-end">
              <button onClick={() => setShowConvertDialog(false)} className="btn btn-secondary">
                Cancel
              </button>
              <button
                onClick={handleConvertAndContinue}
                className="btn btn-primary flex items-center gap-2"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                  />
                </svg>
                Convert &amp; Continue
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
