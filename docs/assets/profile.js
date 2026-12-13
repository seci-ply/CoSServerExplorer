import { t, formatDate, errorText } from './i18n.js?v=ui3';

export function mountProfile(root, { api, logout }, signal, forget) {
  const el = id => root.querySelector('#' + id);
  let profile, busy = false;
  const messages = new Map();

  function render() {
    for (const [id, message] of messages) el(id).textContent = errorText(message);
    if (!profile) return;
    el('profile-content').hidden = false;
    el('profile-id').textContent = profile.username;
    el('created').textContent = formatDate(profile.createdAt);
    el('approved').textContent = formatDate(profile.approvedAt);
    el('last-login').textContent = formatDate(profile.lastLoginAt);
    el('views').textContent = profile.views.toLocaleString();
    el('deletion-form').hidden = Boolean(profile.deleteAt);
    el('cancel-delete').hidden = !profile.deleteAt;
    el('deadline').textContent = profile.deleteAt
      ? t('삭제 예정일 · ', 'Scheduled deletion · ') + formatDate(profile.deleteAt) : '';
  }

  async function run(target, operation) {
    if (busy) return;
    busy = true;
    const buttons = root.querySelectorAll('main button');
    for (const button of buttons) button.disabled = true;
    messages.set(target, '처리 중…');
    render();
    try {
      const message = await operation();
      messages.set(target, message || '');
    } catch (error) {
      messages.set(target, error.message || '요청을 처리하지 못했습니다.');
    } finally {
      busy = false;
      for (const button of buttons) button.disabled = false;
      if (!signal.aborted) render();
    }
  }

  async function send(path, payload) {
    const response = await api('/api/profile' + path, { payload });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || '요청을 처리하지 못했습니다.');
    return data;
  }

  el('password-form').onsubmit = event => {
    event.preventDefault();
    run('password-result', async () => {
      const newPassword = el('new-password').value;
      if (newPassword !== el('repeat').value) return '새 비밀번호가 일치하지 않습니다.';
      await send('/password', { currentPassword: el('current').value, newPassword });
      if (signal.aborted) return;
      forget();
      document.querySelector('#view #message').textContent = t(
        '비밀번호를 변경했습니다. 다시 로그인해 주세요.', 'Password changed. Please sign in again.');
    });
  };

  el('deletion-form').onsubmit = event => {
    event.preventDefault();
    if (!confirm(t('7일 후 계정을 삭제할까요?', 'Schedule account deletion in 7 days?'))) return;
    run('deletion-result', async () => {
      const result = await send('/deletion', { currentPassword: el('verify-delete').value, cancel: false });
      profile.deleteAt = result.deleteAt;
      el('deletion-form').reset();
    });
  };
  el('cancel-delete').onclick = () => run('deletion-result', async () => {
    const result = await send('/deletion', { cancel: true });
    profile.deleteAt = result.deleteAt;
    return '탈퇴 예약을 취소했습니다.';
  });
  el('logout').onclick = async () => {
    try { await logout(); }
    catch (error) { el('feedback').textContent = errorText(error.message); }
  };
  run('feedback', async () => { profile = await send(''); });
  return render;
}
