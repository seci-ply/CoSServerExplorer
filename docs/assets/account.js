export function mountAccount(root, { api, login }, signup, signal) {
  const el = id => root.querySelector('#' + id);
  const heading = signup ? '회원가입' : '로그인';
  el('heading').textContent = heading;
  el('submit').textContent = signup ? '가입 신청' : heading;
  el('password').minLength = signup ? 12 : 1;
  el('password').autocomplete = signup ? 'new-password' : 'current-password';
  if (signup) el('hint').textContent = '아이디는 영문·숫자·밑줄 3~24자, 비밀번호는 12~128자로 입력해 주세요. 최종 관리자가 승인하면 로그인할 수 있어요.';
  root.querySelector('.account-tabs a[href="#/' + (signup ? 'signup' : 'login') + '"]').setAttribute('aria-current','page');
  el('account').addEventListener('submit', async event => {
    event.preventDefault();
    const button = el('submit'), message = el('message');
    if (button.disabled) return;
    button.disabled = true;
    message.dataset.error = 'false';
    message.textContent = '처리 중…';
    try {
      const response = await api('/api/auth/' + (signup ? 'signup' : 'login'), {
        payload: { username: el('username').value, password: el('password').value }
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || '요청을 처리하지 못했습니다.');
      if (signal.aborted) return;
      if (signup) {
        el('password').value = '';
        el('account').hidden = true;
        el('heading').textContent = '승인 대기 중';
        el('hint').textContent = '가입 신청을 접수했어요. 최종 관리자가 승인한 뒤 로그인해 주세요.';
        message.textContent = '';
        el('to-login').hidden = false;
        el('to-login').focus();
      } else login(data);
    } catch (err) {
      if (signal.aborted) return;
      message.dataset.error = 'true';
      message.textContent = err instanceof TypeError ? 'Worker 연결에 실패했습니다. 사이트 주소와 API 설정을 확인해 주세요.' : err.message;
    } finally { button.disabled = false; }
  });
}
