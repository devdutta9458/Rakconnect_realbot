const BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000';

async function request(path, options = {}) {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...options.headers },
    ...options,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || err.error || `Request failed: ${res.status}`);
  }
  return res.json();
}

// ─── PDF Upload ─────────────────────────────────────────────
export async function uploadPdf(file, title, category) {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('title', title || file.name);
  formData.append('category', category || 'General');

  const res = await fetch(`${BASE}/api/upload`, {
    method: 'POST',
    body: formData,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Upload failed');
  }
  return res.json();
}

// ─── Chat Query (RAG) ──────────────────────────────────────
export async function sendQuery(query, category = 'All', sessionId = null, history = []) {
  return request('/api/query', {
    method: 'POST',
    body: JSON.stringify({
      query,
      category: category === 'All' ? null : category,
      session_id: sessionId,
      history: history.slice(-10).map(m => ({
        role: m.role === 'bot' ? 'assistant' : m.role,
        content: m.content,
      })),
    }),
  });
}

// ─── Sessions ───────────────────────────────────────────────
export async function createSession(agentName, customerRef) {
  return request('/api/sessions', {
    method: 'POST',
    body: JSON.stringify({ agent_name: agentName, customer_ref: customerRef }),
  });
}

export async function endSession(sessionId) {
  return request(`/api/sessions/${sessionId}/close`, { method: 'POST' });
}

// ─── Documents ──────────────────────────────────────────────
export async function getDocuments() {
  return request('/api/documents');
}

export async function deleteDocument(docId) {
  return request(`/api/documents/${docId}`, { method: 'DELETE' });
}

// ─── Health ─────────────────────────────────────────────────
export async function checkHealth() {
  return request('/api/health');
}

// ─── Export Chat ────────────────────────────────────────────
export function exportTranscript(messages, metadata = {}) {
  const header = [
    'RakConnect Session Transcript',
    `Agent: ${metadata.agent || 'N/A'}`,
    `Customer: ${metadata.customer || 'N/A'}`,
    `Date: ${new Date().toLocaleDateString('en-AE')}`,
    `Duration: ${metadata.duration || 'N/A'}`,
    `Document: ${metadata.document || 'None'}`,
    '─'.repeat(50),
    '',
  ].join('\n');

  const lines = messages
    .filter(m => m.role !== 'system')
    .map(m => {
      const who = m.role === 'user' ? (metadata.agent || 'Agent') : 'RakConnect AI';
      const time = new Date(m.time).toLocaleTimeString('en-AE', { hour: '2-digit', minute: '2-digit' });
      return `[${who}] (${time})\n${m.content}\n`;
    });

  const blob = new Blob([header + lines.join('\n')], { type: 'text/plain' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `rakconnect-session-${Date.now()}.txt`;
  a.click();
  URL.revokeObjectURL(a.href);
}
