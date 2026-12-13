import { bindLanguage, t } from './i18n.js?v=ui3';
import { mountHeader } from './header.js?v=logo4';
import { API_ORIGIN } from '../config.js';
import { mountAccount } from './account.js?v=ui3';
import { mountServers } from './servers.js?v=ui3';
import { mountAdmin } from './admin.js?v=ui3';
import { mountProfile } from './profile.js?v=ui3';

const titles = { signup: '회원가입', login: '로그인', servers: '크오소 서버 탐색기', admin: '회원 관리', profile: '내 프로필' };
let session = null, view = null, expiryTimer;
const storageKey = 'csf.session.' + new URL('../', import.meta.url).pathname + ':' + API_ORIGIN;

function validIdentity(data) {
  return /^[a-f0-9]{64}$/.test(data?.token) && ['member','admin'].includes(data.role);
}

function restore() {
  clearTimeout(expiryTimer);
  session = null;
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey));
    const remaining = saved?.expiresAt - Date.now();
    if (validIdentity(saved) && Number.isSafeInteger(saved.expiresAt) && remaining > 0 && remaining <= 3600000) {
      session = saved;
      expiryTimer = setTimeout(forget, remaining);
    } else {
      sessionStorage.removeItem(storageKey);
    }
  } catch { /* Storage can be unavailable in restricted browsers. */ }
  show();
}

function navigate(name) {
  history.replaceState(null, '', '#/' + name);
  show();
}

function forget() {
  session = null;
  try { sessionStorage.removeItem(storageKey); } catch { /* Storage unavailable. */ }
  clearTimeout(expiryTimer);
  navigate('login');
}

function login(data) {
  if (!validIdentity(data) ||
      !Number.isInteger(data.expiresIn) || data.expiresIn < 1 || data.expiresIn > 3600) {
    throw new Error(t('로그인 응답을 확인할 수 없습니다.'));
  }
  session = { token: data.token, role: data.role, username: data.username, expiresAt: Date.now() + data.expiresIn * 1000 };
  try { sessionStorage.setItem(storageKey, JSON.stringify(session)); } catch { /* Keep the in-memory session. */ }
  clearTimeout(expiryTimer);
  expiryTimer = setTimeout(forget, data.expiresIn * 1000);
  navigate(data.role === 'admin' ? 'admin' : 'servers');
}

async function request(path, { payload, signal } = {}) {
  if (!API_ORIGIN) throw new Error(t('docs/config.js에 새 Worker 주소를 설정해 주세요.'));
  const url = new URL(path, API_ORIGIN);
  if (url.protocol !== 'https:' || url.origin !== API_ORIGIN || !url.pathname.startsWith('/api/')) {
    throw new Error(t('API 주소 설정을 확인해 주세요.'));
  }
  const current = session;
  const headers = {};
  if (current) headers.Authorization = 'Bearer ' + current.token;
  if (payload !== undefined) headers['Content-Type'] = 'application/json';
  const timeout = AbortSignal.timeout(15000);
  const res = await fetch(url, { method: payload === undefined ? 'GET' : 'POST', headers,
    body: payload === undefined ? undefined : JSON.stringify(payload), credentials: 'omit',
    cache: 'no-store', redirect: 'error', signal: signal ? AbortSignal.any([timeout,signal]) : timeout });
  if (res.status === 401 && current && current === session) {
    forget();
    throw new Error(t('세션이 만료되었습니다. 다시 로그인해 주세요.'));
  }
  return res;
}

function show() {
  let name = location.hash.slice(2);
  if (!Object.hasOwn(titles, name)) name = session ? 'servers' : 'login';
  if (!session && !['login','signup'].includes(name)) name = 'login';
  if (name === 'profile' && session?.role !== 'member') name = 'servers';
  if (session && (['login','signup'].includes(name) || (name === 'admin' && session.role !== 'admin'))) name = 'servers';
  if (location.hash !== '#/' + name) history.replaceState(null, '', '#/' + name);
  view?.abort();
  view = new AbortController();
  const signal = view.signal;
  const root = document.createElement('div');
  const id = ['signup','login'].includes(name) ? 'account' : name;
  root.append(document.querySelector('#view-' + id).content.cloneNode(true));
  if (name === 'servers' && session.role === 'member') {
    const profile = document.createElement('a');
    profile.href = '#/profile';
    profile.textContent = '내 프로필';
    root.querySelector('#logout').before(profile);
  }
  document.querySelector('#view').replaceChildren(root);
  const updateHeader = mountHeader(root, signal);
  let refreshLanguage;
  bindLanguage(root, () => {
    updateHeader();
    document.title = t(titles[name]) + ' · CSE';
    if (name === 'servers') {
      const username = session.username;
      root.querySelector('#welcome').textContent = username
        ? t(username + '님 환영합니다!', 'Welcome, ' + username + '!') : t('환영합니다!', 'Welcome!');
    }
    refreshLanguage?.();
  });
  window.scrollTo(0,0);
  const context = {
    role: session?.role,
    login,
    api: (path, opts = {}) => request(path, { ...opts, signal: opts.signal ? AbortSignal.any([signal,opts.signal]) : signal }),
    logout: async () => {
      const res = await request('/api/auth/logout', { payload: {} });
      if (!res.ok) throw new Error(t('로그아웃에 실패했습니다. 다시 시도해 주세요.'));
      forget();
    }
  };
  if (name === 'profile') refreshLanguage = mountProfile(root, context, signal, forget);
  else if (name === 'servers') refreshLanguage = mountServers(root, context, signal);
  else if (name === 'admin') refreshLanguage = mountAdmin(root, context);
  else refreshLanguage = mountAccount(root, context, name === 'signup', signal);
}
window.addEventListener('hashchange', show);
window.addEventListener('pageshow', event => { if (event.persisted) restore(); });
restore();
