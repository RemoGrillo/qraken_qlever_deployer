import React, { useState } from 'react';
import { api } from '../lib/api';

interface SetupProps {
  onStarted: () => void;
}

export default function Setup({ onStarted }: SetupProps) {
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [port, setPort] = useState<number>(7001);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>('');

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const newFiles = Array.from(e.target.files);
      setSelectedFiles([...selectedFiles, ...newFiles]);
      e.target.value = ''; // Reset input
    }
  };

  const handleRemoveFile = (index: number) => {
    setSelectedFiles(selectedFiles.filter((_, i) => i !== index));
  };

  const handleStart = async () => {
    if (selectedFiles.length === 0) {
      setError('Please select at least one file');
      return;
    }

    setLoading(true);
    setError('');

    try {
      // Upload files first
      const formData = new FormData();
      selectedFiles.forEach((file) => {
        formData.append('files', file);
      });

      const uploadResponse = await fetch('/api/upload', {
        method: 'POST',
        body: formData,
      });

      if (!uploadResponse.ok) {
        throw new Error('Failed to upload files');
      }

      const { filePaths } = await uploadResponse.json();

      // Start endpoint with uploaded file paths
      await api.startEndpoint({ files: filePaths, port });
      onStarted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start endpoint');
    } finally {
      setLoading(false);
    }
  };

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  };

  return (
    <div style={{ maxWidth: '800px', margin: '0 auto', padding: '40px 20px' }}>
      <h1 style={{ marginBottom: '10px' }}>QLever Manager</h1>
      <p style={{ color: '#666', marginBottom: '30px' }}>
        Set up your SPARQL endpoint by selecting RDF files
      </p>

      <div style={{ marginBottom: '20px' }}>
        <label style={{ display: 'block', marginBottom: '8px', fontWeight: 'bold' }}>
          RDF Files (.nt or .ttl)
        </label>
        
        <label
          style={{
            display: 'inline-block',
            padding: '10px 20px',
            background: '#007bff',
            color: 'white',
            borderRadius: '4px',
            cursor: 'pointer',
            marginBottom: '10px',
          }}
        >
          Select Files
          <input
            type="file"
            multiple
            accept=".nt,.ttl"
            onChange={handleFileSelect}
            style={{ display: 'none' }}
          />
        </label>

        {selectedFiles.length > 0 && (
          <div
            style={{
              border: '1px solid #ddd',
              borderRadius: '4px',
              padding: '10px',
              background: '#f9f9f9',
              marginTop: '10px',
            }}
          >
            <p style={{ marginBottom: '10px', fontWeight: 'bold', fontSize: '14px' }}>
              Selected files ({selectedFiles.length}):
            </p>
            {selectedFiles.map((file, index) => (
              <div
                key={index}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '8px',
                  marginBottom: '5px',
                  background: 'white',
                  borderRadius: '3px',
                }}
              >
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: '14px', fontWeight: '500' }}>{file.name}</div>
                  <div style={{ fontSize: '12px', color: '#666' }}>
                    {formatFileSize(file.size)}
                  </div>
                </div>
                <button
                  onClick={() => handleRemoveFile(index)}
                  style={{
                    padding: '4px 10px',
                    background: '#dc3545',
                    color: 'white',
                    border: 'none',
                    borderRadius: '3px',
                    cursor: 'pointer',
                    fontSize: '12px',
                  }}
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div style={{ marginBottom: '30px' }}>
        <label style={{ display: 'block', marginBottom: '8px', fontWeight: 'bold' }}>
          Port (optional)
        </label>
        <input
          type="number"
          value={port}
          onChange={(e) => setPort(parseInt(e.target.value) || 7001)}
          style={{
            width: '150px',
            padding: '10px',
            border: '1px solid #ddd',
            borderRadius: '4px',
          }}
        />
        <p style={{ fontSize: '12px', color: '#666', marginTop: '5px' }}>
          Default: 7001
        </p>
      </div>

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

      <button
        onClick={handleStart}
        disabled={loading || selectedFiles.length === 0}
        style={{
          padding: '12px 30px',
          background: loading ? '#6c757d' : '#28a745',
          color: 'white',
          border: 'none',
          borderRadius: '4px',
          cursor: loading ? 'not-allowed' : 'pointer',
          fontSize: '16px',
          fontWeight: 'bold',
        }}
      >
        {loading ? 'Starting... (This may take a few minutes)' : 'Start Endpoint'}
      </button>
    </div>
  );
}
