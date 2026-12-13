import { t, errorText, formatDate } from './i18n.js?v=ui3';
export function mountServers(root, { api, logout, role }, signal) {
  const $ = id => root.querySelector('#' + id);
  root.querySelector('[data-admin]').hidden = role !== 'admin';
  for (const link of root.querySelectorAll('[data-scroll]')) {
    link.onclick = event => { event.preventDefault(); $(link.dataset.scroll)?.scrollIntoView(); };
  }
  const realms = { hardcore: '136015760267602', trade: '14119723130' };
  let realm = 'hardcore', order = 'Asc', servers = [], cursor = null, active = null;
  const metric = n => Number.isFinite(n) && n > 0;

  const rowCache = new WeakMap();
  function serverRow(server) {
    const cached = rowCache.get(server);
    if (cached && cached.lang === document.documentElement.lang) return cached.row;
    const row = document.createElement('tr');
    function cell(text) {
      const td = document.createElement('td');
      td.textContent = text;
      row.append(td);
      return td;
    }
    const id = cell(server.id.slice(0, 8));
    id.className = 'server-id';
    id.title = server.id;
    const population = cell(server.playing + ' / ' + server.maxPlayers);
    const meter = document.createElement('progress');
    meter.className = 'meter';
    meter.max = server.maxPlayers;
    meter.value = server.playing;
    meter.setAttribute('aria-hidden', 'true');
    population.append(meter);
    cell(metric(server.ping) ? server.ping + ' ms' : '—');
    cell(metric(server.fps) ? server.fps.toFixed(1) : '—');
    const actions = cell('');
    const link = 'roblox://placeId=' + realms[realm] + '&gameInstanceId=' + encodeURIComponent(server.id);
    const join = document.createElement('button'), copy = document.createElement('button');
    join.textContent = t('접속 ↗');
    join.className = 'join';
    join.disabled = server.playing >= server.maxPlayers;
    join.onclick = () => { location.href = link; };
    copy.textContent = t('복사');
    copy.className = 'copy';
    copy.onclick = async () => {
      try { await navigator.clipboard.writeText(link); copy.textContent = t('완료'); }
      catch { $('status').textContent = t('클립보드 복사 실패'); }
    };
    actions.append(join, copy);
    rowCache.set(server, { row, lang: document.documentElement.lang });
    return row;
  }

  function render() {
    const min = Number($('min').value || 0), max = Number($('max').value || 85);
    const ping = $('ping').value === '' ? Infinity : Number($('ping').value);
    const rows = servers.filter(s => s.playing >= min && s.playing <= max &&
      (!$('available').checked || s.playing < s.maxPlayers) &&
      (ping === Infinity || metric(s.ping) && s.ping <= ping));
    const sort = $('sort').value;
    rows.sort((a, b) => {
      if (sort === 'ping') return (a.ping ?? Infinity) - (b.ping ?? Infinity);
      if (sort === 'fps') return (b.fps ?? 0) - (a.fps ?? 0);
      return sort === 'desc' ? b.playing - a.playing : a.playing - b.playing;
    });
    const list = $('rows');
    const nodes = rows.map(serverRow);
    if (nodes.length !== list.children.length || nodes.some((node, i) => node !== list.children[i])) {
      list.replaceChildren(...nodes);
    }
    $('count').textContent = servers.length;
    $('players').textContent = servers.reduce((sum, s) => sum + s.playing, 0).toLocaleString();
    const best = servers.reduce((value, s) => metric(s.ping) ? Math.min(value, s.ping) : value, Infinity);
    $('bestPing').textContent = Number.isFinite(best) ? best + ' ms' : '—';
    $('resultCount').textContent = rows.length + ' / ' + servers.length + t('개 표시', ' shown');
    $('empty').hidden = rows.length > 0 || Boolean(active);
    $('more').hidden = !cursor;
    $('servers').setAttribute('aria-busy', String(Boolean(active)));
    $('refresh').disabled = $('more').disabled = Boolean(active);
  }

  let statusLabel;
  function setStatus(label) {
    statusLabel = label;
    $('status').textContent = label();
  }

  async function load({ append = false, reset = false } = {}) {
    if (append && (active || !cursor)) return;
    active?.abort();
    const controller = new AbortController();
    active = controller;
    if (reset) { servers = []; cursor = null; }
    render();
    setStatus(() => t('서버 조회 중…'));
    const params = new URLSearchParams({ realm, order });
    if (append) params.set('cursor', cursor);
    try {
      const res = await api('/api/servers?' + params, { signal: controller.signal });
      const body = await res.json();
      if (controller !== active) return;
      const retry = Number(res.headers.get('Retry-After'));
      const delay = () => retry > 0 ? t(' · ' + retry + '초 후 재시도', ' · Retry in ' + retry + 's') : '';
      if (!res.ok) {
        setStatus(() => errorText(body.error || '조회 실패') + delay());
        return;
      }
      const combined = append ? [...servers, ...body.data] : body.data;
      servers = [...new Map(combined.map(s => [s.id, s])).values()];
      cursor = body.nextPageCursor || null;
      setStatus(() => (body.stale ? t('마지막 저장 결과 · ', 'Cached · ') : t('조회 완료 · ', 'Updated · ')) + formatDate(body.fetchedAt) + delay());
    } catch (err) {
      if (active === controller) setStatus(() => t('조회 실패', 'Request failed') + ' · ' + errorText(err.message));
    } finally {
      if (controller === active) { active = null; render(); }
    }
  }

  root.querySelectorAll('.realm').forEach(button => button.onclick = () => {
    if (realm === button.dataset.realm) return;
    realm = button.dataset.realm;
    root.querySelectorAll('.realm').forEach(b => {
      b.classList.toggle('active', b === button);
      b.setAttribute('aria-pressed', String(b === button));
    });
    load({ reset: true });
  });
  let frame;
  function scheduleRender() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(render);
  }
  for (const id of ['min','max','ping','available']) $(id).oninput = scheduleRender;
  $('sort').onchange = () => {
    const next = $('sort').value === 'desc' ? 'Desc' : 'Asc';
    if (order === next) { render(); return; }
    order = next;
    load({ reset: true });
  };
  $('refresh').onclick = () => load();
  $('more').onclick = () => load({ append: true });
  $('logout').onclick = async () => {
    try { await logout(); } catch (e) { $('status').textContent = e.message; }
  };
  signal.addEventListener('abort', () => { cancelAnimationFrame(frame); active?.abort(); active = null; }, { once: true });
  load();
  return () => {
    render();
    if (statusLabel) $('status').textContent = statusLabel();
  };
}
