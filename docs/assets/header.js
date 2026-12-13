import { t } from './i18n.js?v=ui3';

export function mountHeader(root, signal) {
  const tools = document.createElement('div');
  tools.className = 'tools';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'theme-toggle';
  button.innerHTML = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path class="moon" d="M20.9 14A9.3 9.3 0 0 1 10 3.1 9.1 9.1 0 1 0 20.9 14Z"/>
    <g class="sun"><circle cx="12" cy="12" r="4.5"/>
    <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></g>
  </svg>`;
  tools.append(button);
  root.querySelector('.nav').append(tools);
  const page = document.documentElement;
  const system = matchMedia('(prefers-color-scheme: dark)');
  const dark = () => page.dataset.theme ? page.dataset.theme === 'dark' : system.matches;
  function update() {
    button.title = dark() ? t('라이트 모드', 'Light mode') : t('다크 모드', 'Dark mode');
    button.setAttribute('aria-label', button.title);
    button.querySelector('.moon').style.display = dark() ? 'none' : '';
    button.querySelector('.sun').style.display = dark() ? '' : 'none';
  }
  system.addEventListener('change', update, { signal });
  button.onclick = () => {
    page.dataset.theme = dark() ? 'light' : 'dark';
    try { localStorage.setItem('cse.theme', page.dataset.theme); } catch { /* Keep this tab's setting. */ }
    update();
  };
  return update;
}
