// ================= APLIKASI KASIR & ADMIN =================
import { printHtml, notaHtml, laporanHtml } from './print.js';
import { $, $$, esc, rupiah, fmtTgl, fmtHari, fmtTglPendek, isToday, toast, uid, compressImage, initInstall, withSplash, sleep } from './common.js';
import { PREVIEW, dbList, dbSave, dbDelete, getSettings, saveSettings, sha256, randomSalt, loginAdmin, loginKasir, onAuth, getAdminNama, logoutAll } from './db.js';

// ================= STATE =================
let session = null;
let settings = null;
let current = 'dashboard';
let searchQ = '';
let kategori = 'semua';
let antreanFilter = 'aktif';
let laporanRange = 'hari';
let loginRole = 'admin';
let charts = [];
const VIEWS = {};

const ADMIN_ONLY = ['karyawan', 'pengaturan', 'slides'];
const TITLES = {
  dashboard: 'Beranda', kasir: 'Kasir', antrean: 'Antrean', layanan: 'Layanan & Harga', promo: 'Kode Promo',
  pelanggan: 'Pelanggan', laporan: 'Laporan', slides: 'Slide Landing', karyawan: 'Kasir & Akun', pengaturan: 'Logo & Usaha'
};
const SEARCHABLE = ['dashboard', 'kasir', 'antrean', 'layanan', 'promo', 'pelanggan'];
const STATUS = { antre: 'Antre', dicuci: 'Sedang Dicuci', selesai: 'Selesai' };
const statusBadge = (s) => `<span class="badge b-${s}">${STATUS[s] || s}</span>`;
const payBadge = (p) => p === 'lunas' ? `<span class="badge b-lunas">Lunas</span>` : `<span class="badge b-belum">Belum Bayar</span>`;
const logoHtml = (logo, icon = 'fa-car-side') => logo ? `<img src="${logo}" alt="Logo">` : `<i class="fa-solid ${icon}"></i>`;
const isAdmin = () => session?.role === 'admin';

// ================= UI DASAR =================
function openModal(title, html) {
  $('#modal-title').textContent = title;
  $('#modal-body').innerHTML = html;
  $('#modal').classList.add('show');
}
function closeModal() { $('#modal').classList.remove('show'); }

function destroyCharts() { charts.forEach((c) => c.destroy()); charts = []; }

function matchQ(...fields) {
  if (!searchQ) return true;
  const q = searchQ.toLowerCase();
  return fields.some((f) => String(f || '').toLowerCase().includes(q));
}

const skelList = (n = 4) => `<div class="card">${Array.from({ length: n }, () => `
  <div class="skel-row"><div class="skel"></div><div class="skel-lines"><div class="skel"></div><div class="skel"></div></div></div>`).join('')}</div>`;

function skelPage(page) {
  if (page === 'dashboard') return `<div class="kpis">${'<div class="skel skel-card" style="margin:0"></div>'.repeat(4)}</div>
    <div class="charts" style="margin-top:14px"><div class="skel skel-chart"></div><div class="skel skel-chart"></div></div>`;
  return skelList(5);
}

function emptyState(icon, title, text) {
  return `<div class="empty"><div class="ico"><i class="fa-solid ${icon}"></i></div><b>${title}</b><p>${text}</p></div>`;
}

// ================= ROUTER =================
async function render() {
  const v = $('#view');
  destroyCharts();
  v.innerHTML = skelPage(current);
  try {
    await VIEWS[current]();
  } catch (e) {
    console.error(e);
    v.innerHTML = emptyState('fa-triangle-exclamation', 'Gagal memuat data', esc(e.message));
  }
}

function go(page) {
  if (ADMIN_ONLY.includes(page) && !isAdmin()) { toast('Menu ini khusus admin', true); return; }
  closeModal();
  current = page;
  searchQ = '';
  $('#global-search').value = '';
  $$('[data-nav]').forEach((el) => el.classList.toggle('active', el.dataset.nav === page));
  $('#top-title').textContent = TITLES[page];
  $('#search-row').classList.toggle('hidden', !SEARCHABLE.includes(page));
  window.scrollTo({ top: 0, behavior: 'smooth' });
  render();
}

function openMore() {
  const items = [
    ['promo', 'fa-ticket', 'Promo', true], ['pelanggan', 'fa-users', 'Pelanggan', true], ['laporan', 'fa-chart-column', 'Laporan', true],
    ['slides', 'fa-images', 'Slide', false], ['karyawan', 'fa-user-gear', 'Kasir & Akun', false], ['pengaturan', 'fa-gear', 'Logo & Usaha', false]
  ].filter(([, , , all]) => all || isAdmin());
  openModal('Menu Lainnya', `<div class="menu-grid">${items.map(([k, ic, l]) =>
    `<button data-nav="${k}"><i class="fa-solid ${ic}"></i>${l}</button>`).join('')}</div>`);
}

// ================= PROMO =================
// Menghitung potongan dari kode promo dan memvalidasinya
function hitungPromo(promo, subtotal) {
  if (!promo) return 0;
  if (!promo.aktif) throw new Error('Kode promo tidak aktif');
  if (promo.berlaku_sampai && new Date(promo.berlaku_sampai + 'T23:59:59') < new Date()) throw new Error('Kode promo sudah kedaluwarsa');
  if (promo.kuota > 0 && (promo.terpakai || 0) >= promo.kuota) throw new Error('Kuota kode promo sudah habis');
  if (subtotal < (promo.minimal || 0)) throw new Error(`Minimal transaksi ${rupiah(promo.minimal)}`);
  const d = promo.tipe === 'persen' ? Math.round(subtotal * (promo.nilai || 0) / 100) : Number(promo.nilai) || 0;
  return Math.min(d, subtotal);
}
const promoLabel = (p) => p.tipe === 'persen' ? `Diskon ${p.nilai}%` : `Potongan ${rupiah(p.nilai)}`;

// Error dari form (submit) yang tidak tertangkap sebelumnya gagal diam-diam. Sekarang selalu ditampilkan.
window.addEventListener('unhandledrejection', (e) => {
  console.error(e.reason);
  toast('Gagal menyimpan: ' + friendlyError(e.reason), true);
  e.preventDefault();
});

// ================= EVENT DELEGASI =================
document.addEventListener('click', async (e) => {
  const t = e.target;
  const el = (sel) => t.closest(sel);
  try {
    if (el('#modal-close') || t.id === 'modal') return closeModal();
    if (el('#btn-logout') || el('#btn-top-logout')) return doLogout();
    if (el('#fab')) return openTransaksi();
    if (el('#nav-more')) return openMore();

    const nav = el('[data-nav]'); if (nav) return go(nav.dataset.nav);
    const goEl = el('[data-go]'); if (goEl) return go(goEl.dataset.go);
    const catGo = el('[data-cat-go]'); if (catGo) { kategori = catGo.dataset.catGo; return go('kasir'); }
    const kat = el('[data-kat]'); if (kat) { kategori = kat.dataset.kat; return render(); }
    const pilih = el('[data-pilih]'); if (pilih) return openTransaksi(pilih.dataset.pilih);
    const range = el('[data-range]'); if (range) { laporanRange = range.dataset.range; return render(); }
    const filter = el('[data-filter]'); if (filter) { antreanFilter = filter.dataset.filter; return render(); }

    const cuci = el('[data-cuci]'); if (cuci) return ubahStatusCuci(cuci.dataset.cuci, cuci.dataset.to);
    const bayar = el('[data-bayar]'); if (bayar) return tandaiLunas(bayar.dataset.bayar);
    const hapusTx = el('[data-hapus-tx]'); if (hapusTx) return hapusKoleksi('transaksi', hapusTx.dataset.hapusTx, 'Transaksi');

    const nt = el('[data-nota]'); if (nt) return cetakNotaById(nt.dataset.nota);
    if (el('[data-cetak-laporan]')) return cetakLaporan();
    if (el('[data-layanan-new]')) return formLayanan();
    const le = el('[data-layanan-edit]'); if (le) return editItem('layanan', le.dataset.layananEdit);
    const ld = el('[data-layanan-del]'); if (ld) return hapusKoleksi('layanan', ld.dataset.layananDel, 'Layanan');
    if (el('[data-addon-new]')) return formAddon();
    const ae = el('[data-addon-edit]'); if (ae) return editItem('addon', ae.dataset.addonEdit);
    const ad = el('[data-addon-del]'); if (ad) return hapusKoleksi('addon', ad.dataset.addonDel, 'Add-on');
    if (el('[data-promo-new]')) return formPromo();
    const pe = el('[data-promo-edit]'); if (pe) return editItem('promo', pe.dataset.promoEdit);
    const pd = el('[data-promo-del]'); if (pd) return hapusKoleksi('promo', pd.dataset.promoDel, 'Kode promo');
    const pdl = el('[data-pelanggan-del]'); if (pdl) return hapusKoleksi('pelanggan', pdl.dataset.pelangganDel, 'Pelanggan');

    if (el('[data-slide-new]')) return formSlide();
    const se = el('[data-slide-edit]'); if (se) return editItem('slides', se.dataset.slideEdit);
    const sd = el('[data-slide-del]'); if (sd) return hapusKoleksi('slides', sd.dataset.slideDel, 'Slide');
    const st = el('[data-slide-toggle]'); if (st) return toggleField('slides', st.dataset.slideToggle, 'aktif', st.dataset.val === '1', 'Slide');

    if (el('[data-karyawan-new]')) return formKaryawan();
    const kt = el('[data-karyawan-toggle]'); if (kt) return toggleField('karyawan', kt.dataset.karyawanToggle, 'aktif', kt.dataset.val === '1', 'Kasir');
    const kd = el('[data-karyawan-del]'); if (kd) return hapusKoleksi('karyawan', kd.dataset.karyawanDel, 'Kasir');
  } catch (err) {
    console.error(err);
    toast('Terjadi kesalahan: ' + err.message, true);
  }
});

let searchTimer;
$('#global-search').addEventListener('input', (e) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => { searchQ = e.target.value.trim(); if (SEARCHABLE.includes(current)) render(); }, 250);
});

// Bagian berikutnya: dashboard, kasir, antrean, katalog, admin, dan alur login

// ================= BERANDA (DASHBOARD) =================
const isYesterday = (ts) => { const y = new Date(); y.setDate(y.getDate() - 1); return new Date(ts).toDateString() === y.toDateString(); };
const sumLunas = (list) => list.filter((t) => t.status_bayar === 'lunas').reduce((s, t) => s + (t.total || 0), 0);
const trendBadge = (now, prev) => {
  if (!now && !prev) return '';
  const pct = prev ? Math.round((now - prev) / prev * 100) : 100;
  const up = now >= prev;
  return `<span class="trend ${up ? 't-up' : 't-down'}"><i class="fa-solid fa-arrow-${up ? 'up' : 'down'}"></i> ${Math.abs(pct)}%</span>`;
};
const kpi = (ic, cls, label, value, trend = '') => `
  <div class="kpi fade-up">${trend}<div class="ic ${cls}"><i class="fa-solid ${ic}"></i></div><small>${label}</small><strong>${value}</strong></div>`;

VIEWS.dashboard = async () => {
  const [tx, layanan, pel, promo] = await Promise.all([dbList('transaksi', 500), dbList('layanan'), dbList('pelanggan'), dbList('promo')]);
  const hariIni = tx.filter((t) => isToday(t.ts));
  const kemarin = tx.filter((t) => isYesterday(t.ts));
  const omzet = sumLunas(hariIni), omzetKemarin = sumLunas(kemarin);
  const aktif = tx.filter((t) => t.status_cuci !== 'selesai').length;

  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (6 - i)); return d; });
  const labels = days.map((d) => d.toLocaleDateString('id-ID', { weekday: 'short' }));
  const seriesOmzet = days.map((d) => sumLunas(tx.filter((t) => new Date(t.ts).toDateString() === d.toDateString())));

  const last30 = tx.filter((t) => t.ts >= Date.now() - 30 * 86400000);
  const motor = last30.filter((t) => t.jenis_kendaraan === 'motor').length;
  const mobil = last30.filter((t) => t.jenis_kendaraan === 'mobil').length;

  const hitungLayanan = {};
  last30.forEach((t) => { hitungLayanan[t.layanan_nama || '-'] = (hitungLayanan[t.layanan_nama || '-'] || 0) + 1; });
  const top = Object.entries(hitungLayanan).sort((a, b) => b[1] - a[1]).slice(0, 5);

  const promoAktif = promo.find((p) => p.aktif && (!p.berlaku_sampai || new Date(p.berlaku_sampai + 'T23:59:59') >= new Date()));
  const terbaru = tx.slice(0, 5);

  $('#view').innerHTML = `
    ${PREVIEW ? `<div class="preview-note" style="margin:0 0 14px"><b>Mode Preview.</b> Data demo dan tidak tersimpan ke Firebase.</div>` : ''}
    <div class="kpis">
      ${kpi('fa-car-side', 'ic-p', 'Kendaraan hari ini', hariIni.length, trendBadge(hariIni.length, kemarin.length))}
      ${kpi('fa-wallet', 'ic-g', 'Pendapatan hari ini', rupiah(omzet), trendBadge(omzet, omzetKemarin))}
      ${kpi('fa-list-check', 'ic-o', 'Antrean aktif', aktif)}
      ${kpi('fa-users', 'ic-b', 'Total pelanggan', pel.length)}
    </div>

    <div class="charts" style="margin-top:16px">
      <div class="card wide fade-up">
        <div class="card-head"><div><h3>Pendapatan 7 Hari Terakhir</h3><small>Hanya transaksi yang sudah lunas</small></div></div>
        <div class="chart-wrap"><canvas id="ch-omzet"></canvas></div>
      </div>
      <div class="card fade-up">
        <div class="card-head"><div><h3>Motor vs Mobil</h3><small>30 hari terakhir</small></div></div>
        ${motor + mobil ? `<div class="chart-wrap donut"><canvas id="ch-donut"></canvas></div>` : emptyState('fa-chart-pie', 'Belum ada data', 'Transaksi 30 hari terakhir akan tampil di sini.')}
      </div>
      <div class="card fade-up">
        <div class="card-head"><div><h3>Layanan Terlaris</h3><small>30 hari terakhir</small></div></div>
        ${top.length ? `<div class="chart-wrap donut"><canvas id="ch-top"></canvas></div>` : emptyState('fa-spray-can-sparkles', 'Belum ada data', 'Layanan terlaris akan tampil setelah ada transaksi.')}
      </div>
    </div>

    ${promoAktif ? `
    <div class="section-title"><h3>Promo Aktif</h3><a data-go="promo">Kelola</a></div>
    <div class="promo-banner fade-up">
      <span class="tag">KODE PROMO</span>
      <h4>${esc(promoAktif.deskripsi || promoLabel(promoAktif))}</h4>
      <div class="big">${esc(promoAktif.kode)}</div>
      <div class="sub">${promoLabel(promoAktif)}${promoAktif.berlaku_sampai ? ` &middot; berlaku s/d ${fmtTglPendek(promoAktif.berlaku_sampai + 'T23:59:59')}` : ''}</div>
    </div>` : ''}

    <div class="section-title"><h3>Menu Cepat</h3></div>
    <div class="cat-row">
      <div class="cat-item" data-cat-go="motor"><div class="cat-circle"><i class="fa-solid fa-motorcycle"></i></div><span>Motor</span></div>
      <div class="cat-item" data-cat-go="mobil"><div class="cat-circle"><i class="fa-solid fa-car"></i></div><span>Mobil</span></div>
      <div class="cat-item" data-go="antrean"><div class="cat-circle"><i class="fa-solid fa-list-check"></i></div><span>Antrean</span></div>
      <div class="cat-item" data-go="laporan"><div class="cat-circle"><i class="fa-solid fa-chart-column"></i></div><span>Laporan</span></div>
    </div>

    <div class="section-title"><h3>Transaksi Terbaru</h3><a data-go="antrean">Lihat semua</a></div>
    <div class="card">
      ${terbaru.length ? terbaru.map((t) => `
        <div class="list-row">
          <div class="info"><b>${esc(t.plat_nomor)} &middot; ${esc(t.layanan_nama)}</b><small>${fmtTgl(t.ts)} &middot; ${rupiah(t.total)}</small></div>
          <div class="actions">${statusBadge(t.status_cuci)}</div>
        </div>`).join('') : emptyState('fa-receipt', 'Belum ada transaksi', 'Buat transaksi pertama dari menu Kasir.')}
    </div>`;

  // ---- Grafik ----
  const C = window.Chart;
  if (!C) return;
  C.defaults.font.family = "'Plus Jakarta Sans', system-ui, sans-serif";
  C.defaults.color = '#7A8097';
  charts.push(new C($('#ch-omzet'), {
    type: 'line',
    data: { labels, datasets: [{
      label: 'Omzet', data: seriesOmzet, borderColor: '#6D4AFF', borderWidth: 3, tension: .42, fill: true,
      pointRadius: 4, pointHoverRadius: 6, pointBackgroundColor: '#fff', pointBorderColor: '#6D4AFF', pointBorderWidth: 2,
      backgroundColor: (c) => {
        const { ctx, chartArea: a } = c.chart;
        if (!a) return 'rgba(109,74,255,.2)';
        const g = ctx.createLinearGradient(0, a.top, 0, a.bottom);
        g.addColorStop(0, 'rgba(109,74,255,.32)'); g.addColorStop(1, 'rgba(109,74,255,0)');
        return g;
      }
    }] },
    options: {
      responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      plugins: { legend: { display: false }, tooltip: { backgroundColor: '#1B1B2F', padding: 12, cornerRadius: 12, callbacks: { label: (c) => rupiah(c.parsed.y) } } },
      scales: {
        y: { beginAtZero: true, grid: { color: '#EEF0F6' }, border: { display: false }, ticks: { callback: (v) => v >= 1000 ? (v / 1000) + 'rb' : v } },
        x: { grid: { display: false }, border: { display: false } }
      }
    }
  }));
  if (motor + mobil) {
    charts.push(new C($('#ch-donut'), {
      type: 'doughnut',
      data: { labels: ['Motor', 'Mobil'], datasets: [{ data: [motor, mobil], backgroundColor: ['#FF6B1A', '#6D4AFF'], borderWidth: 0, hoverOffset: 6 }] },
      options: { responsive: true, maintainAspectRatio: false, cutout: '70%', plugins: { legend: { position: 'bottom', labels: { usePointStyle: true, padding: 16 } } } }
    }));
  }
  if (top.length) {
    charts.push(new C($('#ch-top'), {
      type: 'bar',
      data: { labels: top.map((x) => x[0]), datasets: [{ data: top.map((x) => x[1]), backgroundColor: 'rgba(109,74,255,.85)', borderRadius: 10, barThickness: 18 }] },
      options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } },
        scales: { x: { beginAtZero: true, grid: { color: '#EEF0F6' }, ticks: { precision: 0 } }, y: { grid: { display: false } } } }
    }));
  }
};

// ================= KASIR =================
VIEWS.kasir = async () => {
  const layanan = (await dbList('layanan')).filter((l) => l.aktif && matchQ(l.nama));
  const list = layanan.filter((l) => kategori === 'semua' || l.jenis === kategori);
  $('#view').innerHTML = `
    <div class="chips" style="margin-top:4px">
      ${[['semua', 'Semua'], ['motor', 'Motor'], ['mobil', 'Mobil']].map(([k, l]) =>
        `<button class="chip ${kategori === k ? 'on' : ''}" data-kat="${k}">${l}</button>`).join('')}
    </div>
    <div class="section-title" style="margin-top:8px"><h3>Pilih Layanan</h3><small style="color:var(--muted)">${list.length} paket</small></div>
    ${list.length ? `<div class="grid-svc">${list.map((l) => `
      <div class="card svc-card fade-up">
        <div class="svc-thumb ${l.jenis === 'mobil' ? 'o' : ''}"><i class="fa-solid ${l.jenis === 'motor' ? 'fa-motorcycle' : 'fa-car'}"></i></div>
        <div class="svc-body">
          <h4>${esc(l.nama)}</h4>
          <div class="meta">${l.jenis === 'motor' ? 'Motor' : 'Mobil'} &middot; ${l.durasi_menit || 0} menit</div>
          <div class="price">${rupiah(l.harga)}</div>
        </div>
        <button class="btn btn-primary btn-sm" data-pilih="${l.id}">Pilih</button>
      </div>`).join('')}</div>`
      : emptyState('fa-spray-can-sparkles', 'Belum ada layanan', 'Tambahkan paket cuci di menu Layanan.')}`;
};

// ================= TRANSAKSI BARU =================
async function openTransaksi(layananId = null) {
  const [layanan, addon, promoList] = await Promise.all([dbList('layanan'), dbList('addon'), dbList('promo')]);
  const aktif = layanan.filter((l) => l.aktif);
  if (!aktif.length) { toast('Tambahkan layanan dulu di menu Layanan', true); return; }
  const pilih = aktif.find((l) => l.id === layananId) || aktif[0];
  const addonAktif = addon.filter((a) => a.aktif);

  openModal('Transaksi Baru', `
    <form id="form-tx">
      <div class="field"><label>Jenis Kendaraan</label>
        <div class="chips" id="tx-jenis" style="padding:0">
          <button type="button" class="chip ${pilih.jenis === 'motor' ? 'on' : ''}" data-jenis="motor"><i class="fa-solid fa-motorcycle"></i> Motor</button>
          <button type="button" class="chip ${pilih.jenis === 'mobil' ? 'on' : ''}" data-jenis="mobil"><i class="fa-solid fa-car"></i> Mobil</button>
        </div>
      </div>
      <div class="field"><label>Paket Layanan</label><select class="input" id="tx-layanan"></select></div>
      <div class="row2">
        <div class="field"><label>Plat Nomor</label><input class="input" name="plat" required placeholder="DR 1234 AB" style="text-transform:uppercase"></div>
        <div class="field"><label>No. HP (opsional)</label><input class="input" name="hp" placeholder="08xx"></div>
      </div>
      <div class="field"><label>Nama Pelanggan (opsional)</label><input class="input" name="nama" placeholder="Nama"></div>
      ${addonAktif.length ? `<div class="field"><label>Layanan Tambahan</label>
        <div class="chips" id="tx-addon" style="padding:0">${addonAktif.map((a) =>
          `<button type="button" class="chip" data-addon="${a.id}">${esc(a.nama)} +${rupiah(a.harga)}</button>`).join('')}</div></div>` : ''}
      <div class="field"><label>Kode Promo</label>
        <div style="display:flex;gap:8px">
          <input class="input" id="tx-promo" placeholder="Masukkan kode promo" style="text-transform:uppercase">
          <button type="button" class="btn btn-soft" id="tx-promo-btn">Terapkan</button>
        </div>
      </div>
      <div id="tx-promo-status"></div>
      <div class="field"><label>Status Pembayaran</label>
        <select class="input" name="bayar"><option value="belum">Belum Bayar</option><option value="lunas">Lunas</option></select>
      </div>
      <div class="total-box">
        <div class="line"><span>Paket</span><span id="tx-harga-paket">-</span></div>
        <div class="line"><span>Tambahan</span><span id="tx-harga-addon">Rp 0</span></div>
        <div class="line disc hidden" id="tx-diskon-row"><span>Diskon</span><span id="tx-diskon">- Rp 0</span></div>
        <div class="grand"><span>Total</span><span id="tx-total">Rp 0</span></div>
      </div>
      <button class="btn btn-primary btn-block" type="submit"><i class="fa-solid fa-floppy-disk"></i> Simpan Transaksi</button>
    </form>`);

  const st = { jenis: pilih.jenis, layananId: pilih.id, addon: new Set(), promo: null };
  const paketSel = $('#tx-layanan');
  const paketAktif = () => aktif.find((l) => l.id === st.layananId);
  const subtotal = () => (paketAktif()?.harga || 0) + addonAktif.filter((a) => st.addon.has(a.id)).reduce((s, a) => s + (a.harga || 0), 0);
  const diskon = () => { try { return st.promo ? hitungPromo(st.promo, subtotal()) : 0; } catch { return 0; } };

  const hitung = () => {
    const paket = paketAktif();
    const add = addonAktif.filter((a) => st.addon.has(a.id)).reduce((s, a) => s + (a.harga || 0), 0);
    const d = diskon();
    $('#tx-harga-paket').textContent = rupiah(paket?.harga || 0);
    $('#tx-harga-addon').textContent = rupiah(add);
    $('#tx-diskon-row').classList.toggle('hidden', !d);
    $('#tx-diskon').textContent = '- ' + rupiah(d);
    $('#tx-total').textContent = rupiah(subtotal() - d);
  };

  const renderPaket = () => {
    const list = aktif.filter((l) => l.jenis === st.jenis);
    paketSel.innerHTML = list.map((l) => `<option value="${l.id}">${esc(l.nama)} (${rupiah(l.harga)})</option>`).join('');
    if (!list.some((l) => l.id === st.layananId)) st.layananId = list[0]?.id || null;
    paketSel.value = st.layananId || '';
    hitung();
  };

  const applyPromo = () => {
    const kode = $('#tx-promo').value.trim().toUpperCase();
    const status = $('#tx-promo-status');
    if (!kode) { st.promo = null; status.innerHTML = ''; hitung(); return; }
    const p = promoList.find((x) => x.kode === kode);
    if (!p) { st.promo = null; status.innerHTML = ''; toast('Kode promo tidak ditemukan', true); hitung(); return; }
    try {
      hitungPromo(p, subtotal());
      st.promo = p;
      status.innerHTML = `<div class="promo-applied"><span><i class="fa-solid fa-circle-check"></i> ${esc(p.kode)} &middot; ${promoLabel(p)}</span></div>`;
      toast('Kode promo diterapkan');
    } catch (e) {
      st.promo = null;
      status.innerHTML = '';
      toast(e.message, true);
    }
    hitung();
  };

  $('#tx-jenis').onclick = (e) => {
    const b = e.target.closest('[data-jenis]'); if (!b) return;
    st.jenis = b.dataset.jenis;
    $$('#tx-jenis .chip').forEach((c) => c.classList.toggle('on', c === b));
    renderPaket();
  };
  paketSel.onchange = () => { st.layananId = paketSel.value; hitung(); applyPromo(); };
  $('#tx-addon')?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-addon]'); if (!b) return;
    const id = b.dataset.addon;
    st.addon.has(id) ? st.addon.delete(id) : st.addon.add(id);
    b.classList.toggle('on');
    hitung();
    applyPromo();
  });
  $('#tx-promo-btn').onclick = applyPromo;
  $('#tx-promo').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); applyPromo(); } });

  $('#form-tx').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const plat = String(f.get('plat') || '').trim().toUpperCase();
    if (!plat) return toast('Plat nomor wajib diisi', true);
    const paket = paketAktif();
    if (!paket) return toast('Pilih paket layanan', true);
    const addonDipilih = addonAktif.filter((a) => st.addon.has(a.id)).map((a) => ({ nama: a.nama, harga: a.harga || 0 }));
    const sub = subtotal();
    let d = 0;
    if (st.promo) {
      try { d = hitungPromo(st.promo, sub); } catch (err) { return toast(err.message, true); }
    }

    const pelanggan = await dbList('pelanggan');
    const existing = pelanggan.find((p) => p.plat_nomor === plat);
    const pelangganId = await dbSave('pelanggan', {
      plat_nomor: plat,
      nama: String(f.get('nama') || existing?.nama || '').trim(),
      no_hp: String(f.get('hp') || existing?.no_hp || '').trim(),
      jenis_kendaraan: st.jenis
    }, existing?.id);

    const txPayload = {
      jenis_kendaraan: st.jenis,
      plat_nomor: plat,
      pelanggan_id: pelangganId,
      pelanggan_nama: String(f.get('nama') || existing?.nama || '-').trim(),
      layanan_id: paket.id,
      layanan_nama: paket.nama,
      harga: paket.harga || 0,
      addon: addonDipilih,
      subtotal: sub,
      promo_kode: st.promo?.kode || '',
      diskon: d,
      total: sub - d,
      status_cuci: 'antre',
      status_bayar: f.get('bayar') === 'lunas' ? 'lunas' : 'belum',
      kasir_nama: session?.nama || '-',
      ts: Date.now()
    };
    const txId = await dbSave('transaksi', txPayload);
    if (st.promo) {
      await dbSave('promo', { terpakai: (st.promo.terpakai || 0) + 1 }, st.promo.id);
    }
    closeModal();
    toast('Transaksi tersimpan');
    openNotaPicker({ id: txId, ...txPayload }, true);
  };

  renderPaket();
}

// ================= ANTREAN =================
VIEWS.antrean = async () => {
  const tx = (await dbList('transaksi', 300)).filter((t) => matchQ(t.plat_nomor, t.pelanggan_nama, t.layanan_nama));
  const list = tx.filter((t) => {
    if (antreanFilter === 'aktif') return t.status_cuci !== 'selesai';
    if (antreanFilter === 'selesai') return t.status_cuci === 'selesai';
    return true;
  });
  $('#view').innerHTML = `
    <div class="chips" style="margin-top:4px">
      ${[['aktif', 'Aktif'], ['semua', 'Semua'], ['selesai', 'Selesai']].map(([k, l]) =>
        `<button class="chip ${antreanFilter === k ? 'on' : ''}" data-filter="${k}">${l}</button>`).join('')}
    </div>
    ${list.length ? list.map((t) => `
      <div class="card fade-up" style="margin-bottom:12px">
        <div class="list-row" style="border:none;padding:0">
          <div class="info"><b>${esc(t.plat_nomor)} &middot; ${esc(t.layanan_nama)}</b><small>${esc(t.pelanggan_nama || '-')} &middot; ${fmtTgl(t.ts)}</small></div>
          <div class="actions">${statusBadge(t.status_cuci)} ${payBadge(t.status_bayar)}</div>
        </div>
        ${t.diskon ? `<div style="font-size:12.5px;color:var(--ok);font-weight:700;margin-top:8px"><i class="fa-solid fa-tag"></i> ${esc(t.promo_kode)} &middot; hemat ${rupiah(t.diskon)}</div>` : ''}
        <div class="list-row" style="padding:12px 0 0;border:none;margin-top:10px">
          <b style="font-size:16px;color:var(--p2)">${rupiah(t.total)}</b>
          <div class="actions">
            ${t.status_cuci === 'antre' ? `<button class="btn btn-primary btn-sm" data-cuci="${t.id}" data-to="dicuci"><i class="fa-solid fa-play"></i> Mulai</button>` : ''}
            ${t.status_cuci === 'dicuci' ? `<button class="btn btn-primary btn-sm" data-cuci="${t.id}" data-to="selesai"><i class="fa-solid fa-check"></i> Selesai</button>` : ''}
            ${t.status_bayar !== 'lunas' ? `<button class="btn btn-soft btn-sm" data-bayar="${t.id}">Tandai Lunas</button>` : ''}
            <button class="btn btn-ghost btn-sm" data-nota="${t.id}"><i class="fa-solid fa-receipt"></i> Nota</button>
            ${isAdmin() ? `<button class="btn btn-danger btn-icon" data-hapus-tx="${t.id}" aria-label="Hapus"><i class="fa-solid fa-trash"></i></button>` : ''}
          </div>
        </div>
      </div>`).join('') : emptyState('fa-list-check', 'Tidak ada antrean', 'Transaksi baru akan muncul di sini.')}`;
};

async function ubahStatusCuci(id, to) {
  await dbSave('transaksi', { status_cuci: to }, id);
  toast(to === 'selesai' ? 'Cucian selesai' : 'Status diperbarui');
  render();
}
async function tandaiLunas(id) {
  await dbSave('transaksi', { status_bayar: 'lunas' }, id);
  toast('Pembayaran dicatat lunas');
  render();
}

// ================= AKSI UMUM (EDIT / HAPUS / TOGGLE) =================
async function editItem(col, id) {
  const item = (await dbList(col)).find((x) => x.id === id);
  if (!item) return toast('Data tidak ditemukan', true);
  if (col === 'layanan') return formLayanan(item);
  if (col === 'addon') return formAddon(item);
  if (col === 'promo') return formPromo(item);
  if (col === 'slides') return formSlide(item);
}
async function hapusKoleksi(col, id, label) {
  if (!confirm(`Hapus ${label.toLowerCase()} ini? Tindakan ini tidak bisa dibatalkan.`)) return;
  await dbDelete(col, id);
  toast(`${label} dihapus`);
  render();
}
async function toggleField(col, id, field, sekarang, label) {
  await dbSave(col, { [field]: !sekarang }, id);
  toast(`${label} ${sekarang ? 'dinonaktifkan' : 'diaktifkan'}`);
  render();
}
const switchHtml = (name, on, label) => `
  <label style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 14px;border:1.5px solid var(--line);border-radius:var(--r-md);cursor:pointer">
    <span style="font-weight:700;font-size:14px">${label}</span>
    <span class="toggle-sw"><input type="checkbox" name="${name}" ${on ? 'checked' : ''}><span></span></span>
  </label>`;

// ================= LAYANAN & ADD-ON =================
VIEWS.layanan = async () => {
  const [layanan, addon] = await Promise.all([dbList('layanan'), dbList('addon')]);
  const list = layanan.filter((l) => matchQ(l.nama));
  $('#view').innerHTML = `
    ${isAdmin() ? `<button class="btn btn-primary" style="margin:4px 0 14px" data-layanan-new><i class="fa-solid fa-plus"></i> Tambah Layanan</button>` : ''}
    ${list.length ? `<div class="grid-svc">${list.map((l) => `
      <div class="card svc-card fade-up">
        <div class="svc-thumb ${l.jenis === 'mobil' ? 'o' : ''}"><i class="fa-solid ${l.jenis === 'motor' ? 'fa-motorcycle' : 'fa-car'}"></i></div>
        <div class="svc-body">
          <h4>${esc(l.nama)}</h4>
          <div class="meta">${l.jenis === 'motor' ? 'Motor' : 'Mobil'} &middot; ${l.durasi_menit || 0} menit</div>
          <div class="price">${rupiah(l.harga)}</div>
          <div style="margin-top:6px"><span class="badge ${l.aktif ? 'b-aktif' : 'b-nonaktif'}">${l.aktif ? 'Aktif' : 'Nonaktif'}</span></div>
        </div>
        ${isAdmin() ? `<div class="actions" style="flex-direction:column"><button class="btn btn-ghost btn-icon" data-layanan-edit="${l.id}" aria-label="Ubah"><i class="fa-solid fa-pen"></i></button><button class="btn btn-danger btn-icon" data-layanan-del="${l.id}" aria-label="Hapus"><i class="fa-solid fa-trash"></i></button></div>` : ''}
      </div>`).join('')}</div>` : emptyState('fa-spray-can-sparkles', 'Belum ada layanan', 'Tambahkan paket cuci untuk motor dan mobil.')}

    <div class="section-title"><h3>Layanan Tambahan (Add-on)</h3></div>
    <div class="card">
      ${addon.length ? addon.map((a) => `
        <div class="list-row">
          <div class="info"><b>${esc(a.nama)}</b><small>${rupiah(a.harga)} &middot; <span class="badge ${a.aktif ? 'b-aktif' : 'b-nonaktif'}" style="padding:2px 8px">${a.aktif ? 'Aktif' : 'Nonaktif'}</span></small></div>
          ${isAdmin() ? `<div class="actions"><button class="btn btn-ghost btn-icon" data-addon-edit="${a.id}" aria-label="Ubah"><i class="fa-solid fa-pen"></i></button><button class="btn btn-danger btn-icon" data-addon-del="${a.id}" aria-label="Hapus"><i class="fa-solid fa-trash"></i></button></div>` : ''}
        </div>`).join('') : `<div class="empty"><p>Belum ada add-on.</p></div>`}
      ${isAdmin() ? `<button class="btn btn-soft btn-block" style="margin-top:12px" data-addon-new><i class="fa-solid fa-plus"></i> Tambah Add-on</button>` : ''}
    </div>`;
};

function formLayanan(l = {}) {
  openModal(l.id ? 'Ubah Layanan' : 'Tambah Layanan', `
    <form id="form-layanan">
      <div class="field"><label>Nama Paket</label><input class="input" name="nama" required value="${esc(l.nama || '')}" placeholder="Cuci Motor Premium"></div>
      <div class="row2">
        <div class="field"><label>Jenis</label>
          <select class="input" name="jenis">
            <option value="motor" ${l.jenis !== 'mobil' ? 'selected' : ''}>Motor</option>
            <option value="mobil" ${l.jenis === 'mobil' ? 'selected' : ''}>Mobil</option>
          </select></div>
        <div class="field"><label>Harga (Rp)</label><input class="input" type="number" min="0" name="harga" required value="${l.harga ?? ''}"></div>
      </div>
      <div class="row2">
        <div class="field"><label>Estimasi (menit)</label><input class="input" type="number" min="0" name="durasi_menit" value="${l.durasi_menit ?? 30}"></div>
        <div class="field"><label>&nbsp;</label>${switchHtml('aktif', l.aktif !== false, 'Tampilkan / aktif')}</div>
      </div>
      <button class="btn btn-primary btn-block" type="submit">Simpan</button>
    </form>`);
  $('#form-layanan').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    await dbSave('layanan', {
      nama: String(f.get('nama')).trim(),
      jenis: f.get('jenis'),
      harga: Number(f.get('harga')) || 0,
      durasi_menit: Number(f.get('durasi_menit')) || 0,
      aktif: f.get('aktif') === 'on'
    }, l.id);
    closeModal(); toast('Layanan disimpan'); render();
  };
}

function formAddon(a = {}) {
  openModal(a.id ? 'Ubah Add-on' : 'Tambah Add-on', `
    <form id="form-addon">
      <div class="field"><label>Nama</label><input class="input" name="nama" required value="${esc(a.nama || '')}" placeholder="Semir Ban"></div>
      <div class="field"><label>Harga (Rp)</label><input class="input" type="number" min="0" name="harga" required value="${a.harga ?? ''}"></div>
      <div class="field">${switchHtml('aktif', a.aktif !== false, 'Aktif')}</div>
      <button class="btn btn-primary btn-block" type="submit">Simpan</button>
    </form>`);
  $('#form-addon').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    await dbSave('addon', { nama: String(f.get('nama')).trim(), harga: Number(f.get('harga')) || 0, aktif: f.get('aktif') === 'on' }, a.id);
    closeModal(); toast('Add-on disimpan'); render();
  };
}

// ================= KODE PROMO =================
VIEWS.promo = async () => {
  const list = (await dbList('promo')).filter((p) => matchQ(p.kode, p.deskripsi));
  const today = new Date(); today.setHours(0, 0, 0, 0);
  $('#view').innerHTML = `
    ${isAdmin() ? `<button class="btn btn-primary" style="margin:4px 0 14px" data-promo-new><i class="fa-solid fa-plus"></i> Buat Kode Promo</button>` : ''}
    ${list.length ? list.map((p) => {
      const expired = p.berlaku_sampai && new Date(p.berlaku_sampai + 'T23:59:59') < today;
      const habis = p.kuota > 0 && (p.terpakai || 0) >= p.kuota;
      const status = !p.aktif ? ['b-nonaktif', 'Nonaktif'] : expired ? ['b-belum', 'Kedaluwarsa'] : habis ? ['b-belum', 'Kuota habis'] : ['b-aktif', 'Aktif'];
      return `
      <div class="card fade-up" style="margin-bottom:12px">
        <div class="card-head" style="margin-bottom:8px">
          <span class="promo-code">${esc(p.kode)}</span>
          <span class="badge ${status[0]}">${status[1]}</span>
        </div>
        <div style="font-weight:800;font-size:15px">${promoLabel(p)}</div>
        <div style="font-size:13px;color:var(--muted);margin-top:4px">${esc(p.deskripsi || '')}</div>
        <div style="font-size:12.5px;color:var(--muted);margin-top:8px;display:flex;flex-wrap:wrap;gap:6px 14px">
          ${p.minimal ? `<span><i class="fa-solid fa-cart-shopping"></i> min. ${rupiah(p.minimal)}</span>` : ''}
          ${p.berlaku_sampai ? `<span><i class="fa-regular fa-calendar"></i> s/d ${fmtTglPendek(p.berlaku_sampai + 'T23:59:59')}</span>` : '<span><i class="fa-regular fa-calendar"></i> Tanpa batas</span>'}
          <span><i class="fa-solid fa-ticket"></i> ${p.terpakai || 0}${p.kuota ? ' / ' + p.kuota : ''} terpakai</span>
          ${p.tampil_landing ? `<span><i class="fa-solid fa-globe"></i> Tampil di landing</span>` : ''}
        </div>
        ${isAdmin() ? `<div class="list-row" style="padding:12px 0 0;border:none;margin-top:8px">
          <label class="toggle-sw" title="Aktifkan / nonaktifkan"><input type="checkbox" ${p.aktif ? 'checked' : ''} data-promo-toggle="${p.id}" data-val="${p.aktif ? '1' : '0'}"><span></span></label>
          <div class="actions">
            <button class="btn btn-ghost btn-icon" data-promo-edit="${p.id}" aria-label="Ubah"><i class="fa-solid fa-pen"></i></button>
            <button class="btn btn-danger btn-icon" data-promo-del="${p.id}" aria-label="Hapus"><i class="fa-solid fa-trash"></i></button>
          </div></div>` : ''}
      </div>`;
    }).join('') : emptyState('fa-ticket', 'Belum ada kode promo', 'Buat kode promo khusus cuci untuk menarik pelanggan.')}`;
  // Sakelar pada daftar promo: gunakan change, bukan click
  $$('[data-promo-toggle]').forEach((el) => el.addEventListener('change', async () => {
    await dbSave('promo', { aktif: el.checked }, el.dataset.promoToggle);
    toast(el.checked ? 'Promo diaktifkan' : 'Promo dinonaktifkan');
    render();
  }));
};

function formPromo(p = {}) {
  openModal(p.id ? 'Ubah Kode Promo' : 'Buat Kode Promo', `
    <form id="form-promo">
      <div class="row2">
        <div class="field"><label>Kode</label><input class="input" name="kode" required value="${esc(p.kode || '')}" placeholder="CUCIHEMAT" style="text-transform:uppercase;letter-spacing:1px;font-weight:800"></div>
        <div class="field"><label>Tipe</label>
          <select class="input" name="tipe">
            <option value="persen" ${p.tipe !== 'nominal' ? 'selected' : ''}>Persen (%)</option>
            <option value="nominal" ${p.tipe === 'nominal' ? 'selected' : ''}>Nominal (Rp)</option>
          </select></div>
      </div>
      <div class="field"><label>Deskripsi</label><input class="input" name="deskripsi" value="${esc(p.deskripsi || '')}" placeholder="Diskon 10% untuk semua paket cuci"></div>
      <div class="row2">
        <div class="field"><label>Nilai</label><input class="input" type="number" min="0" name="nilai" required value="${p.nilai ?? ''}"></div>
        <div class="field"><label>Minimal Belanja (Rp)</label><input class="input" type="number" min="0" name="minimal" value="${p.minimal ?? 0}"></div>
      </div>
      <div class="row2">
        <div class="field"><label>Berlaku Sampai</label><input class="input" type="date" name="berlaku_sampai" value="${p.berlaku_sampai || ''}"><span class="hint">Kosongkan jika tanpa batas</span></div>
        <div class="field"><label>Kuota Pemakaian</label><input class="input" type="number" min="0" name="kuota" value="${p.kuota ?? 0}"><span class="hint">0 = tanpa batas</span></div>
      </div>
      <div class="field">${switchHtml('aktif', p.aktif !== false, 'Promo aktif')}</div>
      <div class="field">${switchHtml('tampil_landing', !!p.tampil_landing, 'Tampilkan di landing page')}</div>
      <button class="btn btn-primary btn-block" type="submit">Simpan Promo</button>
    </form>`);
  $('#form-promo').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const kode = String(f.get('kode')).trim().toUpperCase().replace(/\s+/g, '');
    const semua = await dbList('promo');
    if (semua.some((x) => x.kode === kode && x.id !== p.id)) return toast('Kode promo sudah dipakai', true);
    await dbSave('promo', {
      kode,
      deskripsi: String(f.get('deskripsi') || '').trim(),
      tipe: f.get('tipe') === 'nominal' ? 'nominal' : 'persen',
      nilai: Number(f.get('nilai')) || 0,
      minimal: Number(f.get('minimal')) || 0,
      berlaku_sampai: String(f.get('berlaku_sampai') || ''),
      kuota: Number(f.get('kuota')) || 0,
      terpakai: p.terpakai || 0,
      aktif: f.get('aktif') === 'on',
      tampil_landing: f.get('tampil_landing') === 'on'
    }, p.id);
    closeModal(); toast('Kode promo disimpan'); render();
  };
}

// ================= PELANGGAN =================
VIEWS.pelanggan = async () => {
  const [pel, tx] = await Promise.all([dbList('pelanggan'), dbList('transaksi', 500)]);
  const list = pel.filter((p) => matchQ(p.plat_nomor, p.nama, p.no_hp));
  $('#view').innerHTML = `
    <div class="section-title" style="margin-top:4px"><h3>${list.length} pelanggan</h3></div>
    <div class="card">
      ${list.length ? list.map((p) => {
        const riwayat = tx.filter((t) => t.pelanggan_id === p.id);
        const total = riwayat.reduce((s, t) => s + (t.total || 0), 0);
        return `
        <div class="list-row">
          <div class="svc-thumb" style="width:44px;height:44px;border-radius:14px;font-size:16px"><i class="fa-solid ${p.jenis_kendaraan === 'mobil' ? 'fa-car' : 'fa-motorcycle'}"></i></div>
          <div class="info"><b>${esc(p.plat_nomor)} &middot; ${esc(p.nama || 'Tanpa nama')}</b>
            <small>${p.no_hp ? esc(p.no_hp) + ' &middot; ' : ''}${riwayat.length}x cuci &middot; ${rupiah(total)}</small></div>
          ${isAdmin() ? `<div class="actions"><button class="btn btn-danger btn-icon" data-pelanggan-del="${p.id}" aria-label="Hapus"><i class="fa-solid fa-trash"></i></button></div>` : ''}
        </div>`;
      }).join('') : emptyState('fa-users', 'Belum ada pelanggan', 'Pelanggan tersimpan otomatis saat transaksi dibuat.')}
    </div>`;
};

// ================= LAPORAN =================
VIEWS.laporan = async () => {
  const tx = await dbList('transaksi', 500);
  const now = new Date();
  const mulai = {
    hari: new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime(),
    minggu: now.getTime() - 7 * 86400000,
    bulan: new Date(now.getFullYear(), now.getMonth(), 1).getTime()
  }[laporanRange];
  const data = tx.filter((t) => t.ts >= mulai);
  const lunas = data.filter((t) => t.status_bayar === 'lunas');
  const omzet = sumLunas(data);
  const diskon = data.reduce((s, t) => s + (t.diskon || 0), 0);
  const perLayanan = {};
  data.forEach((t) => {
    const k = t.layanan_nama || '-';
    perLayanan[k] = perLayanan[k] || { jumlah: 0, total: 0 };
    perLayanan[k].jumlah++;
    perLayanan[k].total += t.total || 0;
  });
  const ranking = Object.entries(perLayanan).sort((a, b) => b[1].total - a[1].total);

  $('#view').innerHTML = `
    <div class="chips" style="margin-top:4px">
      ${[['hari', 'Hari Ini'], ['minggu', '7 Hari'], ['bulan', 'Bulan Ini']].map(([k, l]) =>
        `<button class="chip ${laporanRange === k ? 'on' : ''}" data-range="${k}">${l}</button>`).join('')}
    </div>
    <button class="btn btn-primary btn-block" style="margin-top:12px" data-cetak-laporan><i class="fa-solid fa-file-pdf"></i> Cetak / Simpan PDF</button>
    <div class="kpis" style="margin-top:12px">
      ${kpi('fa-car-side', 'ic-p', 'Kendaraan', data.length)}
      ${kpi('fa-wallet', 'ic-g', 'Pendapatan lunas', rupiah(omzet))}
      ${kpi('fa-tag', 'ic-o', 'Total diskon promo', rupiah(diskon))}
      ${kpi('fa-hourglass-half', 'ic-b', 'Belum lunas', data.length - lunas.length)}
    </div>
    <div class="section-title"><h3>Per Layanan</h3></div>
    <div class="card">
      ${ranking.length ? ranking.map(([nama, v]) => {
        const pct = omzet ? Math.round(v.total / omzet * 100) : 0;
        return `<div class="list-row" style="display:block">
          <div style="display:flex;justify-content:space-between;gap:10px"><b style="font-size:14.5px">${esc(nama)}</b><b style="color:var(--p2)">${rupiah(v.total)}</b></div>
          <small style="color:var(--muted)">${v.jumlah} kendaraan &middot; ${pct}% dari pendapatan</small>
          <div class="stat-bar"><span style="width:${pct}%"></span></div></div>`;
      }).join('') : emptyState('fa-chart-column', 'Belum ada data', 'Tidak ada transaksi pada periode ini.')}
    </div>`;
};

// ================= SLIDE LANDING (ADMIN) =================
VIEWS.slides = async () => {
  const list = (await dbList('slides')).sort((a, b) => (a.urutan || 0) - (b.urutan || 0));
  $('#view').innerHTML = `
    <button class="btn btn-primary" style="margin:4px 0 14px" data-slide-new><i class="fa-solid fa-plus"></i> Tambah Slide</button>
    <div class="card">
      ${list.length ? list.map((s) => `
        <div class="list-row" style="padding:14px 0">
          <div class="slide-admin" style="grid-template-columns:110px 1fr;flex:1;min-width:0">
            <div class="thumb">${s.gambar ? `<img src="${s.gambar}" alt="">` : '<i class="fa-regular fa-image"></i>'}</div>
            <div style="min-width:0">
              <b style="font-size:14.5px;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(s.judul)}</b>
              <small style="color:var(--muted)">Urutan ${s.urutan || 0} &middot; <span class="badge ${s.aktif ? 'b-aktif' : 'b-nonaktif'}" style="padding:2px 8px">${s.aktif ? 'Tampil' : 'Disembunyikan'}</span></small>
            </div>
          </div>
          <div class="actions" style="flex-direction:column;gap:8px;align-items:flex-end">
            <label class="toggle-sw" title="Tampilkan / sembunyikan"><input type="checkbox" ${s.aktif ? 'checked' : ''} data-slide-toggle="${s.id}" data-val="${s.aktif ? '1' : '0'}"><span></span></label>
            <div class="actions">
              <button class="btn btn-ghost btn-icon" data-slide-edit="${s.id}" aria-label="Ubah"><i class="fa-solid fa-pen"></i></button>
              <button class="btn btn-danger btn-icon" data-slide-del="${s.id}" aria-label="Hapus"><i class="fa-solid fa-trash"></i></button>
            </div>
          </div>
        </div>`).join('') : emptyState('fa-images', 'Belum ada slide', 'Tambahkan gambar promo untuk ditampilkan di halaman depan.')}
    </div>
    <p class="hint" style="margin-top:12px">Gambar disimpan di database dan dikompres otomatis. Gunakan gambar landscape (misal 1200 × 520 px) untuk hasil terbaik.</p>`;
  $$('[data-slide-toggle]').forEach((el) => el.addEventListener('change', async () => {
    await dbSave('slides', { aktif: el.checked }, el.dataset.slideToggle);
    toast(el.checked ? 'Slide ditampilkan' : 'Slide disembunyikan');
    render();
  }));
};

function formSlide(s = {}) {
  let gambar = s.gambar || '';
  openModal(s.id ? 'Ubah Slide' : 'Tambah Slide', `
    <form id="form-slide">
      <label class="upload big" style="margin-bottom:14px">
        <input type="file" accept="image/*" id="slide-file">
        <i class="fa-solid fa-cloud-arrow-up" style="font-size:24px"></i>
        <span id="slide-file-label">${gambar ? 'Ganti gambar dari perangkat' : 'Pilih gambar dari perangkat'}</span>
        <img class="preview ${gambar ? '' : 'hidden'}" id="slide-preview" src="${gambar}" alt="">
      </label>
      <div class="field"><label>Judul</label><input class="input" name="judul" required value="${esc(s.judul || '')}" placeholder="Cuci Kilat, Hasil Kinclong"></div>
      <div class="field"><label>Subjudul</label><input class="input" name="subjudul" value="${esc(s.subjudul || '')}" placeholder="Motor dan mobil bersih dalam hitungan menit"></div>
      <div class="row2">
        <div class="field"><label>Teks Tombol</label><input class="input" name="tombol_teks" value="${esc(s.tombol_teks || 'Lihat Layanan')}"></div>
        <div class="field"><label>Urutan</label><input class="input" type="number" min="1" name="urutan" value="${s.urutan || 1}"></div>
      </div>
      <div class="field"><label>Tombol mengarah ke</label>
        <select class="input" name="tujuan">
          ${[['layanan', 'Bagian Layanan'], ['promo', 'Bagian Promo'], ['tentang', 'Bagian Keunggulan'], ['kontak', 'Bagian Kontak']]
            .map(([v, l]) => `<option value="${v}" ${(s.tujuan || 'layanan') === v ? 'selected' : ''}>${l}</option>`).join('')}
        </select>
      </div>
      <div class="field">${switchHtml('aktif', s.aktif !== false, 'Tampilkan di landing page')}</div>
      <button class="btn btn-primary btn-block" type="submit"><i class="fa-solid fa-floppy-disk"></i> Simpan Slide</button>
    </form>`);

  $('#slide-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      toast('Mengompres gambar...');
      gambar = await compressImage(file, { maxW: 1400, quality: 0.8 });
      $('#slide-preview').src = gambar;
      $('#slide-preview').classList.remove('hidden');
      $('#slide-file-label').textContent = 'Gambar siap disimpan';
    } catch (err) {
      toast(err.message, true);
    }
  });

  $('#form-slide').onsubmit = async (e) => {
    e.preventDefault();
    if (!gambar) return toast('Pilih gambar slide terlebih dahulu', true);
    const f = new FormData(e.target);
    await dbSave('slides', {
      judul: String(f.get('judul')).trim(),
      subjudul: String(f.get('subjudul') || '').trim(),
      tombol_teks: String(f.get('tombol_teks') || 'Lihat Layanan').trim(),
      urutan: Number(f.get('urutan')) || 1,
      tujuan: String(f.get('tujuan') || 'layanan'),
      aktif: f.get('aktif') === 'on',
      gambar
    }, s.id);
    closeModal(); toast('Slide disimpan'); render();
  };
}

// ================= KASIR & AKUN (ADMIN) =================
VIEWS.karyawan = async () => {
  const list = (await dbList('karyawan')).filter((k) => matchQ(k.nama, k.username));
  $('#view').innerHTML = `
    <button class="btn btn-primary" style="margin:4px 0 14px" data-karyawan-new><i class="fa-solid fa-user-plus"></i> Tambah Kasir</button>
    <div class="card">
      ${list.length ? list.map((k) => `
        <div class="list-row">
          <div class="svc-thumb" style="width:44px;height:44px;border-radius:14px;font-size:16px"><i class="fa-solid fa-user"></i></div>
          <div class="info"><b>${esc(k.nama)}</b><small>@${esc(k.username)} &middot; <span class="badge ${k.aktif ? 'b-aktif' : 'b-nonaktif'}" style="padding:2px 8px">${k.aktif ? 'Aktif' : 'Nonaktif'}</span></small></div>
          <div class="actions">
            <label class="toggle-sw" title="Aktif / nonaktif"><input type="checkbox" ${k.aktif ? 'checked' : ''} data-karyawan-toggle="${k.id}" data-val="${k.aktif ? '1' : '0'}"><span></span></label>
            <button class="btn btn-danger btn-icon" data-karyawan-del="${k.id}" aria-label="Hapus"><i class="fa-solid fa-trash"></i></button>
          </div>
        </div>`).join('') : emptyState('fa-user-gear', 'Belum ada kasir', 'Tambahkan akun kasir agar tim Anda bisa login.')}
    </div>`;
  $$('[data-karyawan-toggle]').forEach((el) => el.addEventListener('change', async () => {
    await dbSave('karyawan', { aktif: el.checked }, el.dataset.karyawanToggle);
    toast(el.checked ? 'Kasir diaktifkan' : 'Kasir dinonaktifkan');
    render();
  }));
};

function formKaryawan() {
  openModal('Tambah Kasir', `
    <form id="form-kar">
      <div class="field"><label>Nama Lengkap</label><input class="input" name="nama" required></div>
      <div class="field"><label>Username</label><input class="input" name="username" required pattern="[a-zA-Z0-9_.]{3,}" title="Minimal 3 karakter: huruf, angka, titik, atau garis bawah"><span class="hint">Dipakai kasir untuk login</span></div>
      <div class="field"><label>Kata Sandi (min. 6 karakter)</label><input class="input" type="password" name="password" required minlength="6"></div>
      <button class="btn btn-primary btn-block" type="submit">Simpan Kasir</button>
    </form>`);
  $('#form-kar').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const username = String(f.get('username')).trim().toLowerCase();
    const pass = String(f.get('password'));
    const data = { nama: String(f.get('nama')).trim(), username, aktif: true };
    if (!PREVIEW) {
      const dup = (await dbList('karyawan')).some((k) => k.username === username);
      if (dup) return toast('Username sudah dipakai', true);
      // Kata sandi disimpan sebagai hash SHA-256 dengan salt acak, bukan teks biasa
      data.salt = randomSalt();
      data.passHash = await sha256(data.salt + pass);
    }
    await dbSave('karyawan', data);
    closeModal(); toast('Kasir ditambahkan'); render();
  };
}

// ================= PENGATURAN (ADMIN) =================
VIEWS.pengaturan = async () => {
  const s = settings || await getSettings();
  let logo = s.logo || '';
  $('#view').innerHTML = `
    ${PREVIEW ? `<div class="preview-note" style="margin:4px 0 14px"><b>Mode Preview.</b> Perubahan hanya tersimpan sementara dan hilang saat halaman dimuat ulang. Set IS_PREVIEW = false di js/config.js agar tersimpan ke Firebase.</div>` : ''}
    <div class="card" style="margin-top:4px">
      <div class="card-head"><div><h3>Logo Usaha</h3><small>Dari perangkat Anda. Tampil di login, sidebar, dan landing page.</small></div></div>
      <div class="logo-edit">
        <div class="lg" id="lg-preview">${logo ? `<img src="${logo}" alt="">` : '<i class="fa-solid fa-car-side"></i>'}</div>
        <div style="display:flex;flex-direction:column;gap:8px;flex:1">
          <label class="btn btn-soft btn-sm" style="cursor:pointer;align-self:flex-start"><i class="fa-solid fa-image"></i> Pilih Logo<input type="file" accept="image/*" id="logo-file" style="display:none"></label>
          <button class="btn btn-ghost btn-sm" id="logo-remove" style="align-self:flex-start"><i class="fa-solid fa-rotate-left"></i> Kembalikan ke default</button>
        </div>
      </div>
    </div>
    <div class="card">
      <div class="card-head"><div><h3>Informasi Usaha</h3><small>Nama usaha ikut berubah di seluruh aplikasi dan landing page</small></div></div>
      <form id="form-usaha">
        <div class="field"><label>Nama Usaha</label><input class="input" name="nama_usaha" required value="${esc(s.nama_usaha)}"></div>
        <div class="field"><label>Tagline</label><input class="input" name="tagline" value="${esc(s.tagline)}" placeholder="Cuci motor dan mobil jadi kinclong"></div>
        <div class="row2">
          <div class="field"><label>Telepon</label><input class="input" name="telepon" value="${esc(s.telepon)}" placeholder="0812xxxx"></div>
          <div class="field"><label>Jam Operasional</label><input class="input" name="jam_buka" value="${esc(s.jam_buka)}" placeholder="08:00 - 17:00"></div>
        </div>
        <div class="field"><label>Nomor WhatsApp Customer Service</label><input class="input" name="wa_cs" value="${esc(s.wa_cs || '')}" placeholder="0812xxxx"><span class="hint">Dipakai tombol chat di landing page. Kosongkan untuk memakai nomor telepon.</span></div>
        <div class="field"><label>Alamat</label><textarea class="input" name="alamat" rows="2">${esc(s.alamat)}</textarea></div>
        <button class="btn btn-primary" type="submit"><i class="fa-solid fa-floppy-disk"></i> Simpan Pengaturan</button>
      </form>
    </div>`;

  $('#logo-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      toast('Mengompres logo...');
      logo = await compressImage(file, { maxW: 512, quality: 0.85, maxChars: 380000, type: 'image/webp' });
      $('#lg-preview').innerHTML = `<img src="${logo}" alt="">`;
      await saveSettings({ logo });
      settings = { ...settings, logo };
      applyBrand(settings);
      toast('Logo diperbarui');
    } catch (err) {
      toast(err.message, true);
    }
  });
  $('#logo-remove').onclick = async () => {
    logo = '';
    await saveSettings({ logo: '' });
    settings = { ...settings, logo: '' };
    $('#lg-preview').innerHTML = '<i class="fa-solid fa-car-side"></i>';
    applyBrand(settings);
    toast('Logo dikembalikan ke default');
  };

  $('#form-usaha').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const data = {
      nama_usaha: String(f.get('nama_usaha')).trim() || 'CuciKu',
      tagline: String(f.get('tagline') || '').trim(),
      telepon: String(f.get('telepon') || '').trim(),
      jam_buka: String(f.get('jam_buka') || '').trim(),
      alamat: String(f.get('alamat') || '').trim(),
      wa_cs: String(f.get('wa_cs') || '').trim()
    };
    await saveSettings(data);
    settings = { ...settings, ...data };
    applyBrand(settings);
    toast('Pengaturan disimpan');
  };
};

// ================= BRANDING =================
function applyBrand(s) {
  if (!s) return;
  document.title = `${s.nama_usaha} - Aplikasi Kasir`;
  ['#sp-name', '#side-name', '#side-name2', '#mob-name', '#sb-name'].forEach((id) => {
    const el = $(id); if (el) el.textContent = s.nama_usaha;
  });
  const html = s.logo ? `<img src="${s.logo}" alt="Logo">` : '<i class="fa-solid fa-car-side"></i>';
  ['#sp-logo', '#side-logo', '#mob-logo', '#sb-logo'].forEach((id) => { const el = $(id); if (el) el.innerHTML = html; });
}

// ================= LOGIN UI =================
function showAlert(msg) {
  const box = $('#login-alert');
  box.innerHTML = `<i class="fa-solid fa-circle-exclamation"></i><span>${esc(msg)}</span>`;
  box.classList.remove('hidden');
}
const hideAlert = () => $('#login-alert').classList.add('hidden');

function setRole(role) {
  loginRole = role;
  $$('[data-role]').forEach((b) => b.classList.toggle('on', b.dataset.role === role));
  const admin = role === 'admin';
  $('#login-user-label').textContent = admin ? 'Email' : 'Username';
  $('#login-user').type = admin ? 'email' : 'text';
  $('#login-user').placeholder = admin ? 'admin@email.com' : 'username kasir';
  $('#login-user').autocomplete = admin ? 'email' : 'username';
  hideAlert();
}

function friendlyError(err) {
  const c = err?.code || '';
  if (['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found', 'auth/invalid-email'].includes(c)) return 'Email atau kata sandi salah';
  if (c === 'auth/too-many-requests') return 'Terlalu banyak percobaan. Coba lagi beberapa menit.';
  if (c === 'auth/network-request-failed') return 'Tidak ada koneksi internet. Periksa jaringan Anda.';
  if (c === 'permission-denied' || /insufficient permissions/i.test(err?.message || '')) return 'Akses database ditolak. Pastikan aturan Firestore sudah dipublikasikan.';
  return err?.message || 'Terjadi kesalahan. Coba lagi.';
}

$$('[data-role]').forEach((b) => b.addEventListener('click', () => setRole(b.dataset.role)));
$('#toggle-pass').addEventListener('click', (e) => {
  const input = $('#login-pass');
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  e.currentTarget.innerHTML = `<i class="fa-regular ${show ? 'fa-eye-slash' : 'fa-eye'}"></i>`;
});

$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const user = $('#login-user').value.trim();
  const pass = $('#login-pass').value;
  const btn = $('#login-btn');
  hideAlert();
  btn.disabled = true;
  btn.innerHTML = '<span class="spin" style="width:18px;height:18px;margin:0;border-width:2.5px;border-color:rgba(255,255,255,.4);border-top-color:#fff"></span> Memproses...';
  try {
    await logoutAll(); // bersihkan sesi lama sebelum login baru
    session = loginRole === 'admin' ? await loginAdmin(user, pass) : await loginKasir(user, pass);
    $('#login-pass').value = '';
    await enterApp();
    toast(`Selamat datang, ${session.nama}`);
  } catch (err) {
    console.error(err);
    showAlert(friendlyError(err));
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<i class="fa-solid fa-arrow-right-to-bracket"></i> Masuk';
  }
});

async function enterApp() {
  $('#auth').classList.add('hidden');
  $('#app').classList.remove('hidden');
  $('#top-date').textContent = fmtHari(Date.now());
  $$('[data-admin]').forEach((el) => el.classList.toggle('hidden', !isAdmin()));
  settings = await getSettings().catch(() => settings || { nama_usaha: 'CuciKu', logo: '' });
  applyBrand(settings);
  go('dashboard');
}

async function doLogout() {
  session = null;
  await logoutAll();
  $('#app').classList.add('hidden');
  $('#auth').classList.remove('hidden');
  $('#login-form').reset();
  setRole('admin');
  current = 'dashboard';
  toast('Anda telah keluar');
}

document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

// ================= BOOT =================
initInstall();
$('#side-year').textContent = new Date().getFullYear();
$('#preview-note').classList.toggle('hidden', !PREVIEW);

async function restoreSession() {
  if (PREVIEW) return null;
  const user = await new Promise((resolve) => {
    const off = onAuth((u) => { if (typeof off === 'function') off(); resolve(u); });
  });
  if (!user) return null;
  if (user.isAnonymous) { await logoutAll(); return null; } // sesi kasir tidak dipulihkan, login ulang
  const nama = await getAdminNama(user);
  if (!nama) { await logoutAll(); return null; }
  return { role: 'admin', nama };
}

withSplash($('#splash'), async () => {
  settings = await getSettings().catch(() => ({ nama_usaha: 'CuciKu', logo: '' }));
  applyBrand(settings);
  session = await restoreSession();
}).then(() => {
  if (session) enterApp();
  else $('#auth').classList.remove('hidden');
}).catch((e) => {
  console.error(e);
  $('#auth').classList.remove('hidden');
  showAlert('Gagal memuat aplikasi. Muat ulang halaman.');
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(console.error));
}

// ================= CETAK NOTA & LAPORAN =================
async function cetakNotaById(id) {
  const tx = (await dbList('transaksi', 500)).find((t) => t.id === id);
  if (!tx) return toast('Transaksi tidak ditemukan', true);
  openNotaPicker(tx, false);
}

// Pilih ukuran kertas lalu cetak nota. `lanjut` = true bila dipanggil setelah transaksi baru disimpan.
function openNotaPicker(tx, lanjut) {
  openModal('Cetak Nota', `
    <p class="hint" style="margin:-6px 0 14px">Pilih ukuran kertas printer kasir. Pilih "Simpan sebagai PDF" di dialog cetak jika tidak ada printer.</p>
    <div class="row2">
      <button class="btn btn-primary" data-size="58"><i class="fa-solid fa-receipt"></i> 58 mm</button>
      <button class="btn btn-primary" data-size="80"><i class="fa-solid fa-receipt"></i> 80 mm</button>
    </div>
    <button class="btn btn-ghost btn-block" style="margin-top:10px" data-skip>${lanjut ? 'Lewati, lihat antrean' : 'Tutup'}</button>`);
  $('#modal-body').onclick = async (e) => {
    const b = e.target.closest('[data-size]');
    if (b) {
      const s = settings || await getSettings();
      printHtml(notaHtml(tx, s, b.dataset.size));
      return;
    }
    if (e.target.closest('[data-skip]')) { if (lanjut) go('antrean'); else closeModal(); }
  };
}

async function cetakLaporan() {
  const tx = await dbList('transaksi', 500);
  const now = new Date();
  const mulai = {
    hari: new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime(),
    minggu: now.getTime() - 7 * 86400000,
    bulan: new Date(now.getFullYear(), now.getMonth(), 1).getTime()
  }[laporanRange];
  const data = tx.filter((t) => t.ts >= mulai).sort((a, b) => a.ts - b.ts);
  const lunas = data.filter((t) => t.status_bayar === 'lunas');
  const perLayanan = {};
  data.forEach((t) => {
    const k = t.layanan_nama || '-';
    perLayanan[k] = perLayanan[k] || { jumlah: 0, total: 0 };
    perLayanan[k].jumlah++;
    perLayanan[k].total += t.total || 0;
  });
  const ranking = Object.entries(perLayanan).sort((a, b) => b[1].total - a[1].total);
  const label = { hari: 'Hari ini', minggu: '7 hari terakhir', bulan: 'Bulan ini' }[laporanRange];
  const s = settings || await getSettings();
  printHtml(laporanHtml({
    s,
    label,
    totalKendaraan: data.length,
    omzet: sumLunas(data),
    diskon: data.reduce((sum, t) => sum + (t.diskon || 0), 0),
    belumLunas: data.length - lunas.length,
    ranking,
    rows: data
  }));
}
