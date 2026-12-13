import { t, errorText } from './i18n.js?v=ui3';
export function mountAccount(root, { api, login }, signup, signal) {
  const el = id => root.querySelector('#' + id);
  el('terms').hidden = !signup;
  el('agree').disabled = !signup;
  el('agree').checked = false;
  function refreshLanguage() {
    if (el('account').hidden) {
      el('heading').textContent = t('승인 대기 중');
      el('hint').textContent = t('가입 신청을 접수했어요. Discord에서 unknown1183에게 신청한 아이디를 알려 주세요. 이용 조건을 협의한 뒤 최종 관리자가 승인하면 로그인할 수 있어요.', 'Application received. Send your username to unknown1183 on Discord to agree on the conditions of use. Sign in after administrator approval.');
      return;
    }
    const heading = signup ? t('회원가입') : t('로그인');
    el('heading').textContent = heading;
    el('submit').textContent = signup ? t('가입 신청') : heading;
    el('password').minLength = signup ? 8 : 1;
    el('password').autocomplete = signup ? 'new-password' : 'current-password';
    if (signup) el('hint').textContent = t('아이디는 영문·숫자·밑줄 3~24자, 비밀번호는 8~128자로 입력해 주세요. 최종 관리자가 승인하면 로그인할 수 있어요.');
    el('message').textContent = el('submit').disabled ? t('처리 중…') : '';
  }
  refreshLanguage();
  root.querySelector('.account-tabs a[href="#/' + (signup ? 'signup' : 'login') + '"]').setAttribute('aria-current','page');
  el('account').addEventListener('submit', async event => {
    event.preventDefault();
    const button = el('submit'), message = el('message');
    if (button.disabled) return;
    if (signup && !el('agree').checked) {
      el('agree').reportValidity();
      return;
    }
    button.disabled = true;
    message.dataset.error = 'false';
    message.textContent = t('처리 중…');
    try {
      const response = await api('/api/auth/' + (signup ? 'signup' : 'login'), {
        payload: { ...(signup ? { accepted: el('agree').checked, termsVersion: el('terms').dataset.version } : {}), username: el('username').value, password: el('password').value }
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || t('요청을 처리하지 못했습니다.'));
      if (signal.aborted) return;
      if (signup) {
        el('password').value = '';
        el('account').hidden = true;
        el('heading').textContent = t('승인 대기 중');
        el('hint').textContent = t('가입 신청을 접수했어요. Discord에서 unknown1183에게 신청한 아이디를 알려 주세요. 이용 조건을 협의한 뒤 최종 관리자가 승인하면 로그인할 수 있어요.', 'Application received. Send your username to unknown1183 on Discord to agree on the conditions of use. Sign in after administrator approval.');
        message.textContent = '';
        el('to-login').hidden = false;
        el('to-login').focus();
      } else login(data);
    } catch (err) {
      if (signal.aborted) return;
      message.dataset.error = 'true';
      message.textContent = err instanceof TypeError ? t('Worker 연결에 실패했습니다. 사이트 주소와 API 설정을 확인해 주세요.') : errorText(err.message);
    } finally { button.disabled = false; }
  });
  return refreshLanguage;
}
