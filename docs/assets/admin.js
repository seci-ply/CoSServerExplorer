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
  load();
}
