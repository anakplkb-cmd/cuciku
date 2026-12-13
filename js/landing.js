// ================= LANDING PAGE =================
import { getSettings, dbList, PREVIEW } from './db.js';
import { $, $$, esc, rupiah, toast, withSplash, initInstall, fmtTglPendek } from './common.js';

// Tujuan tombol slide. Nilainya harus sama dengan id bagian di index.html.
const TUJUAN = { layanan: '#layanan', promo: '#promo', tentang: '#tentang', kontak: '#kontak' };

let slideIdx = 0, slideTimer = null, slides = [], waNum = '';

const digits = (tel) => {
  let d = String(tel || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = '62' + d.slice(1);
  return d;
};
const waLink = (text) => (waNum ? `https://wa.me/${waNum}?text=${encodeURIComponent(text)}` : '#');
const logoHtml = (logo, icon = 'fa-car-side') => (logo ? `<img src="${logo}" alt="Logo">` : `<i class="fa-solid ${icon}"></i>`);
const setText = (ids, text) => ids.forEach((id) => { const el = $(id); if (el) el.textContent = text; });
const setLogo = (ids, logo) => ids.forEach((id) => { const el = $(id); if (el) el.innerHTML = logoHtml(logo); });

// ---------- Identitas usaha ----------
function renderBrand(s) {
  document.title = `${s.nama_usaha} - Cuci Motor & Mobil`;
  setText(['#sp-name', '#nav-name', '#dr-name', '#foot-name', '#foot-name2'], s.nama_usaha);
  setLogo(['#sp-logo', '#nav-logo', '#dr-logo', '#foot-logo'], s.logo);
  setText(['#foot-tagline'], s.tagline || 'Cuci motor dan mobil jadi kinclong.');
  setText(['#foot-alamat'], s.alamat || '-');
  setText(['#foot-telp'], s.telepon || '-');
  setText(['#foot-jam'], s.jam_buka || '-');
  setText(['#foot-year'], String(new Date().getFullYear()));
  // Nomor customer service: pakai kolom khusus bila diisi, jika tidak pakai nomor telepon
  waNum = digits(s.wa_cs || s.telepon);
  const wa = waLink(`Halo ${s.nama_usaha}, saya ingin bertanya tentang layanan cuci.`);
  $('#wa-fab').href = wa;
  $('#cta-wa').href = wa;
  $$('[data-wa-cs-link]').forEach((a) => { a.href = wa; });
}

// ---------- Slider ----------
function renderSlides(list, s) {
  const box = $('#slider');
  if (!list.length) {
    box.innerHTML = `<div class="slide on" style="background:var(--grad)"><div class="slide-text"><h1>${esc(s.nama_usaha)}</h1><p>${esc(s.tagline || 'Cuci motor dan mobil jadi kinclong.')}</p><a class="btn btn-light" href="#layanan">Lihat Layanan</a></div></div>`;
    return;
  }
  box.innerHTML = list.map((sl, i) => `
    <div class="slide ${i === 0 ? 'on' : ''}">
      <img src="${sl.gambar}" alt="${esc(sl.judul)}">
      <div class="slide-text">
        <h1>${esc(sl.judul)}</h1>
        ${sl.subjudul ? `<p>${esc(sl.subjudul)}</p>` : ''}
        <a class="btn btn-light" href="${TUJUAN[sl.tujuan] || '#layanan'}">${esc(sl.tombol_teks || 'Lihat Layanan')}</a>
      </div>
    </div>`).join('') + (list.length > 1 ? `
    <button class="slider-nav prev" aria-label="Sebelumnya"><i class="fa-solid fa-chevron-left"></i></button>
    <button class="slider-nav next" aria-label="Berikutnya"><i class="fa-solid fa-chevron-right"></i></button>
    <div class="slider-dots">${list.map((_, i) => `<button class="${i === 0 ? 'on' : ''}" data-dot="${i}" aria-label="Slide ${i + 1}"></button>`).join('')}</div>` : '');
  slides = $$('.slide', box);
  slideIdx = 0;
  setupSlider(list.length);
}

function showSlide(i) {
  if (!slides.length) return;
  slideIdx = (i + slides.length) % slides.length;
  slides.forEach((el, k) => el.classList.toggle('on', k === slideIdx));
  $$('[data-dot]').forEach((d, k) => d.classList.toggle('on', k === slideIdx));
}

function restartTimer() {
  clearInterval(slideTimer);
  slideTimer = setInterval(() => showSlide(slideIdx + 1), 6000);
}

function setupSlider(count) {
  clearInterval(slideTimer);
  if (count < 2) return;
  restartTimer();
  const box = $('#slider');
  box.addEventListener('click', (e) => {
    if (e.target.closest('.prev')) { showSlide(slideIdx - 1); restartTimer(); }
    if (e.target.closest('.next')) { showSlide(slideIdx + 1); restartTimer(); }
    const dot = e.target.closest('[data-dot]');
    if (dot) { showSlide(+dot.dataset.dot); restartTimer(); }
  });
  let x0 = 0;
  box.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  box.addEventListener('touchend', (e) => {
    const dx = e.changedTouches[0].clientX - x0;
    if (Math.abs(dx) > 40) { showSlide(slideIdx + (dx < 0 ? 1 : -1)); restartTimer(); }
  });
}

// ---------- Promo ----------
function renderPromo(list) {
  const box = $('#promo');
  if (!list.length) { box.innerHTML = ''; return; }
  box.innerHTML = list.map((p) => `
    <div class="promo-ticket">
      <div class="d">${esc(p.deskripsi || 'Kode promo spesial')}</div>
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:4px">
        <span class="promo-code">${esc(p.kode)}</span>
        <button class="btn btn-soft btn-sm" data-copy="${esc(p.kode)}"><i class="fa-regular fa-copy"></i> Salin</button>
      </div>
      <div class="d" style="font-size:12px">${p.tipe === 'persen' ? `Diskon ${p.nilai}%` : `Potongan ${rupiah(p.nilai)}`}${p.minimal ? ` &middot; min. ${rupiah(p.minimal)}` : ''}${p.berlaku_sampai ? ` &middot; s/d ${fmtTglPendek(p.berlaku_sampai + 'T23:59:59')}` : ''}</div>
    </div>`).join('');
}

async function copyKode(kode) {
  let ok = false;
  try {
    await navigator.clipboard.writeText(kode);
    ok = true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = kode;
    ta.style.cssText = 'position:fixed;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    ok = document.execCommand('copy');
    ta.remove();
  }
  toast(ok ? `Kode ${kode} disalin` : `Salin manual: ${kode}`, !ok);
}

// ---------- Layanan ----------
function renderLayanan(list, s) {
  const box = $('#price-grid');
  if (!list.length) {
    box.innerHTML = `<div class="empty" style="grid-column:1/-1"><div class="ico"><i class="fa-solid fa-spray-can-sparkles"></i></div><b>Layanan segera hadir</b><p>Silakan hubungi kami untuk informasi lebih lanjut.</p></div>`;
    return;
  }
  box.innerHTML = list.slice(0, 6).map((l) => {
    const isMotor = l.jenis === 'motor';
    const wa = waLink(`Halo ${s.nama_usaha}, saya ingin pesan ${l.nama}.`);
    return `
    <div class="price-card fade-up">
      <div class="ico"><i class="fa-solid ${isMotor ? 'fa-motorcycle' : 'fa-car'}"></i></div>
      <h3>${esc(l.nama)}</h3>
      <div class="d">${isMotor ? 'Motor' : 'Mobil'} &middot; estimasi ${l.durasi_menit || 0} menit</div>
      <div class="p">${rupiah(l.harga)}</div>
      <ul>
        <li><i class="fa-solid fa-check"></i>Pencucian bodi menyeluruh</li>
        <li><i class="fa-solid fa-check"></i>Pengeringan dan lap bersih</li>
        <li><i class="fa-solid fa-check"></i>${isMotor ? 'Rantai dan velg' : 'Velg dan kaca bagian dalam'}</li>
      </ul>
      <a class="btn ${isMotor ? 'btn-soft' : 'btn-primary'} btn-block" href="${wa}" target="_blank" rel="noopener"><i class="fa-brands fa-whatsapp"></i> Pesan Sekarang</a>
    </div>`;
  }).join('');
}

// ---------- Menu samping (HP) ----------
function setDrawer(open) {
  const dr = $('#drawer');
  dr.classList.toggle('show', open);
  dr.setAttribute('aria-hidden', String(!open));
  $('#burger').classList.toggle('open', open);
  $('#burger').setAttribute('aria-expanded', String(open));
  document.body.style.overflow = open ? 'hidden' : '';
}

$('#burger').addEventListener('click', () => setDrawer(!$('#drawer').classList.contains('show')));
$('#drawer').addEventListener('click', (e) => {
  if (e.target.id === 'drawer' || e.target.closest('[data-close], a[href^="#"], [data-install]')) setDrawer(false);
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setDrawer(false); });
matchMedia('(min-width:900px)').addEventListener('change', (e) => { if (e.matches) setDrawer(false); });

// ---------- Link yang belum siap ----------
// Tautan WhatsApp tanpa nomor berisi "#". Tampilkan pemberitahuan, bukan loncat ke atas halaman.
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href="#"]');
  if (a) {
    e.preventDefault();
    toast('Nomor WhatsApp customer service belum diatur. Isi di menu Logo & Usaha.', true);
  }
  const cp = e.target.closest('[data-copy]');
  if (cp) copyKode(cp.dataset.copy);
});

// ---------- Muat data ----------
async function load() {
  const [s, sl, lay, pr] = await Promise.all([getSettings(), dbList('slides'), dbList('layanan'), dbList('promo')]);
  renderBrand(s);
  renderSlides(sl.filter((x) => x.aktif).sort((a, b) => (a.urutan || 0) - (b.urutan || 0)), s);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  renderPromo(pr.filter((p) => p.aktif && p.tampil_landing && (!p.berlaku_sampai || new Date(p.berlaku_sampai + 'T23:59:59') >= today)));
  renderLayanan(lay.filter((l) => l.aktif), s);
  if (PREVIEW) toast('Mode Preview: data demo');
}

initInstall();
withSplash($('#splash'), load).catch((e) => {
  console.error(e);
  toast('Gagal memuat halaman. Coba muat ulang.', true);
  $('#splash').classList.add('done');
});
