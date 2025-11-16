// Use proxy path (vite.config.js rewrites /api to backend)
const API_URL = '/api';

async function fetchJSON(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`API error: ${response.status} - ${error}`);
  }

  return response.json();
}

export async function initSession(offlineMode = false) {
  return fetchJSON(`${API_URL}/session/init`, {
    method: 'POST',
    body: JSON.stringify({ offline_mode: offlineMode }),
  });
}

export async function research(sessionId, question) {
  return fetchJSON(`${API_URL}/research`, {
    method: 'POST',
    body: JSON.stringify({ session_id: sessionId, question }),
  });
}

export async function getResearchHistory(sessionId) {
  return fetchJSON(`${API_URL}/research/history/${sessionId}`, {
    method: 'GET',
  });
}

export async function mockStart(sessionId, role, company, helpEnabled, interviewType, interviewSpec) {
  return fetchJSON(`${API_URL}/mock/start`, {
    method: 'POST',
    body: JSON.stringify({
      session_id: sessionId,
      role: role || null,
      company: company || null,
      help_enabled: helpEnabled,
      interview_type: interviewType || 'behavioral',
      interview_spec: interviewSpec || null,
    }),
  });
}

export async function mockNext(sessionId, answer, continueInterview = true) {
  return fetchJSON(`${API_URL}/mock/next`, {
    method: 'POST',
    body: JSON.stringify({
      session_id: sessionId,
      answer,
      continue_interview: continueInterview,
    }),
  });
}

export async function mockFinish(sessionId) {
  return fetchJSON(`${API_URL}/mock/finish`, {
    method: 'POST',
    body: JSON.stringify({ session_id: sessionId }),
  });
}

export async function evaluateAnswer(sessionId, questionIndex) {
  return fetchJSON(`${API_URL}/mock/evaluate-answer`, {
    method: 'POST',
    body: JSON.stringify({ session_id: sessionId, question_index: questionIndex }),
  });
}

export async function learn(sessionId, days = 7, spec = null) {
  return fetchJSON(`${API_URL}/learn`, {
    method: 'POST',
    body: JSON.stringify({ session_id: sessionId, days, spec }),
  });
}

export async function setModel(sessionId, provider, openaiKey = null, azureEndpoint = null, azureDeployment = null, azureApiVersion = null) {
  const body = { provider };
  if (openaiKey) body.openai_api_key = openaiKey;
  if (azureEndpoint) body.azure_endpoint = azureEndpoint;
  if (azureDeployment) body.azure_deployment = azureDeployment;
  if (azureApiVersion) body.azure_api_version = azureApiVersion;
  
  return fetchJSON(`${API_URL}/session/${sessionId}/set-model`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export async function getModelConfig(sessionId) {
  return fetchJSON(`${API_URL}/session/${sessionId}/model-config`, {
    method: 'GET',
  });
}

export async function getDocuments() {
  return fetchJSON(`${API_URL}/documents`, {
    method: 'GET',
  });
}

export async function uploadDocument(file) {
  const formData = new FormData();
  formData.append('file', file);
  
  const response = await fetch(`${API_URL}/documents/upload`, {
    method: 'POST',
    body: formData,
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`API error: ${response.status} - ${error}`);
  }

  return response.json();
}

export async function selectDocuments(sessionId, documentIds) {
  return fetchJSON(`${API_URL}/session/select-documents`, {
    method: 'POST',
    body: JSON.stringify({ session_id: sessionId, document_ids: documentIds }),
  });
}

export async function getMockState(sessionId) {
  return fetchJSON(`${API_URL}/mock/state/${sessionId}`, {
    method: 'GET',
  });
}

export async function getMockHistory(sessionId) {
  return fetchJSON(`${API_URL}/mock/history/${sessionId}`, {
    method: 'GET',
  });
}

export async function getMockHistoryItem(sessionId, interviewId) {
  return fetchJSON(`${API_URL}/mock/history/${sessionId}/${interviewId}`, {
    method: 'GET',
  });
}

export async function getSessionInfo(sessionId) {
  return fetchJSON(`${API_URL}/session/info/${sessionId}`, {
    method: 'GET',
  });
}

export async function listSessions() {
  return fetchJSON(`${API_URL}/sessions`, {
    method: 'GET',
  });
}

export async function createSession(name = null, modelProvider = 'ollama_cloud') {
  return fetchJSON(`${API_URL}/sessions/create`, {
    method: 'POST',
    body: JSON.stringify({ name, model_provider: modelProvider }),
  });
}

export async function getSession(sessionId) {
  return fetchJSON(`${API_URL}/sessions/${sessionId}`, {
    method: 'GET',
  });
}

export async function renameSession(sessionId, newName) {
  return fetchJSON(`${API_URL}/sessions/${sessionId}/rename`, {
    method: 'POST',
    body: JSON.stringify({ session_id: sessionId, name: newName }),
  });
}

export async function deleteSession(sessionId) {
  return fetchJSON(`${API_URL}/sessions/${sessionId}`, {
    method: 'DELETE',
  });
}

