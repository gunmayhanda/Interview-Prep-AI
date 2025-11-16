import { useState } from 'react';
import * as api from '../api';

export default function SessionSidebar({
  sessions,
  currentSessionId,
  onSwitchSession,
  onCreateSession,
  onRenameSession,
  onDeleteSession,
}) {
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newSessionName, setNewSessionName] = useState('');
  const [newSessionProvider, setNewSessionProvider] = useState('ollama_cloud');
  const [creating, setCreating] = useState(false);
  const [renamingId, setRenamingId] = useState(null);
  const [renameValue, setRenameValue] = useState('');
  const [hoveredSessionId, setHoveredSessionId] = useState(null);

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

  const handleDoubleClick = (session) => {
    if (renamingId === session.id) return;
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

  const handleCancelRename = () => {
    setRenamingId(null);
    setRenameValue('');
  };

  const handleDelete = async (sessionId, sessionName) => {
    if (!confirm(`Are you sure you want to delete "${sessionName}"?`)) {
      return;
    }
    try {
      await api.deleteSession(sessionId);
      onDeleteSession(sessionId);
    } catch (error) {
      alert(`Failed to delete session: ${error.message}`);
    }
  };

  const formatTime = (dateStr) => {
    if (!dateStr) return '';
    try {
      const date = new Date(dateStr);
      const now = new Date();
      const diffMs = now - date;
      const diffMins = Math.floor(diffMs / 60000);
      const diffHours = Math.floor(diffMs / 3600000);
      const diffDays = Math.floor(diffMs / 86400000);

      if (diffMins < 1) return 'Just now';
      if (diffMins < 60) return `${diffMins}m ago`;
      if (diffHours < 24) return `${diffHours}h ago`;
      if (diffDays < 7) return `${diffDays}d ago`;
      return date.toLocaleDateString();
    } catch {
      return '';
    }
  };

  const truncateName = (name, maxLength = 30) => {
    if (name.length <= maxLength) return name;
    return name.substring(0, maxLength - 3) + '...';
  };

  return (
    <div className="sidebar">
      <div style={{ padding: 'var(--spacing-base)', borderBottom: '1px solid var(--border-color)', transition: 'border-color var(--transition-base) var(--ease-in-out)' }}>
        <h2 style={{ margin: 0, fontSize: 'var(--font-lg)', fontWeight: 'var(--font-semibold)', color: 'var(--text-primary)' }}>Interview Prep AI</h2>
      </div>

      <div style={{ padding: 'var(--spacing-md)' }}>
        {!showCreateForm ? (
          <button
            onClick={() => setShowCreateForm(true)}
            style={{
              width: '100%',
              padding: 'var(--spacing-sm)',
              marginBottom: 'var(--spacing-md)',
            }}
          >
            + New Session
          </button>
        ) : (
          <div
            style={{
              marginBottom: 'var(--spacing-md)',
              padding: 'var(--spacing-md)',
              backgroundColor: 'var(--bg-panel)',
              borderRadius: '6px',
              border: '1px solid var(--border-color)',
              transition: 'background-color var(--transition-base) var(--ease-in-out), border-color var(--transition-base) var(--ease-in-out)',
            }}
          >
            <input
              type="text"
              value={newSessionName}
              onChange={(e) => setNewSessionName(e.target.value)}
              placeholder="Session name (optional)"
              style={{
                width: '100%',
                padding: 'var(--spacing-sm)',
                marginBottom: 'var(--spacing-sm)',
                boxSizing: 'border-box',
                border: '1px solid var(--border-color)',
                borderRadius: '6px',
                fontSize: 'var(--font-sm)',
                backgroundColor: 'var(--bg-panel)',
                color: 'var(--text-primary)',
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleCreate();
                if (e.key === 'Escape') {
                  setShowCreateForm(false);
                  setNewSessionName('');
                }
              }}
              autoFocus
            />
            <select
              value={newSessionProvider}
              onChange={(e) => setNewSessionProvider(e.target.value)}
              style={{
                width: '100%',
                padding: 'var(--spacing-sm)',
                marginBottom: 'var(--spacing-sm)',
                boxSizing: 'border-box',
                border: '1px solid var(--border-color)',
                borderRadius: '6px',
                fontSize: 'var(--font-sm)',
                backgroundColor: 'var(--bg-panel)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="ollama_cloud">Ollama Cloud</option>
              <option value="ollama_local">Ollama Local</option>
              <option value="openai">OpenAI API</option>
              <option value="azure_openai">Azure OpenAI</option>
            </select>
            <div style={{ display: 'flex', gap: 'var(--spacing-sm)' }}>
              <button
                onClick={handleCreate}
                disabled={creating}
                style={{
                  flex: 1,
                  padding: 'var(--spacing-sm)',
                  fontSize: 'var(--font-xs)',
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
                  flex: 1,
                  padding: 'var(--spacing-sm)',
                  fontSize: 'var(--font-xs)',
                  backgroundColor: 'var(--text-muted)',
                  color: 'var(--text-inverse)',
                  border: 'none',
                  borderRadius: '6px',
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        <div style={{ overflowY: 'auto', flex: 1, maxHeight: 'calc(100vh - 180px)' }}>
          {sessions.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 'var(--spacing-xxl) var(--spacing-lg)', color: 'var(--text-muted)', fontSize: 'var(--font-sm)' }}>
              No sessions yet
            </div>
          ) : (
            sessions.map((session) => (
              <div
                key={session.id}
                className={`session-item ${session.id === currentSessionId ? 'active' : ''}`}
                onMouseEnter={() => setHoveredSessionId(session.id)}
                onMouseLeave={() => setHoveredSessionId(null)}
                onClick={() => {
                  if (session.id !== currentSessionId && renamingId !== session.id) {
                    onSwitchSession(session.id);
                  }
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (renamingId !== session.id) {
                    handleDoubleClick(session);
                  }
                }}
                style={{
                  padding: 'var(--spacing-sm) var(--spacing-md)',
                  marginBottom: 'var(--spacing-xs)',
                  borderRadius: '6px',
                  cursor: session.id === currentSessionId || renamingId === session.id ? 'default' : 'pointer',
                  position: 'relative',
                }}
              >
                {renamingId === session.id ? (
                  <div onClick={(e) => e.stopPropagation()}>
                    <input
                      type="text"
                      value={renameValue}
                      onChange={(e) => setRenameValue(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.stopPropagation();
                          handleConfirmRename(session.id);
                        }
                        if (e.key === 'Escape') {
                          e.stopPropagation();
                          handleCancelRename();
                        }
                      }}
                      style={{
                        width: '100%',
                        padding: '6px',
                        marginBottom: '4px',
                        boxSizing: 'border-box',
                        border: '1px solid #007bff',
                        borderRadius: '4px',
                        fontSize: '14px',
                      }}
                      autoFocus
                      onClick={(e) => e.stopPropagation()}
                    />
                    <div style={{ display: 'flex', gap: '4px' }}>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleConfirmRename(session.id);
                        }}
                        style={{
                          padding: '4px 8px',
                          fontSize: '11px',
                          backgroundColor: '#28a745',
                          color: 'white',
                          border: 'none',
                          borderRadius: '4px',
                          cursor: 'pointer',
                        }}
                      >
                        ✓
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCancelRename();
                        }}
                        style={{
                          padding: '4px 8px',
                          fontSize: '11px',
                          backgroundColor: '#6c757d',
                          color: 'white',
                          border: 'none',
                          borderRadius: '4px',
                          cursor: 'pointer',
                        }}
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div
                      style={{
                        fontSize: 'var(--font-sm)',
                        fontWeight: session.id === currentSessionId ? 'var(--font-semibold)' : 'var(--font-normal)',
                        color: session.id === currentSessionId ? 'var(--text-primary)' : 'var(--text-muted)',
                        marginBottom: 'var(--spacing-xs)',
                        transition: 'color var(--transition-base) var(--ease-in-out)',
                      }}
                    >
                      {truncateName(session.name)}
                    </div>
                    {session.id === currentSessionId && session.num_documents > 0 && (
                      <div style={{ fontSize: 'var(--font-xs)', color: 'var(--text-muted)', marginTop: '2px', transition: 'color var(--transition-base) var(--ease-in-out)' }}>
                        {session.num_documents} {session.num_documents === 1 ? 'doc' : 'docs'}
                      </div>
                    )}
                    {hoveredSessionId === session.id && (
                      <div
                        className="session-actions"
                        onClick={(e) => e.stopPropagation()}
                        style={{
                          position: 'absolute',
                          top: '8px',
                          right: '8px',
                          display: 'flex',
                          gap: '4px',
                        }}
                      >
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDoubleClick(session);
                          }}
                          style={{
                            padding: '4px 8px',
                            fontSize: '11px',
                            backgroundColor: '#ffc107',
                            color: 'black',
                            border: 'none',
                            borderRadius: '4px',
                            cursor: 'pointer',
                          }}
                          title="Rename"
                        >
                          ✏️
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDelete(session.id, session.name);
                          }}
                          style={{
                            padding: '4px 8px',
                            fontSize: '11px',
                            backgroundColor: '#dc3545',
                            color: 'white',
                            border: 'none',
                            borderRadius: '4px',
                            cursor: 'pointer',
                          }}
                          title="Delete"
                        >
                          🗑️
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

