import { bindLanguage, t } from './i18n.js?v=ui3';
import { mountHeader } from './header.js?v=logo4';
import { API_ORIGIN } from '../config.js';
import { mountAccount } from './account.js?v=consent2';
import { mountServers } from './servers.js?v=ui3';
import { mountAdmin } from './admin.js?v=consent2';
import { mountProfile } from './profile.js?v=profile5';

const titles = { signup: '회원가입', login: '로그인', servers: '크오소 서버 탐색기', admin: '회원 관리', profile: '내 프로필' };
let session = null, view = null, checking = false, checkTimer;
const storageKey = 'csf.session.' + new URL('../', import.meta.url).pathname + ':' + API_ORIGIN;

function validIdentity(data) {
  return /^[a-f0-9]{64}$/.test(data?.token) && ['member','admin'].includes(data.role);
}

async function checkSession() {
  if (!session || checking || document.hidden) return;
  checking = true;
  try {
    await request('/api/auth/session');
  } catch {
    // request() handles a revoked session. Transient outages can be retried.
  } finally {
    checking = false;
  }
}

function watchSession() {
  clearInterval(checkTimer);
  if (session && !document.hidden) checkTimer = setInterval(checkSession, 30000);
}

function restore() {
  session = null;
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey));
    if (validIdentity(saved) && (saved.expiresAt === undefined || saved.expiresAt > Date.now())) {
      session = saved;
    } else {
      sessionStorage.removeItem(storageKey);
    }
  } catch { /* Storage can be unavailable in restricted browsers. */ }
  watchSession();
  show();
}

function navigate(name) {
  history.replaceState(null, '', '#/' + name);
  show();
}

function forget() {
  session = null;
  try { sessionStorage.removeItem(storageKey); } catch { /* Storage unavailable. */ }
  clearInterval(checkTimer);
  navigate('login');
}

function login(data) {
  if (!validIdentity(data)) {
    throw new Error(t('로그인 응답을 확인할 수 없습니다.'));
  }
  session = { token: data.token, role: data.role, username: data.username };
  try { sessionStorage.setItem(storageKey, JSON.stringify(session)); } catch { /* Keep the in-memory session. */ }
  watchSession();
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
    const message = t('로그인이 종료되었습니다. 다시 로그인해 주세요.', 'You have been signed out. Please sign in again.');
    document.querySelector('#view #message').textContent = message;
    throw new Error(message);
  }
  if (res.status === 403 && current?.role === 'member' && current === session) {
    const reason = await res.clone().json().catch(() => null);
    if (current === session && reason?.code === 'TERMS_REQUIRED') promptConsent(reason.termsVersion);
  }
  return res;
}

function promptConsent(version) {
  if (document.querySelector('#consent-dialog')) return;
  const owner = session;
  const dialog = document.createElement('dialog');
  dialog.id = 'consent-dialog';
  dialog.setAttribute('aria-labelledby','consent-title');
  const heading = document.createElement('h2');
  heading.id = 'consent-title';
  heading.textContent = t('약관 동의가 필요해요','Please review the terms');
  const notice = document.createElement('p');
  notice.textContent = t('현재 약관에 동의한 기록이 없어요. 이미 승인된 계정은 Discord에서 다시 협의할 필요 없이 약관에 동의하면 바로 이용할 수 있어요.', 'We have no record of consent to these terms. Your account is already approved. Accept the terms to continue without contacting Discord again.');
  const terms = document.querySelector('#view-account').content.querySelector('#terms').cloneNode(true);
  terms.hidden = false;
  const check = terms.querySelector('#agree');
  check.disabled = false;
  check.checked = false;
  const label = check.closest('label');
  const form = document.createElement('form');
  const error = document.createElement('p');
  error.setAttribute('role','alert');
  const actions = document.createElement('div');
  const leave = document.createElement('button'), accept = document.createElement('button');
  leave.type = 'button';
  leave.className = 'secondary';
  leave.textContent = t('로그아웃','Sign out');
  accept.type = 'submit';
  accept.className = 'primary';
  accept.textContent = t('동의하고 계속','Agree and continue');
  const outdated = version !== terms.dataset.version;
  if (outdated) {
    notice.textContent = t('약관이 변경됐어요. 새로고침 후 최신 약관을 확인해 주세요.', 'The terms have changed. Refresh to see the latest version.');
    terms.hidden = label.hidden = accept.hidden = true;
  }
  actions.append(leave,accept);
  form.append(terms,label,error,actions);
  dialog.append(heading,notice,form);
  dialog.oncancel = event => event.preventDefault();
  view.signal.addEventListener('abort', () => dialog.remove(), { once: true });
  document.body.append(dialog);
  dialog.showModal();
  leave.onclick = async () => {
    if (owner !== session) return;
    leave.disabled = accept.disabled = true;
    try { await request('/api/auth/logout', {payload:{}}); }
    catch { /* Clear this tab even when offline. */ }
    if (session === owner) forget();
  };
  form.onsubmit = async event => {
    event.preventDefault();
    if (outdated || !check.checked || accept.disabled || session !== owner) return;
    leave.disabled = accept.disabled = check.disabled = true;
    error.textContent = '';
    try {
      const res = await request('/api/terms', {payload:{accepted:true,termsVersion:version}});
      if (!res.ok || (await res.json()).termsVersion !== version) throw new Error();
      if (owner === session) show();
    } catch {
      error.textContent = t('동의를 저장하지 못했어요. 연결을 확인하고 다시 시도해 주세요.', 'Could not save consent. Check your connection and try again.');
      leave.disabled = accept.disabled = check.disabled = false;
    }
  };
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
  let profileLink;
  if (session?.role === 'member') {
    const profile = document.createElement('a');
    profileLink = profile;
    profile.href = '#/profile';
    profile.className = 'profile-link';
    if (name === 'profile') profile.setAttribute('aria-current', 'page');
    profile.innerHTML = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
      <circle cx="12" cy="7.5" r="4"/><path d="M4 21v-1a8 6 0 0 1 16 0v1"/>
    </svg><span></span>`;
  }
  document.querySelector('#view').replaceChildren(root);
  const updateHeader = mountHeader(root, signal);
  if (profileLink) root.querySelector('.tools').append(profileLink);
  let refreshLanguage;
  bindLanguage(root, () => {
    updateHeader();
    if (profileLink) {
      const username = session.username || t('내 프로필');
      profileLink.querySelector('span').textContent = username;
      profileLink.title = t('내 프로필') + ' · ' + username;
      profileLink.setAttribute('aria-label', profileLink.title);
    }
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
document.addEventListener('visibilitychange', () => {
  watchSession();
  if (!document.hidden) checkSession();
});
window.addEventListener('online', checkSession);
window.addEventListener('hashchange', show);
window.addEventListener('pageshow', event => { if (event.persisted) restore(); });
restore();
