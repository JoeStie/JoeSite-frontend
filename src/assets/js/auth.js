const SESSION_EVENT = 'joesite:authchange';

let currentUser = null;
let loaded = false;
let pendingSession = null;

function dispatch(user) {
  window.dispatchEvent(new CustomEvent(SESSION_EVENT, { detail: { user } }));
}

function setUser(user) {
  const next = user || null;
  const changed = !loaded || currentUser?.id !== next?.id || currentUser?.name !== next?.name || currentUser?.image !== next?.image;
  currentUser = next;
  loaded = true;
  if (changed) dispatch(currentUser);
  return currentUser;
}

async function fetchJson(url, options = {}) {
  const response = await fetch(url, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...options,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const message = data?.error || data?.message || `请求失败（HTTP ${response.status}）`;
    throw Object.assign(new Error(message), { status: response.status });
  }
  return data;
}

export async function getSession({ force = false } = {}) {
  if (!force && loaded) return currentUser;
  if (!force && pendingSession) return pendingSession;
  pendingSession = (async () => {
    try {
      const data = await fetchJson('/api/auth/get-session');
      return setUser(data?.user ?? null);
    } catch (error) {
      if (error.status === 401) return setUser(null);
      throw error;
    } finally {
      pendingSession = null;
    }
  })();
  return pendingSession;
}

export function getCachedUser() {
  return currentUser;
}

export function isSessionLoaded() {
  return loaded;
}

export function clearSession() {
  return setUser(null);
}

export async function signInWithGitHub(callbackURL = location.href) {
  const target = new URL(callbackURL, location.origin).href;
  const data = await fetchJson('/api/auth/sign-in/social', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider: 'github', callbackURL: target }),
  });
  if (!data?.url) throw new Error('GitHub 登录未能启动，请重试');
  location.assign(data.url);
}

export async function signOut() {
  await fetchJson('/api/auth/sign-out', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  return setUser(null);
}

export function onAuthChange(listener) {
  const handler = (event) => listener(event.detail.user);
  window.addEventListener(SESSION_EVENT, handler);
  if (loaded) listener(currentUser);
  return () => window.removeEventListener(SESSION_EVENT, handler);
}

if (typeof window !== 'undefined') {
  window.JoeAuth = {
    getSession,
    getCachedUser,
    isSessionLoaded,
    clearSession,
    signInWithGitHub,
    signOut,
    onAuthChange,
  };
}
