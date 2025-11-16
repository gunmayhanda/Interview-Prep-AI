import { useState, useEffect } from 'react';
import * as api from '../api';

export default function DocumentsPanel({ sessionId, onDocumentsUpdated }) {
  const [documents, setDocuments] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const initialize = async () => {
      setLoading(true);
      try {
        // Load documents first
        const docs = await api.getDocuments();
        setDocuments(docs);
        
        // Then load selected documents for the session
        if (sessionId) {
          try {
            const sessionInfo = await api.getSessionInfo(sessionId);
            if (sessionInfo.selected_document_ids && Array.isArray(sessionInfo.selected_document_ids)) {
              // Filter out any document IDs that no longer exist in the library
              const validDocIds = docs.map((d) => d.id);
              const filteredSelectedIds = sessionInfo.selected_document_ids.filter((id) =>
                validDocIds.includes(id)
              );
              
              // If we filtered out some IDs, update the session to remove invalid references
              if (filteredSelectedIds.length !== sessionInfo.selected_document_ids.length) {
                // Auto-save the cleaned selection (or default to all if none valid)
                const idsToSave = filteredSelectedIds.length > 0 
                  ? filteredSelectedIds 
                  : (docs.length > 0 ? docs.map((d) => d.id) : []);
                if (idsToSave.length > 0) {
                  await api.selectDocuments(sessionId, idsToSave);
                  setSelectedIds(idsToSave);
                } else {
                  setSelectedIds([]);
                }
              } else {
                // No filtering needed, use the valid selection
                if (filteredSelectedIds.length > 0) {
                  setSelectedIds(filteredSelectedIds);
                } else {
                  // If no valid selected docs, default to all documents but don't auto-save
                  // (let user explicitly choose)
                  if (docs.length > 0) {
                    setSelectedIds(docs.map((d) => d.id));
                  } else {
                    setSelectedIds([]);
                  }
                }
              }
            } else {
              // Default: select all documents if no selection exists, but don't auto-save
              // (let user explicitly choose)
              if (docs.length > 0) {
                setSelectedIds(docs.map((d) => d.id));
              } else {
                setSelectedIds([]);
              }
            }
          } catch (err) {
            console.error('Failed to load selected documents:', err);
            // On error, default to selecting all documents in UI but don't save
            if (docs.length > 0) {
              setSelectedIds(docs.map((d) => d.id));
            } else {
              setSelectedIds([]);
            }
          }
        } else {
          setSelectedIds([]);
        }
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };
    initialize();
  }, [sessionId]);

  const loadDocuments = async () => {
    try {
      const docs = await api.getDocuments();
      setDocuments(docs);
      return docs;
    } catch (err) {
      setError(err.message);
      throw err;
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    setError('');
    try {
      await api.uploadDocument(file);
      await loadDocuments(); // Reload library.
      if (onDocumentsUpdated) {
        onDocumentsUpdated();
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
      e.target.value = ''; // Reset file input.
    }
  };

  const handleToggleDocument = async (docId) => {
    const newSelection = selectedIds.includes(docId)
      ? selectedIds.filter((id) => id !== docId)
      : [...selectedIds, docId];
    
    setSelectedIds(newSelection);
    
    // Auto-save the selection when toggling (if sessionId is available).
    if (sessionId && newSelection.length > 0) {
      try {
        await api.selectDocuments(sessionId, newSelection);
        if (onDocumentsUpdated) {
          onDocumentsUpdated();
        }
      } catch (err) {
        console.error('Failed to auto-save document selection:', err);
        // Don't show error to user for auto-save, just log it.
      }
    }
  };

  const handleApplySelection = async () => {
    if (!sessionId || selectedIds.length === 0) return;

    setLoading(true);
    setError('');
    try {
      await api.selectDocuments(sessionId, selectedIds);
      alert(`Updated session to use ${selectedIds.length} document(s).`);
      if (onDocumentsUpdated) {
        onDocumentsUpdated();
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const getTypeBadgeColor = (type) => {
    switch (type) {
      case 'cv':
        return '#007bff';
      case 'job_description':
        return '#28a745';
      case 'note':
        return '#ffc107';
      default:
        return '#6c757d';
    }
  };

  return (
    <div className="panel">
      <h2>Documents</h2>
      <p style={{ color: '#666', marginBottom: '20px' }}>
        Upload and manage documents. Select which documents to use for the current session.
      </p>

      <div className="form-group">
        <label>Upload document (PDF or TXT):</label>
        <input
          type="file"
          accept=".pdf,.txt"
          onChange={handleFileUpload}
          disabled={uploading}
        />
        {uploading && <div style={{ marginTop: '5px', color: '#666' }}>Uploading...</div>}
      </div>

      {error && <div className="error">{error}</div>}

      {loading && documents.length === 0 ? (
        <div className="loading">Loading documents...</div>
      ) : documents.length === 0 ? (
        <div style={{ textAlign: 'center', color: '#999', padding: '40px' }}>
          No documents uploaded yet. Upload a PDF or TXT file to get started.
        </div>
      ) : (
        <>
          <div style={{ marginBottom: '20px' }}>
            <h3 style={{ fontSize: '16px', marginBottom: '10px' }}>Document Library</h3>
            <div style={{ maxHeight: '300px', overflowY: 'auto', border: '1px solid #ddd', borderRadius: '4px', padding: '10px' }}>
              {documents.map((doc) => (
                <div
                  key={doc.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    padding: '10px',
                    borderBottom: '1px solid #eee',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(doc.id)}
                    onChange={() => handleToggleDocument(doc.id)}
                  />
                  <span
                    style={{
                      display: 'inline-block',
                      padding: '2px 8px',
                      borderRadius: '3px',
                      fontSize: '12px',
                      background: getTypeBadgeColor(doc.type),
                      color: 'white',
                      fontWeight: '500',
                    }}
                  >
                    {doc.type}
                  </span>
                  <span style={{ flex: 1, fontSize: '14px' }}>{doc.filename}</span>
                  <span style={{ fontSize: '12px', color: '#666' }}>
                    {new Date(doc.uploaded_at).toLocaleDateString()}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
            <button
              onClick={handleApplySelection}
              disabled={loading || selectedIds.length === 0}
            >
              {loading ? 'Applying...' : `Apply Selection (${selectedIds.length} selected)`}
            </button>
            <span style={{ fontSize: '14px', color: '#666' }}>
              {selectedIds.length} of {documents.length} documents selected for this session
            </span>
          </div>
        </>
      )}
    </div>
  );
}

