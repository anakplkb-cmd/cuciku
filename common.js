// ================= UTILITAS UMUM =================
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export const rupiah = (n) => 'Rp ' + Number(n || 0).toLocaleString('id-ID');
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmtTgl = (ts) => new Date(ts).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
export const fmtHari = (ts) => new Date(ts).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export const fmtTglPendek = (ts) => new Date(ts).toLocaleDateString('id-ID', { day: '2-digit', month: 'short' });
export const isToday = (ts) => new Date(ts).toDateString() === new Date().toDateString();
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

export function toast(msg, err = false) {
  const t = $('#toast');
  if (!t) return;
  t.textContent = msg;
  t.className = 'toast show' + (err ? ' err' : '');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), 2800);
}

// Kompres gambar dari perangkat menjadi data URL agar muat di Firestore (maks ~1 MB per dokumen)
export async function compressImage(file, { maxW = 1200, quality = 0.78, maxChars = 900000, type = 'image/jpeg' } = {}) {
  const img = await new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = fr.result; };
    fr.onerror = rej;
    fr.readAsDataURL(file);
  });
  const scale = Math.min(1, maxW / img.width);
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * scale);
  c.height = Math.round(img.height * scale);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  let q = quality;
  let out = c.toDataURL(type, q);
  while (out.length > maxChars && q > 0.4) { q -= 0.1; out = c.toDataURL(type, q); }
  if (out.length > maxChars) throw new Error('Gambar terlalu besar, pilih gambar yang lebih kecil');
  return out;
}

// Pemasangan PWA: tombol [data-install] selalu tampil, dan memberi petunjuk bila prompt belum tersedia
let deferredInstall = null;
export function initInstall() {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredInstall = e; });
  window.addEventListener('appinstalled', () => { deferredInstall = null; toast('Aplikasi berhasil dipasang'); });
  $$('[data-install]').forEach((b) => b.addEventListener('click', async () => {
    if (deferredInstall) {
      deferredInstall.prompt();
      await deferredInstall.userChoice;
      deferredInstall = null;
      return;
    }
    const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
    alert(isIOS
      ? 'Di iPhone: ketuk ikon Bagikan lalu pilih "Tambah ke Layar Utama".'
      : 'Di Android (Chrome): buka menu ⋮ lalu pilih "Install app" atau "Tambahkan ke layar utama".');
  }));
}

// Splash screen: tampil minimal `min` ms agar animasi terlihat, lalu hilang setelah task selesai
export async function withSplash(el, task, min = 1100) {
  const t0 = Date.now();
  let err = null;
  try { await task(); } catch (e) { err = e; }
  await sleep(Math.max(0, min - (Date.now() - t0)));
  el.classList.add('done');
  if (err) throw err;
}
