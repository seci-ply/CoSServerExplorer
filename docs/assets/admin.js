export function mountAdmin(root, { api, logout }) {
  const el = id => root.querySelector('#' + id);
  let cursor = null, busy = false;
  const rows = new Map();

  async function jsonApi(path, payload) {
    const res = await api(path, { payload });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || '요청을 처리하지 못했습니다.');
    return body;
  }

  function rowFor(item) {
    const li = document.createElement('li');
    const info = document.createElement('div'), id = document.createElement('strong'), time = document.createElement('small');
    id.textContent = item.username;
    time.textContent = new Date(item.createdAt).toLocaleString('ko-KR') + ' 신청';
    info.append(id, time);
    const actions = document.createElement('div');
    for (const [status, label] of [['approved','승인'],['rejected','거절']]) {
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
      el('status').textContent = rows.size ? '대기 신청 ' + rows.size + '건 표시' : '대기 중인 가입 신청이 없습니다.';
    } catch (e) { el('status').textContent = e.message; }
    finally { lock(false); }
  }

  async function decide(item, status, label) {
    if (busy) return;
    if (status === 'rejected' && !confirm(item.username + '의 가입 신청을 거절할까요?')) return;
    lock(true);
    try {
      await jsonApi('/api/admin/decision', { id: item.id, status });
      rows.delete(item.id);
      render();
      if (status === 'approved') await loadMembers();
      el('status').textContent = item.username + ' · ' + label + ' 완료' + (!rows.size && !cursor ? ' · 대기 중인 신청이 없습니다.' : '');
    } catch (e) { el('status').textContent = e.message; }
    finally { lock(false); }
  }

  el('reload').onclick = () => load();
  el('more').onclick = () => load(true);
  el('signout').onclick = async () => {
    try { await logout(); }
    catch (e) { el('status').textContent = e.message; }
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
      name.textContent = item.username + (item.suspended ? ' · 정지됨' : ' · 활성');
      const last = item.lastViewAt ? new Date(item.lastViewAt).toLocaleString('ko-KR') : '없음';
      detail.textContent = '누적 조회 ' + item.views.toLocaleString('ko-KR') + '회 · 최근 조회 ' + last;
      info.append(name, detail);
      const button = document.createElement('button');
      button.className = 'secondary';
      button.textContent = item.suspended ? '정지 해제' : '정지';
      button.setAttribute('aria-label', item.username + ' ' + button.textContent);
      button.onclick = () => setSuspension(item);
      li.append(info, button);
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
      el('member-status').textContent = memberRows.size ? memberRows.size + '명 표시' : '표시할 회원이 없습니다.';
    } catch (err) { el('member-status').textContent = err.message; }
    finally { lockMembers(false); }
  }

  async function setSuspension(item) {
    const suspended = !item.suspended;
    const label = suspended ? '정지' : '정지 해제';
    if (memberBusy || !confirm(item.username + ' 계정을 ' + label + '할까요?')) return;
    lockMembers(true);
    try {
      await jsonApi('/api/admin/suspension', { id: item.id, revision: item.revision, suspended });
      item.suspended = suspended;
      item.revision++;
      renderMembers();
      el('member-status').textContent = item.username + ' 계정 ' + label + ' 완료';
    } catch (err) { el('member-status').textContent = err.message; }
    finally { lockMembers(false); }
  }

  el('member-form').onsubmit = event => { event.preventDefault(); loadMembers(); };
  el('member-reset').onclick = () => { search.value = ''; loadMembers(); };
  el('member-more').onclick = () => loadMembers(true);
  load();
  loadMembers();
}
