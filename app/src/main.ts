import { mount } from 'svelte';
import './styles/layers.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/selects.css';
import App from './App.svelte';
import { lockMobileLayoutHeight } from './lib/mobileViewport';

lockMobileLayoutHeight();

const target = document.getElementById('app');

function showFatalError(err: unknown): void {
  if (!target) return;
  const msg = err instanceof Error ? err.message : String(err);
  target.textContent = '';
  const wrap = document.createElement('div');
  wrap.style.cssText =
    'max-width:480px;margin:80px auto;padding:20px;font-family:system-ui,sans-serif;line-height:1.5;';
  const title = document.createElement('h1');
  title.style.cssText = 'font-size:18px;margin:0 0 8px;';
  title.textContent = 'Brief failed to start';
  const detail = document.createElement('p');
  detail.style.cssText = 'font-size:14px;opacity:0.8;margin:0 0 16px;overflow-wrap:anywhere;';
  detail.textContent = msg;
  const btn = document.createElement('button');
  btn.textContent = 'Reload';
  btn.style.cssText =
    'padding:8px 16px;border-radius:999px;border:1px solid currentColor;background:transparent;color:inherit;cursor:pointer;';
  btn.onclick = () => location.reload();
  wrap.append(title, detail, btn);
  target.append(wrap);
}

// Recover once if a hashed chunk is replaced during a live Cloudflare Pages deploy.
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  try {
    if (!sessionStorage.getItem('brief_preload_reloaded')) {
      sessionStorage.setItem('brief_preload_reloaded', '1');
      location.reload();
    }
  } catch {
    location.reload();
  }
});

if (target) {
  try {
    mount(App, { target });
  } catch (err) {
    showFatalError(err);
  }
}

if (
  'serviceWorker' in navigator &&
  (location.protocol === 'https:' ||
    location.hostname === 'localhost' ||
    location.hostname === '127.0.0.1')
) {
  navigator.serviceWorker
    .register('/sw.js', { scope: '/' })
    .then((reg) => reg.update().catch(() => {}))
    .catch(() => {});
}
