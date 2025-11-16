import { useState, useEffect } from 'react';
import * as api from '../api';

export default function SessionHeader({
  sessionId,
  sessionName,
  numDocuments,
  numSessions,
  onModelChange,
  onManageSessions,
}) {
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

  useEffect(() => {
    if (sessionId) {
      loadModelConfig();
    }
  }, [sessionId]);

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
      default:
        return provider;
    }
  };

  if (!sessionId) {
    return <div className="session-header">No session selected</div>;
  }

  return (
    <div className="session-header">
      <div className="session-info">
        <div>Session: {sessionName || sessionId.substring(0, 8)}...</div>
        <div>Docs loaded: {numDocuments}</div>
        <div>{numSessions} sessions</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', display: 'inline-block' }}>
            <select
              value={modelProvider}
              onChange={(e) => handleModelChange(e.target.value)}
              disabled={settingModel || loadingConfig}
              style={{
                padding: '6px 24px 6px 12px',
                fontSize: '14px',
                border: '1px solid #ddd',
                borderRadius: '4px',
                backgroundColor: 'white',
                cursor: 'pointer',
              }}
            >
              <option value="ollama_cloud">Ollama Cloud</option>
              <option value="ollama_local">Ollama Local</option>
              <option value="openai">OpenAI API</option>
              <option value="azure_openai">Azure OpenAI</option>
            </select>
            {showOpenAIInput && (
              <div
                style={{
                  position: 'absolute',
                  top: '100%',
                  left: 0,
                  marginTop: '8px',
                  padding: '12px',
                  backgroundColor: 'white',
                  border: '1px solid #ddd',
                  borderRadius: '4px',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
                  zIndex: 100,
                  minWidth: '300px',
                }}
              >
                <label style={{ display: 'block', marginBottom: '8px', fontSize: '12px', fontWeight: 'bold' }}>
                  Enter OpenAI API Key:
                </label>
                <input
                  type="password"
                  value={openaiKeyInput}
                  onChange={(e) => setOpenaiKeyInput(e.target.value)}
                  placeholder="sk-... or sk-proj-..."
                  style={{
                    width: '100%',
                    padding: '6px',
                    marginBottom: '8px',
                    boxSizing: 'border-box',
                    border: '1px solid #ddd',
                    borderRadius: '4px',
                  }}
                />
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    onClick={handleSaveOpenAIKey}
                    disabled={settingModel}
                    style={{
                      padding: '6px 12px',
                      fontSize: '12px',
                      backgroundColor: '#007bff',
                      color: 'white',
                      border: 'none',
                      borderRadius: '4px',
                      cursor: 'pointer',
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
                      padding: '6px 12px',
                      fontSize: '12px',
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
            {showAzureInput && (
              <div
                style={{
                  position: 'absolute',
                  top: '100%',
                  left: 0,
                  marginTop: '8px',
                  padding: '12px',
                  backgroundColor: 'white',
                  border: '1px solid #ddd',
                  borderRadius: '4px',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
                  zIndex: 100,
                  minWidth: '400px',
                }}
              >
                <label style={{ display: 'block', marginBottom: '8px', fontSize: '12px', fontWeight: 'bold' }}>
                  Azure OpenAI Configuration:
                </label>
                <input
                  type="text"
                  value={azureEndpointInput}
                  onChange={(e) => setAzureEndpointInput(e.target.value)}
                  placeholder="https://xxx.openai.azure.com/"
                  style={{
                    width: '100%',
                    padding: '6px',
                    marginBottom: '8px',
                    boxSizing: 'border-box',
                    border: '1px solid #ddd',
                    borderRadius: '4px',
                  }}
                />
                <input
                  type="text"
                  value={azureDeploymentInput}
                  onChange={(e) => setAzureDeploymentInput(e.target.value)}
                  placeholder="Deployment name (e.g., gpt-4.1-mini)"
                  style={{
                    width: '100%',
                    padding: '6px',
                    marginBottom: '8px',
                    boxSizing: 'border-box',
                    border: '1px solid #ddd',
                    borderRadius: '4px',
                  }}
                />
                <input
                  type="text"
                  value={azureApiVersionInput}
                  onChange={(e) => setAzureApiVersionInput(e.target.value)}
                  placeholder="API version (default: 2024-12-01-preview)"
                  style={{
                    width: '100%',
                    padding: '6px',
                    marginBottom: '8px',
                    boxSizing: 'border-box',
                    border: '1px solid #ddd',
                    borderRadius: '4px',
                  }}
                />
                <input
                  type="password"
                  value={azureKeyInput}
                  onChange={(e) => setAzureKeyInput(e.target.value)}
                  placeholder="Subscription key"
                  style={{
                    width: '100%',
                    padding: '6px',
                    marginBottom: '8px',
                    boxSizing: 'border-box',
                    border: '1px solid #ddd',
                    borderRadius: '4px',
                  }}
                />
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    onClick={handleSaveAzureConfig}
                    disabled={settingModel}
                    style={{
                      padding: '6px 12px',
                      fontSize: '12px',
                      backgroundColor: '#007bff',
                      color: 'white',
                      border: 'none',
                      borderRadius: '4px',
                      cursor: 'pointer',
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
                      padding: '6px 12px',
                      fontSize: '12px',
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
          </div>
          {modelProvider === 'openai' && hasOpenAIKey && (
            <button
              onClick={handleClearModel}
              disabled={settingModel}
              style={{
                padding: '4px 8px',
                fontSize: '12px',
                backgroundColor: '#dc3545',
                color: 'white',
                border: 'none',
                borderRadius: '4px',
                cursor: 'pointer',
              }}
            >
              Clear Key
            </button>
          )}
          {modelProvider === 'azure_openai' && hasAzureConfig && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '12px', color: '#666' }}>
                {azureConfig.deployment} @ {azureConfig.endpoint?.replace('https://', '').split('.')[0] || 'Azure'}
              </span>
              <button
                onClick={handleClearModel}
                disabled={settingModel}
                style={{
                  padding: '4px 8px',
                  fontSize: '12px',
                  backgroundColor: '#dc3545',
                  color: 'white',
                  border: 'none',
                  borderRadius: '4px',
                  cursor: 'pointer',
                }}
              >
                Clear Config
              </button>
            </div>
          )}
          {settingModel && <span style={{ fontSize: '12px', color: '#666' }}>Switching...</span>}
        </div>
      </div>
      <button onClick={onManageSessions} style={{ padding: '8px 16px' }}>
        Manage Sessions
      </button>
    </div>
  );
}

