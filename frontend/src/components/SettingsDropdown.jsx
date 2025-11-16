import { useState, useEffect, useRef } from 'react';
import * as api from '../api';

export default function SettingsDropdown({ sessionId, onModelChange }) {
  const [showDropdown, setShowDropdown] = useState(false);
  const [modelProvider, setModelProvider] = useState('ollama_cloud');
  const [hasOpenAIKey, setHasOpenAIKey] = useState(false);
  const [showOpenAIInput, setShowOpenAIInput] = useState(false);
  const [openaiKeyInput, setOpenaiKeyInput] = useState('');
  const [showAzureInput, setShowAzureInput] = useState(false);
  const [azureEndpointInput, setAzureEndpointInput] = useState('');
  const [azureDeploymentInput, setAzureDeploymentInput] = useState('');
  const [azureApiVersionInput, setAzureApiVersionInput] = useState('2024-12-01-preview');
  const [azureKeyInput, setAzureKeyInput] = useState('');
  const [hasAzureConfig, setHasAzureConfig] = useState(false);
  const [azureConfig, setAzureConfig] = useState({ endpoint: null, deployment: null, apiVersion: null });
  const [settingModel, setSettingModel] = useState(false);
  const [loadingConfig, setLoadingConfig] = useState(false);
  const [theme, setTheme] = useState(() => localStorage.getItem('theme') || 'light');
  const dropdownRef = useRef(null);

  useEffect(() => {
    if (sessionId && showDropdown) {
      loadModelConfig();
    }
  }, [sessionId, showDropdown]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setShowDropdown(false);
        setShowOpenAIInput(false);
        setShowAzureInput(false);
      }
    };

    if (showDropdown) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [showDropdown]);

  const loadModelConfig = async () => {
    setLoadingConfig(true);
    try {
      const config = await api.getModelConfig(sessionId);
      setModelProvider(config.provider);
      setHasOpenAIKey(config.has_openai_key);
      if (config.azure_endpoint && config.azure_deployment) {
        setHasAzureConfig(true);
        setAzureConfig({
          endpoint: config.azure_endpoint,
          deployment: config.azure_deployment,
          apiVersion: config.azure_api_version || '2024-12-01-preview',
        });
      } else {
        setHasAzureConfig(false);
        setAzureConfig({ endpoint: null, deployment: null, apiVersion: null });
      }
    } catch (error) {
      console.error('Failed to load model config:', error);
    } finally {
      setLoadingConfig(false);
    }
  };

  const handleModelChange = async (newProvider) => {
    if (newProvider === 'openai' && !hasOpenAIKey && !showOpenAIInput) {
      setShowOpenAIInput(true);
      return;
    }

    if (newProvider === 'azure_openai' && !hasAzureConfig && !showAzureInput) {
      setShowAzureInput(true);
      return;
    }

    setSettingModel(true);
    try {
      let openaiKey = null;
      let azureEndpoint = null;
      let azureDeployment = null;
      let azureApiVersion = null;

      if (newProvider === 'openai') {
        openaiKey = openaiKeyInput?.trim() || null;
      } else if (newProvider === 'azure_openai') {
        azureEndpoint = azureEndpointInput?.trim() || null;
        azureDeployment = azureDeploymentInput?.trim() || null;
        azureApiVersion = azureApiVersionInput?.trim() || '2024-12-01-preview';
        openaiKey = azureKeyInput?.trim() || null;
      }

      await api.setModel(sessionId, newProvider, openaiKey, azureEndpoint, azureDeployment, azureApiVersion);
      setModelProvider(newProvider);
      
      if (newProvider === 'openai') {
        setHasOpenAIKey(true);
        setShowOpenAIInput(false);
        setOpenaiKeyInput('');
        setHasAzureConfig(false);
        setShowAzureInput(false);
      } else if (newProvider === 'azure_openai') {
        setHasAzureConfig(true);
        setAzureConfig({
          endpoint: azureEndpoint,
          deployment: azureDeployment,
          apiVersion: azureApiVersion,
        });
        setShowAzureInput(false);
        setAzureEndpointInput('');
        setAzureDeploymentInput('');
        setAzureApiVersionInput('2024-12-01-preview');
        setAzureKeyInput('');
        setHasOpenAIKey(false);
        setShowOpenAIInput(false);
      } else {
        setHasOpenAIKey(false);
        setShowOpenAIInput(false);
        setOpenaiKeyInput('');
        setHasAzureConfig(false);
        setShowAzureInput(false);
      }
      
      if (onModelChange) {
        onModelChange(newProvider);
      }
    } catch (error) {
      alert(`Failed to set model: ${error.message}`);
    } finally {
      setSettingModel(false);
    }
  };

  const handleSaveOpenAIKey = () => {
    const trimmedKey = openaiKeyInput.trim();
    if (!trimmedKey) {
      alert('Please enter an API key');
      return;
    }
    setOpenaiKeyInput(trimmedKey);
    handleModelChange('openai');
  };

  const handleSaveAzureConfig = () => {
    const endpoint = azureEndpointInput.trim();
    const deployment = azureDeploymentInput.trim();
    const apiVersion = azureApiVersionInput.trim() || '2024-12-01-preview';
    const key = azureKeyInput.trim();
    
    if (!endpoint || !deployment || !key) {
      alert('Please enter endpoint, deployment name, and API key');
      return;
    }
    
    if (!endpoint.startsWith('https://')) {
      alert('Azure endpoint must start with https://');
      return;
    }
    
    setAzureEndpointInput(endpoint);
    setAzureDeploymentInput(deployment);
    setAzureApiVersionInput(apiVersion);
    setAzureKeyInput(key);
    handleModelChange('azure_openai');
  };

  const handleClearModel = async () => {
    setSettingModel(true);
    try {
      await api.setModel(sessionId, 'ollama_cloud', null);
      setModelProvider('ollama_cloud');
      setHasOpenAIKey(false);
      setShowOpenAIInput(false);
      setOpenaiKeyInput('');
      setHasAzureConfig(false);
      setShowAzureInput(false);
      setAzureEndpointInput('');
      setAzureDeploymentInput('');
      setAzureApiVersionInput('2024-12-01-preview');
      setAzureKeyInput('');
      if (onModelChange) {
        onModelChange('ollama_cloud');
      }
    } catch (error) {
      alert(`Failed to clear config: ${error.message}`);
    } finally {
      setSettingModel(false);
    }
  };

  const getProviderDisplayName = (provider) => {
    switch (provider) {
      case 'openai':
        return 'OpenAI API';
      case 'ollama_cloud':
        return 'Ollama Cloud';
      case 'ollama_local':
        return 'Ollama Local';
      case 'azure_openai':
        return 'Azure OpenAI';
      default:
        return provider;
    }
  };

  const toggleTheme = () => {
    const newTheme = theme === 'light' ? 'dark' : 'light';
    setTheme(newTheme);
    localStorage.setItem('theme', newTheme);
    document.documentElement.classList.remove('light-theme', 'dark-theme');
    document.documentElement.classList.add(`${newTheme}-theme`);
  };

  if (!sessionId) {
    return null;
  }

  return (
    <div style={{ position: 'relative' }} ref={dropdownRef}>
      <button
        onClick={() => setShowDropdown(!showDropdown)}
        style={{
          padding: '8px 12px',
          backgroundColor: 'transparent',
          border: '1px solid var(--border-color)',
          borderRadius: '6px',
          cursor: 'pointer',
          fontSize: '14px',
          color: 'var(--text-primary)',
          transition: 'background-color 150ms ease-out, border-color 150ms ease-out',
        }}
        onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--hover-bg)')}
        onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
        title="Settings"
      >
        ⚙️
      </button>

      {showDropdown && (
        <div
          className="settings-dropdown"
          style={{
            position: 'absolute',
            top: '100%',
            right: 0,
            marginTop: '8px',
            backgroundColor: 'var(--bg-panel)',
            border: '1px solid var(--border-color)',
            borderRadius: '8px',
            boxShadow: 'var(--shadow-lg)',
            padding: '16px',
            minWidth: '320px',
            zIndex: 100,
          }}
        >
          <h3 style={{ margin: '0 0 16px 0', fontSize: '16px', fontWeight: 600 }}>Settings</h3>

          <div style={{ marginBottom: '16px', paddingBottom: '16px', borderBottom: '1px solid var(--border-color)' }}>
            <label style={{ display: 'block', marginBottom: '8px', fontSize: '14px', fontWeight: 500 }}>
              Theme
            </label>
            <button
              onClick={toggleTheme}
              className="theme-toggle"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '8px 16px',
                border: 'none',
                background: 'transparent',
                cursor: 'pointer',
                fontSize: '14px',
                color: 'var(--text-primary)',
                borderRadius: '6px',
                transition: 'background-color 150ms ease-out',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--hover-bg)')}
              onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
            >
              <span>{theme === 'light' ? '🌙' : '☀️'}</span>
              <span>{theme === 'light' ? 'Dark Mode' : 'Light Mode'}</span>
            </button>
          </div>

          <div style={{ marginBottom: '16px' }}>
            <label style={{ display: 'block', marginBottom: '8px', fontSize: '14px', fontWeight: 500 }}>
              Model Provider
            </label>
            <select
              value={modelProvider}
              onChange={(e) => handleModelChange(e.target.value)}
              disabled={settingModel || loadingConfig}
              style={{
                width: '100%',
                padding: '8px',
                fontSize: '14px',
                border: '1px solid var(--border-color)',
                borderRadius: '6px',
                backgroundColor: 'var(--bg-panel)',
                color: 'var(--text-primary)',
                cursor: 'pointer',
              }}
            >
              <option value="ollama_cloud">Ollama Cloud</option>
              <option value="ollama_local">Ollama Local</option>
              <option value="openai">OpenAI API</option>
              <option value="azure_openai">Azure OpenAI</option>
            </select>
          </div>

          {modelProvider === 'openai' && hasOpenAIKey && (
            <div style={{ marginBottom: '16px', padding: '12px', backgroundColor: 'var(--bg-secondary)', borderRadius: '6px' }}>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '4px' }}>Current:</div>
              <div style={{ fontSize: '14px', fontWeight: 500, color: 'var(--text-primary)' }}>OpenAI API</div>
            </div>
          )}

          {modelProvider === 'azure_openai' && hasAzureConfig && (
            <div style={{ marginBottom: '16px', padding: '12px', backgroundColor: 'var(--bg-secondary)', borderRadius: '6px' }}>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '4px' }}>Current:</div>
              <div style={{ fontSize: '14px', fontWeight: 500, color: 'var(--text-primary)' }}>
                {azureConfig.deployment} @ {azureConfig.endpoint?.replace('https://', '').split('.')[0] || 'Azure'}
              </div>
            </div>
          )}

          {showOpenAIInput && (
            <div style={{ marginBottom: '16px', padding: '12px', backgroundColor: 'var(--bg-secondary)', borderRadius: '6px' }}>
              <label style={{ display: 'block', marginBottom: '8px', fontSize: '12px', fontWeight: 'bold', color: 'var(--text-primary)' }}>
                Enter OpenAI API Key:
              </label>
              <input
                type="password"
                value={openaiKeyInput}
                onChange={(e) => setOpenaiKeyInput(e.target.value)}
                placeholder="sk-... or sk-proj-..."
                style={{
                  width: '100%',
                  padding: '8px',
                  marginBottom: '8px',
                  boxSizing: 'border-box',
                  border: '1px solid var(--border-color)',
                  borderRadius: '6px',
                  fontSize: '14px',
                  backgroundColor: 'var(--bg-panel)',
                  color: 'var(--text-primary)',
                }}
              />
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  onClick={handleSaveOpenAIKey}
                  disabled={settingModel}
                  style={{
                    flex: 1,
                    padding: '8px',
                    fontSize: '12px',
                  }}
                >
                  Save
                </button>
                <button
                  onClick={() => {
                    setShowOpenAIInput(false);
                    setOpenaiKeyInput('');
                  }}
                  style={{
                    flex: 1,
                    padding: '8px',
                    fontSize: '12px',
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

          {showAzureInput && (
            <div style={{ marginBottom: '16px', padding: '12px', backgroundColor: 'var(--bg-secondary)', borderRadius: '6px' }}>
              <label style={{ display: 'block', marginBottom: '8px', fontSize: '12px', fontWeight: 'bold', color: 'var(--text-primary)' }}>
                Azure OpenAI Configuration:
              </label>
              <input
                type="text"
                value={azureEndpointInput}
                onChange={(e) => setAzureEndpointInput(e.target.value)}
                placeholder="https://xxx.openai.azure.com/"
                style={{
                  width: '100%',
                  padding: '8px',
                  marginBottom: '8px',
                  boxSizing: 'border-box',
                  border: '1px solid var(--border-color)',
                  borderRadius: '6px',
                  fontSize: '14px',
                  backgroundColor: 'var(--bg-panel)',
                  color: 'var(--text-primary)',
                }}
              />
              <input
                type="text"
                value={azureDeploymentInput}
                onChange={(e) => setAzureDeploymentInput(e.target.value)}
                placeholder="Deployment name (e.g., gpt-4.1-mini)"
                style={{
                  width: '100%',
                  padding: '8px',
                  marginBottom: '8px',
                  boxSizing: 'border-box',
                  border: '1px solid var(--border-color)',
                  borderRadius: '6px',
                  fontSize: '14px',
                  backgroundColor: 'var(--bg-panel)',
                  color: 'var(--text-primary)',
                }}
              />
              <input
                type="text"
                value={azureApiVersionInput}
                onChange={(e) => setAzureApiVersionInput(e.target.value)}
                placeholder="API version (default: 2024-12-01-preview)"
                style={{
                  width: '100%',
                  padding: '8px',
                  marginBottom: '8px',
                  boxSizing: 'border-box',
                  border: '1px solid var(--border-color)',
                  borderRadius: '6px',
                  fontSize: '14px',
                  backgroundColor: 'var(--bg-panel)',
                  color: 'var(--text-primary)',
                }}
              />
              <input
                type="password"
                value={azureKeyInput}
                onChange={(e) => setAzureKeyInput(e.target.value)}
                placeholder="Subscription key"
                style={{
                  width: '100%',
                  padding: '8px',
                  marginBottom: '8px',
                  boxSizing: 'border-box',
                  border: '1px solid var(--border-color)',
                  borderRadius: '6px',
                  fontSize: '14px',
                  backgroundColor: 'var(--bg-panel)',
                  color: 'var(--text-primary)',
                }}
              />
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  onClick={handleSaveAzureConfig}
                  disabled={settingModel}
                  style={{
                    flex: 1,
                    padding: '8px',
                    fontSize: '12px',
                  }}
                >
                  Save
                </button>
                <button
                  onClick={() => {
                    setShowAzureInput(false);
                    setAzureEndpointInput('');
                    setAzureDeploymentInput('');
                    setAzureApiVersionInput('2024-12-01-preview');
                    setAzureKeyInput('');
                  }}
                  style={{
                    flex: 1,
                    padding: '8px',
                    fontSize: '12px',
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

          {(hasOpenAIKey || hasAzureConfig) && (
            <button
              onClick={handleClearModel}
              disabled={settingModel}
              style={{
                width: '100%',
                padding: '8px',
                fontSize: '12px',
                backgroundColor: 'var(--error)',
                color: 'var(--text-inverse)',
                border: 'none',
                borderRadius: '6px',
                cursor: 'pointer',
              }}
            >
              Clear Config
            </button>
          )}

          {settingModel && (
            <div style={{ marginTop: '12px', textAlign: 'center', fontSize: '12px', color: 'var(--text-muted)' }}>
              Switching...
            </div>
          )}
        </div>
      )}
    </div>
  );
}

