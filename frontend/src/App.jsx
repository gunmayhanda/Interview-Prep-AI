import { useState, useEffect } from 'react';
import * as api from './api';
import SessionSidebar from './components/SessionSidebar';
import SettingsDropdown from './components/SettingsDropdown';
import ResearchPanel from './components/ResearchPanel';
import MockPanel from './components/MockPanel';
import LearnPanel from './components/LearnPanel';
import DocumentsPanel from './components/DocumentsPanel';

function App() {
  const [sessionId, setSessionId] = useState(null);
  const [sessionName, setSessionName] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [numDocuments, setNumDocuments] = useState(0);
  const [modelProvider, setModelProvider] = useState('ollama_cloud');
  const [activeTab, setActiveTab] = useState('research');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const loadSessions = async () => {
      try {
        const sessionsList = await api.listSessions();
        setSessions(sessionsList);
        if (sessionsList.length > 0) {
          // Load most recent session.
          const mostRecent = sessionsList[0];
          await switchToSession(mostRecent.id);
        }
      } catch (err) {
        setError(`Failed to load sessions: ${err.message}`);
      } finally {
        setLoading(false);
      }
    };

    loadSessions();
  }, []);

  const switchToSession = async (newSessionId) => {
    try {
      const sessionData = await api.getSession(newSessionId);
      setSessionId(sessionData.session_id);
      setSessionName(sessionData.name);
      setNumDocuments(sessionData.num_documents);
      setModelProvider(sessionData.model_provider || 'ollama_cloud');
      // Reload sessions list to refresh any updated metadata.
      const sessionsList = await api.listSessions();
      setSessions(sessionsList);
    } catch (err) {
      alert(`Failed to switch session: ${err.message}`);
    }
  };

  const handleCreateSession = async (result) => {
    setSessionId(result.session_id);
    setSessionName(result.name);
    setNumDocuments(result.num_documents);
    setModelProvider(result.model_provider || 'ollama_cloud');
    // Reload sessions list.
    const sessionsList = await api.listSessions();
    setSessions(sessionsList);
  };

  const handleSwitchSession = async (newSessionId) => {
    await switchToSession(newSessionId);
  };

  const handleRenameSession = async (renamedSessionId, newName) => {
    const sessionsList = await api.listSessions();
    setSessions(sessionsList);
    if (renamedSessionId === sessionId) {
      setSessionName(newName);
    }
  };

  const handleDeleteSession = async (deletedSessionId) => {
    const sessionsList = await api.listSessions();
    setSessions(sessionsList);
    if (deletedSessionId === sessionId) {
      // If we deleted the current session, switch to another or clear.
      if (sessionsList.length > 0) {
        await switchToSession(sessionsList[0].id);
      } else {
        setSessionId(null);
        setSessionName(null);
        setNumDocuments(0);
        setModelProvider('ollama_cloud');
      }
    }
  };

  const handleModelChange = (newProvider) => {
    setModelProvider(newProvider);
  };

  const handleDocumentsUpdated = async () => {
    if (sessionId) {
      try {
        const info = await api.getSessionInfo(sessionId);
        setNumDocuments(info.num_documents);
        // Reload sessions to update counts.
        const sessionsList = await api.listSessions();
        setSessions(sessionsList);
      } catch (err) {
        console.error('Failed to refresh session info:', err);
      }
    }
  };

  if (loading) {
    return <div className="loading">Loading sessions...</div>;
  }

  if (error) {
    return <div className="error">{error}</div>;
  }

  return (
    <div className="app-container">
      <SessionSidebar
        sessions={sessions}
        currentSessionId={sessionId}
        onSwitchSession={handleSwitchSession}
        onCreateSession={handleCreateSession}
        onRenameSession={handleRenameSession}
        onDeleteSession={handleDeleteSession}
      />

      <div className="main-content">
        {sessionId ? (
          <>
            <div className="top-bar">
              <div style={{ fontSize: 'var(--font-base)', fontWeight: 'var(--font-medium)', color: 'var(--text-primary)', transition: 'color var(--transition-base) var(--ease-in-out)' }}>
                {sessionName || 'Untitled Session'}
              </div>
              <SettingsDropdown sessionId={sessionId} onModelChange={handleModelChange} />
            </div>

            <div className="tabs">
              <button
                className={`tab ${activeTab === 'research' ? 'active' : ''}`}
                onClick={() => setActiveTab('research')}
              >
                Research
              </button>
              <button
                className={`tab ${activeTab === 'mock' ? 'active' : ''}`}
                onClick={() => setActiveTab('mock')}
              >
                Mock Interview
              </button>
              <button
                className={`tab ${activeTab === 'learn' ? 'active' : ''}`}
                onClick={() => setActiveTab('learn')}
              >
                Learn
              </button>
              <button
                className={`tab ${activeTab === 'documents' ? 'active' : ''}`}
                onClick={() => setActiveTab('documents')}
              >
                Documents
              </button>
            </div>

            <div className="panel-container">
              {activeTab === 'research' && <ResearchPanel key={sessionId} sessionId={sessionId} />}
              {activeTab === 'mock' && <MockPanel key={sessionId} sessionId={sessionId} />}
              {activeTab === 'learn' && <LearnPanel key={sessionId} sessionId={sessionId} />}
              {activeTab === 'documents' && (
                <DocumentsPanel key={sessionId} sessionId={sessionId} onDocumentsUpdated={handleDocumentsUpdated} />
              )}
            </div>
          </>
        ) : (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px' }}>
            <div style={{ textAlign: 'center', color: '#666' }}>
              <h2 style={{ marginBottom: '12px', color: '#333' }}>Welcome to Interview Prep AI</h2>
              <p style={{ marginBottom: '20px', fontSize: '14px' }}>
                Create a new session from the sidebar to get started.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default App;

