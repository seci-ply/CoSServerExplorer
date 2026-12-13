// Set the saved palette before styles load to avoid a flash on reload.
const preferredPalette = matchMedia('(prefers-color-scheme: dark)');
function followPalette() {
  document.documentElement.classList.toggle('system-dark', preferredPalette.matches);
}
followPalette();
preferredPalette.addEventListener('change', followPalette);
try {
  const theme = localStorage.getItem('cse.theme');
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
} catch { /* Use the system palette when storage is restricted. */ }
