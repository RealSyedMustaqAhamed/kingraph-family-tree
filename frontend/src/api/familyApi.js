import { browserEngine } from '../dsa/browserEngine';

const API_BASE = import.meta.env.VITE_API_BASE || '/api';
const STATIC_ONLY = import.meta.env.VITE_STATIC_ONLY === 'true';
const PASSCODE_KEY = 'kingraph_session_passcode';

let usingLocalMode = STATIC_ONLY;
const modeListeners = new Set();

function setLocalMode(val) {
  if (usingLocalMode === val) return;
  usingLocalMode = val;
  for (const cb of modeListeners) cb(val);
}

export function isLocalPrivateMode() {
  return usingLocalMode;
}

export function subscribeStorageMode(cb) {
  modeListeners.add(cb);
  return () => modeListeners.delete(cb);
}

export function setSessionPasscode(code) {
  if (code) sessionStorage.setItem(PASSCODE_KEY, code);
  else sessionStorage.removeItem(PASSCODE_KEY);
}

export function getSessionPasscode() {
  return sessionStorage.getItem(PASSCODE_KEY) || '';
}

export function forceLocalPrivateMode() {
  setLocalMode(true);
}

async function request(path, options = {}, localFallback) {
  if (usingLocalMode) {
    return localFallback();
  }

  const passcode = getSessionPasscode();
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      headers: {
        'Content-Type': 'application/json',
        ...(passcode ? { 'X-KinGraph-Passcode': passcode } : {}),
        ...(options.headers || {}),
      },
      ...options,
    });

    if (!res.ok) {
      let body = null;
      try {
        body = await res.json();
      } catch {
        // Static hosts return HTML 404/405 for /api/* -> automatically switch to browser-private engine
        if (res.status === 404 || res.status === 405) {
          setLocalMode(true);
          return localFallback();
        }
      }

      if (res.status === 401 && body?.authRequired) {
        const err = new Error(body.error || 'Private passcode required.');
        err.authRequired = true;
        throw err;
      }

      const errMsg = body?.error || `Request failed (${res.status})`;
      throw new Error(errMsg);
    }

    if (res.status === 204) return null;
    return res.json();
  } catch (err) {
    // Network unreachable (no backend running or static host) -> switch cleanly to browser-local engine
    if (err instanceof TypeError) {
      setLocalMode(true);
      return localFallback();
    }
    throw err;
  }
}

export const familyApi = {
  verifyPasscode: async (code) => {
    const res = await fetch(`${API_BASE}/auth/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: code }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body?.error || 'Invalid passcode.');
    }
    setSessionPasscode(code);
    return res.json();
  },

  getGraph: () => request('/graph', {}, () => browserEngine.getGraph()),

  addPerson: (payload) =>
    request(
      '/persons',
      { method: 'POST', body: JSON.stringify(payload) },
      () => browserEngine.addPerson(payload)
    ),

  updatePerson: (id, payload) =>
    request(
      `/persons/${encodeURIComponent(id)}`,
      { method: 'PUT', body: JSON.stringify(payload) },
      () => browserEngine.updatePerson(id, payload)
    ),

  deletePerson: (id) =>
    request(
      `/persons/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      () => browserEngine.deletePerson(id)
    ),

  linkExisting: (payload) =>
    request(
      '/relations',
      { method: 'POST', body: JSON.stringify(payload) },
      () => browserEngine.linkExisting(payload)
    ),

  completeCoParents: () =>
    request(
      '/relations/complete-coparents',
      { method: 'POST' },
      () => browserEngine.completeCoParents()
    ),

  deleteRelation: (edgeId) =>
    request(
      `/relations/${encodeURIComponent(edgeId)}`,
      { method: 'DELETE' },
      () => browserEngine.deleteRelation(edgeId)
    ),

  analyzeKinship: (fromId, toId) =>
    request(
      `/kinship?fromId=${encodeURIComponent(fromId)}&toId=${encodeURIComponent(toId)}`,
      {},
      () => browserEngine.analyzeKinship(fromId, toId)
    ),

  discoverRelatives: (personId) =>
    request(
      `/persons/${encodeURIComponent(personId)}/relatives`,
      {},
      () => browserEngine.discoverRelatives(personId)
    ),

  resetDemo: () =>
    request('/demo/reset', { method: 'POST' }, () => browserEngine.resetDemo()),

  clearTree: () =>
    request('/tree/clear', { method: 'POST' }, () => browserEngine.clearTree()),

  listProjects: () => request('/projects', {}, () => browserEngine.listProjects()),

  saveProject: (payload) =>
    request(
      '/projects',
      { method: 'POST', body: JSON.stringify(payload) },
      () => browserEngine.saveProject(payload)
    ),

  loadProject: (id) =>
    request(
      `/projects/${encodeURIComponent(id)}/load`,
      { method: 'POST' },
      () => browserEngine.loadProject(id)
    ),

  deleteProject: (id) =>
    request(
      `/projects/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      () => browserEngine.deleteProject(id)
    ),

  exportTree: (name) =>
    request(
      `/projects/export${name ? `?name=${encodeURIComponent(name)}` : ''}`,
      {},
      () => browserEngine.exportTree(name)
    ),

  importTree: (payload) =>
    request(
      '/projects/import',
      { method: 'POST', body: JSON.stringify(payload) },
      () => browserEngine.importTree(payload)
    ),
};
