// Entry point. Draws the phone QR code right away, then boots the game (src/game/game.js).
// If the game fails to boot, the title screen shows the error instead of hanging on "Loading…".
import './style.css';
import QRCode from 'qrcode';

const $ = (id) => document.getElementById(id);
const bg = () => (localStorage.getItem('ethos0.lang') || 'bg') === 'bg';

// --- QR code for the current page ------------------------------------------------
function drawQR() {
  const canvas = $('qr');
  const box = $('qr-box');
  if (!canvas || !box) return;
  const url = window.location.href;
  const opts = { width: 176, margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0b0f14', light: '#ffffff' } };
  QRCode.toCanvas(canvas, url, opts).catch(() =>
    QRCode.toDataURL(url, opts).then((src) => {
      const img = new Image();
      img.src = src;
      img.alt = 'QR';
      img.style.cssText = 'width:88px;height:88px;border-radius:6px;background:#fff';
      canvas.replaceWith(img);
    }),
  ).catch(() => box.classList.add('hidden'));
}
try { drawQR(); } catch { $('qr-box')?.classList.add('hidden'); }

// --- Boot guard -----------------------------------------------------------------
let reported = false;
function report(err) {
  if (reported || window.__ethosReady) return;
  reported = true;
  console.error('[ETHOS 0] boot failed', err);
  const b = $('btn-start');
  if (b) { b.disabled = true; b.textContent = bg() ? 'ГРЕШКА · ПРЕЗАРЕДИ' : 'ERROR · RELOAD'; }
  const f = document.querySelector('#title .footer');
  if (f) { f.textContent = String((err && (err.message || err.reason?.message || err.reason)) || err).slice(0, 200); f.style.color = '#ff8a7a'; }
}
const onErr = (e) => { if (!window.__ethosReady) report(e.error || e); };
window.addEventListener('error', onErr);
window.addEventListener('unhandledrejection', onErr);

import('./game/game.js')
  .then(() => { window.removeEventListener('error', onErr); window.removeEventListener('unhandledrejection', onErr); })
  .catch(report);

// Last resort: if nothing enabled Start after 8 s, say so instead of spinning forever.
setTimeout(() => { if (!window.__ethosReady) report(new Error(bg() ? 'Играта не успя да се зареди.' : 'The game did not finish loading.')); }, 8000);
