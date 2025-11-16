import { useState, useEffect } from 'react';
import * as api from '../api';

export default function SessionManager({
  sessions,
  currentSessionId,
  onSwitchSession,
  onCreateSession,
  onRenameSession,
  onDeleteSession,
  onClose,
}) {
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newSessionName, setNewSessionName] = useState('');
  const [newSessionProvider, setNewSessionProvider] = useState('ollama_cloud');
  const [creating, setCreating] = useState(false);
  const [renamingId, setRenamingId] = useState(null);
  const [renameValue, setRenameValue] = useState('');
  const [deletingId, setDeletingId] = useState(null);

  const handleCreate = async () => {
    setCreating(true);
    try {
      const result = await api.createSession(newSessionName || null, newSessionProvider);
      onCreateSession(result);
      setShowCreateForm(false);
      setNewSessionName('');
      setNewSessionProvider('ollama_cloud');
    } catch (error) {
      alert(`Failed to create session: ${error.message}`);
    } finally {
      setCreating(false);
    }
  };

  const handleStartRename = (session) => {
    setRenamingId(session.id);
    setRenameValue(session.name);
  };

  const handleConfirmRename = async (sessionId) => {
    try {
      await api.renameSession(sessionId, renameValue);
      onRenameSession(sessionId, renameValue);
      setRenamingId(null);
      setRenameValue('');
    } catch (error) {
      alert(`Failed to rename session: ${error.message}`);
    }
  };

  const handleDelete = async (sessionId) => {
    if (!confirm('Are you sure you want to delete this session?')) {
      return;
    }
    setDeletingId(sessionId);
    try {
      await api.deleteSession(sessionId);
      onDeleteSession(sessionId);
    } catch (error) {
      alert(`Failed to delete session: ${error.message}`);
    } finally {
      setDeletingId(null);
    }
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return 'Unknown';
    try {
      const date = new Date(dateStr);
      return date.toLocaleDateString() + ' ' + date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return dateStr;
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.5)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1000,
      }}
      onClick={onClose}
    >
      <div
        style={{
          backgroundColor: 'white',
          borderRadius: '8px',
          padding: '24px',
          maxWidth: '600px',
          width: '90%',
          maxHeight: '80vh',
          overflow: 'auto',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <h2 style={{ margin: 0 }}>Manage Sessions</h2>
          <button onClick={onClose} style={{ padding: '4px 12px' }}>
            ✕
          </button>
        </div>

        {!showCreateForm ? (
          <button
            onClick={() => setShowCreateForm(true)}
            style={{
              width: '100%',
              padding: '12px',
              marginBottom: '20px',
              backgroundColor: '#007bff',
              color: 'white',
              border: 'none',
              borderRadius: '4px',
              cursor: 'pointer',
            }}
          >
            ➕ Create New Session
          </button>
        ) : (
          <div style={{ marginBottom: '20px', padding: '16px', backgroundColor: '#f5f5f5', borderRadius: '4px' }}>
            <h3 style={{ marginTop: 0 }}>Create Session</h3>
            <div style={{ marginBottom: '12px' }}>
              <label style={{ display: 'block', marginBottom: '4px' }}>Name (optional)</label>
              <input
                type="text"
                value={newSessionName}
                onChange={(e) => setNewSessionName(e.target.value)}
                placeholder="Leave empty for auto-generated name"
                style={{ width: '100%', padding: '8px', boxSizing: 'border-box' }}
              />
            </div>
            <div style={{ marginBottom: '12px' }}>
              <label style={{ display: 'block', marginBottom: '4px', fontSize: '12px' }}>Model Provider:</label>
              <select
                value={newSessionProvider}
                onChange={(e) => setNewSessionProvider(e.target.value)}
                style={{ width: '100%', padding: '8px', boxSizing: 'border-box' }}
              >
                <option value="ollama_cloud">Ollama Cloud</option>
                <option value="ollama_local">Ollama Local</option>
                <option value="openai">OpenAI API</option>
                <option value="azure_openai">Azure OpenAI</option>
              </select>
            </div>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                onClick={handleCreate}
                disabled={creating}
                style={{
                  padding: '8px 16px',
                  backgroundColor: '#007bff',
                  color: 'white',
                  border: 'none',
                  borderRadius: '4px',
                  cursor: 'pointer',
                }}
              >
                {creating ? 'Creating...' : 'Create'}
              </button>
              <button
                onClick={() => {
                  setShowCreateForm(false);
                  setNewSessionName('');
                  setNewSessionProvider('ollama_cloud');
                }}
                style={{
                  padding: '8px 16px',
                  backgroundColor: '#6c757d',
                  color: 'white',
                  border: 'none',
                  borderRadius: '4px',
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        <div style={{ maxHeight: '400px', overflowY: 'auto' }}>
          {sessions.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px', color: '#666' }}>No sessions yet</div>
          ) : (
            sessions.map((session) => (
              <div
                key={session.id}
                style={{
                  padding: '16px',
                  marginBottom: '12px',
                  border: '1px solid #ddd',
                  borderRadius: '4px',
                  backgroundColor: session.id === currentSessionId ? '#e7f3ff' : 'white',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start', marginBottom: '8px' }}>
                  <div style={{ flex: 1 }}>
                    {renamingId === session.id ? (
                      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                        <input
                          type="text"
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          style={{ flex: 1, padding: '4px 8px' }}
                          autoFocus
                        />
                        <button
                          onClick={() => handleConfirmRename(session.id)}
                          style={{ padding: '4px 12px', fontSize: '12px' }}
                        >
                          ✓
                        </button>
                        <button
                          onClick={() => {
                            setRenamingId(null);
                            setRenameValue('');
                          }}
                          style={{ padding: '4px 12px', fontSize: '12px' }}
                        >
                          ✕
                        </button>
                      </div>
                    ) : (
                      <h3 style={{ margin: 0, fontSize: '16px' }}>{session.name}</h3>
                    )}
                    <div style={{ fontSize: '12px', color: '#666', marginTop: '4px' }}>
                      Created: {formatDate(session.created_at)} • Last accessed: {formatDate(session.last_accessed)}
                    </div>
                    <div style={{ fontSize: '12px', color: '#666', marginTop: '4px' }}>
                      {session.num_documents} docs • {session.research_count} research messages • Mock: {session.mock_status}
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
                  {session.id !== currentSessionId && (
                    <button
                      onClick={() => onSwitchSession(session.id)}
                      style={{
                        padding: '6px 12px',
                        fontSize: '12px',
                        backgroundColor: '#28a745',
                        color: 'white',
                        border: 'none',
                        borderRadius: '4px',
                        cursor: 'pointer',
                      }}
                    >
                      Switch
                    </button>
                  )}
                  {session.id === currentSessionId && (
                    <span style={{ padding: '6px 12px', fontSize: '12px', color: '#28a745', fontWeight: 'bold' }}>
                      Current
                    </span>
                  )}
                  {renamingId !== session.id && (
                    <button
                      onClick={() => handleStartRename(session)}
                      style={{
                        padding: '6px 12px',
                        fontSize: '12px',
                        backgroundColor: '#ffc107',
                        color: 'black',
                        border: 'none',
                        borderRadius: '4px',
                        cursor: 'pointer',
                      }}
                    >
                      Rename
                    </button>
                  )}
                  <button
                    onClick={() => handleDelete(session.id)}
                    disabled={deletingId === session.id}
                    style={{
                      padding: '6px 12px',
                      fontSize: '12px',
                      backgroundColor: '#dc3545',
                      color: 'white',
                      border: 'none',
                      borderRadius: '4px',
                      cursor: 'pointer',
                      opacity: deletingId === session.id ? 0.5 : 1,
                    }}
                  >
                    {deletingId === session.id ? 'Deleting...' : 'Delete'}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

