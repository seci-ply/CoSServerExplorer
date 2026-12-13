import { t, formatDate, errorText } from './i18n.js?v=ui3';
export function mountAdmin(root, { api, logout }) {
  const el = id => root.querySelector('#' + id);
  let cursor = null, busy = false;
  const rows = new Map();

  function consent(item) {
    if (!item.termsAccepted) return item.termsAt ? t('약관 재동의 필요','Updated consent needed') : t('약관 미동의','No consent recorded');
    return t('약관 동의','Terms accepted') + ' v' + item.termsVersion + ' · ' + formatDate(item.termsAt);
  }
  async function jsonApi(path, payload) {
    const res = await api(path, { payload });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || t('요청을 처리하지 못했습니다.'));
    return body;
  }

  function rowFor(item) {
    const li = document.createElement('li');
    const info = document.createElement('div'), id = document.createElement('strong'), time = document.createElement('small');
    id.textContent = item.username;
    time.textContent = t('신청일 · ', 'Requested · ') + formatDate(item.createdAt) + ' · ' + consent(item);
    info.append(id, time);
    const actions = document.createElement('div');
    for (const [status, label] of [['approved',t('승인')],['rejected',t('거절')]]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = status === 'approved' ? 'primary' : 'secondary';
      button.textContent = label;
      button.setAttribute('aria-label', item.username + ' ' + label);
      button.onclick = () => decide(item, status, label);
      actions.append(button);
    }
    li.append(info, actions);
    return li;
  }

  function lock(value) {
    busy = value;
    el('reload').disabled = el('more').disabled = value;
    for (const b of el('queue').querySelectorAll('button')) b.disabled = value;
  }

  function render() {
    el('queue').replaceChildren(...Array.from(rows.values(), rowFor));
    el('more').hidden = cursor === null;
  }

  async function load(append = false) {
    if (busy) return;
    lock(true);
    try {
      const data = await jsonApi('/api/admin/requests' + (append ? '?after=' + cursor : ''));
      if (!append) rows.clear();
      for (const item of data.items) rows.set(item.id, item);
      cursor = data.next;
      render();
      queueStatus();
    } catch (e) { el('status').textContent = errorText(e.message); }
    finally { lock(false); }
  }

  async function decide(item, status, label) {
    if (busy) return;
    if (status === 'rejected' && !confirm(t(item.username + '의 가입 신청을 거절할까요?', 'Decline the request from ' + item.username + '?'))) return;
    lock(true);
    try {
      await jsonApi('/api/admin/decision', { id: item.id, status });
      rows.delete(item.id);
      render();
      if (status === 'approved') await loadMembers();
      el('status').textContent = t(item.username + ' · ' + (status === 'approved' ? '승인' : '거절') + ' 완료',
        item.username + (status === 'approved' ? ' approved' : ' declined'));
    } catch (e) { el('status').textContent = errorText(e.message); }
    finally { lock(false); }
  }

  el('reload').onclick = () => load();
  el('more').onclick = () => load(true);
  el('signout').onclick = async () => {
    try { await logout(); }
    catch (e) { el('status').textContent = errorText(e.message); }
  };
  let memberCursor = null, memberBusy = false, currentSearch = '';
  const memberRows = new Map();
  const search = el('member-search');

  function lockMembers(value) {
    memberBusy = value;
    for (const control of el('member-panel').querySelectorAll('button,input')) control.disabled = value;
  }

  function renderMembers() {
    const list = el('members');
    list.replaceChildren();
    for (const item of memberRows.values()) {
      const li = document.createElement('li'), info = document.createElement('div');
      const name = document.createElement('strong'), detail = document.createElement('small');
      name.textContent = item.username + (item.suspended ? t(' · 정지됨', ' · Suspended') : t(' · 활성', ' · Active'));
      const count = item.views.toLocaleString();
      detail.textContent = t('누적 조회 ' + count + '회 · 최근 조회 ', 'Views: ' + count + ' · Last view: ') + formatDate(item.lastViewAt);
      const accepted = document.createElement('small');
      accepted.textContent = consent(item);
      info.append(name, detail, accepted);

      const details = document.createElement('details');
      const summary = document.createElement('summary');
      summary.textContent = t('계정 상세', 'Account details');
      const fields = document.createElement('dl');
      for (const [label, value] of [
        [t('가입일', 'Signed up'), formatDate(item.createdAt)],
        [t('승인일', 'Approved'), formatDate(item.approvedAt)],
        [t('최근 로그인', 'Last login'), formatDate(item.lastLoginAt)],
        [t('로그인 횟수 (집계 시작 후)', 'Logins since tracking began'), item.logins ?? '—'],
        [t('최근 정지·해제', 'Last suspension or restoration'), formatDate(item.statusChangedAt)]
      ]) {
        const term = document.createElement('dt'), description = document.createElement('dd');
        term.textContent = label;
        description.textContent = value;
        fields.append(term, description);
      }
      details.append(summary, fields);
      if (!item.suspended) {
        const revoke = document.createElement('button');
        revoke.className = 'secondary';
        revoke.textContent = t('모든 기기에서 로그아웃', 'Sign out all devices');
        revoke.onclick = () => changeAccess(item, true);
        details.append(revoke);
      }
      details.open = expanded.has(item.id);
      details.ontoggle = () => {
        if (!details.isConnected) return;
        if (details.open) expanded.add(item.id);
        else expanded.delete(item.id);
      };
      const button = document.createElement('button');
      button.className = 'secondary';
      button.textContent = item.suspended ? t('정지 해제') : t('정지');
      button.setAttribute('aria-label', item.username + ' ' + button.textContent);
      button.onclick = () => changeAccess(item, false);
      li.append(info, button, details);
      list.append(li);
    }
    el('member-more').hidden = memberCursor === null;
  }

  async function loadMembers(append = false) {
    if (memberBusy) return;
    lockMembers(true);
    try {
      const query = append ? currentSearch : search.value.trim();
      const params = new URLSearchParams();
      if (query) params.set('username', query);
      if (append) params.set('after', memberCursor);
      const data = await jsonApi('/api/admin/members?' + params);
      if (!append) memberRows.clear();
      for (const item of data.items) memberRows.set(item.id, item);
      currentSearch = query;
      memberCursor = data.next;
      renderMembers();
      memberStatus();
    } catch (err) { el('member-status').textContent = errorText(err.message); }
    finally { lockMembers(false); }
  }

  const expanded = new Set();
  function queueStatus() {
    el('status').textContent = rows.size
      ? t('대기 신청 ' + rows.size + '건 표시', 'Pending requests shown: ' + rows.size)
      : t('대기 중인 가입 신청이 없습니다.');
  }

  function memberStatus() {
    el('member-status').textContent = memberRows.size
      ? t(memberRows.size + '명 표시', 'Members shown: ' + memberRows.size)
      : t('표시할 회원이 없습니다.');
  }

  async function changeAccess(item, revoke) {
    const suspended = !item.suspended;
    const label = revoke ? t('전체 로그아웃', 'Sign out all devices') : suspended ? t('정지') : t('정지 해제');
    if (memberBusy || !confirm(item.username + ' · ' + label + '?')) return;
    lockMembers(true);
    try {
      const payload = { id: item.id, revision: item.revision };
      if (!revoke) payload.suspended = suspended;
      const result = await jsonApi(revoke ? '/api/admin/revoke' : '/api/admin/suspension', payload);
      Object.assign(item, result);
      renderMembers();
      el('member-status').textContent = item.username + ' · ' + label + t(' 완료', ' completed');
    } catch (err) { el('member-status').textContent = errorText(err.message); }
    finally { lockMembers(false); }
  }

  el('member-form').onsubmit = event => { event.preventDefault(); loadMembers(); };
  el('member-reset').onclick = () => { search.value = ''; loadMembers(); };
  el('member-more').onclick = () => loadMembers(true);
  load();
  loadMembers();
  return () => {
    render();
    renderMembers();
    queueStatus();
    memberStatus();
    lock(busy);
    lockMembers(memberBusy);
  };
}
