// ================= CETAK NOTA (58 / 80 MM) & LAPORAN (PDF) =================
import { esc, rupiah, fmtTgl, fmtHari } from './common.js';

// Mencetak HTML lewat iframe tersembunyi. Di perangkat untuk "Simpan sebagai PDF" pilih itu di dialog cetak.
export function printHtml(html) {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  document.body.appendChild(frame);
  const w = frame.contentWindow;
  w.document.open();
  w.document.write(html);
  w.document.close();
  setTimeout(() => {
    w.focus();
    w.print();
    setTimeout(() => frame.remove(), 2500);
  }, 400);
}

const STATUS_NOTA = { antre: 'Antre', dicuci: 'Sedang dicuci', selesai: 'Selesai' };

export function notaHtml(tx, s, size = '58') {
  const w = size === '80' ? 80 : 58;
  const small = w === 58;
  const fs = small ? 10 : 12;
  const no = String(tx.id || '').slice(-6).toUpperCase();
  const addon = (tx.addon || []).map((a) =>
    `<div class="r"><span>+ ${esc(a.nama)}</span><span>${rupiah(a.harga)}</span></div>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>Nota ${no}</title><style>
@page{size:${w}mm auto;margin:0}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${w}mm;background:#fff}
body{padding:${small ? '3mm' : '4mm 5mm'};font-family:'Courier New',Courier,monospace;font-size:${fs}px;color:#000;line-height:1.35}
.c{text-align:center}.b{font-weight:700}.big{font-size:${fs + 3}px}.small{font-size:${fs - 1}px}
.r{display:flex;justify-content:space-between;gap:8px}
.l{border-top:1px dashed #000;margin:${small ? '5px 0' : '8px 0'}}
.logo{display:block;margin:0 auto 4px;max-width:${small ? '16mm' : '22mm'};max-height:16mm}
</style></head><body>
${s.logo ? `<img class="logo" src="${s.logo}" alt="">` : ''}
<div class="c b big">${esc(s.nama_usaha)}</div>
${s.tagline ? `<div class="c small">${esc(s.tagline)}</div>` : ''}
${s.alamat ? `<div class="c small">${esc(s.alamat)}</div>` : ''}
${s.telepon ? `<div class="c small">Telp: ${esc(s.telepon)}</div>` : ''}
<div class="l"></div>
<div class="r small"><span>No: ${no}</span><span>${fmtTgl(tx.ts)}</span></div>
<div class="r small"><span>Kasir: ${esc(tx.kasir_nama || '-')}</span></div>
<div class="l"></div>
<div class="b">${esc(tx.plat_nomor)}</div>
${tx.pelanggan_nama && tx.pelanggan_nama !== '-' ? `<div class="small">${esc(tx.pelanggan_nama)}</div>` : ''}
<div class="l"></div>
<div class="r"><span>${esc(tx.layanan_nama)}</span><span>${rupiah(tx.harga)}</span></div>
${addon}
<div class="l"></div>
${tx.diskon ? `<div class="r"><span>Subtotal</span><span>${rupiah(tx.subtotal ?? (tx.total + tx.diskon))}</span></div>
<div class="r"><span>Diskon ${esc(tx.promo_kode || '')}</span><span>- ${rupiah(tx.diskon)}</span></div>` : ''}
<div class="r b big"><span>TOTAL</span><span>${rupiah(tx.total)}</span></div>
<div class="r small"><span>Pembayaran</span><span>${tx.status_bayar === 'lunas' ? 'LUNAS' : 'BELUM BAYAR'}</span></div>
<div class="r small"><span>Status cuci</span><span>${STATUS_NOTA[tx.status_cuci] || '-'}</span></div>
<div class="l"></div>
<div class="c small">Terima kasih sudah mencuci di ${esc(s.nama_usaha)}</div>
${s.jam_buka ? `<div class="c small">Jam buka: ${esc(s.jam_buka)}</div>` : ''}
</body></html>`;
}

export function laporanHtml({ s, label, totalKendaraan, omzet, diskon, belumLunas, ranking, rows }) {
  const layananRows = ranking.map(([nama, v]) =>
    `<tr><td>${esc(nama)}</td><td>${v.jumlah}</td><td class="r">${rupiah(v.total)}</td></tr>`).join('') || '<tr><td colspan="3">Tidak ada data</td></tr>';
  const detailRows = rows.map((t, i) =>
    `<tr><td>${i + 1}</td><td>${fmtTgl(t.ts)}</td><td>${esc(t.plat_nomor)}</td><td>${esc(t.layanan_nama)}</td><td>${esc(t.promo_kode || '-')}</td><td class="r">${rupiah(t.total)}</td><td>${t.status_bayar === 'lunas' ? 'Lunas' : 'Belum'}</td></tr>`).join('')
    || '<tr><td colspan="7">Tidak ada transaksi pada periode ini</td></tr>';
  return `<!doctype html><html><head><meta charset="utf-8"><title>Laporan ${esc(label)}</title><style>
@page{size:A4;margin:14mm}
body{font-family:Arial,Helvetica,sans-serif;color:#1B1B2F;font-size:12px;margin:0}
.head{display:flex;align-items:center;gap:14px;border-bottom:3px solid #6D4AFF;padding-bottom:10px;margin-bottom:16px}
.logo{width:56px;height:56px;object-fit:contain}
h1{font-size:19px;margin:0}
.muted{color:#7A8097;font-size:11px;margin-top:2px}
.kpis{display:flex;gap:10px;margin-bottom:6px}
.kpi{flex:1;border:1px solid #E9EBF3;border-radius:8px;padding:10px 12px}
.kpi small{display:block;color:#7A8097;font-size:10px;font-weight:700}
.kpi b{font-size:15px}
h2{font-size:13px;margin:18px 0 6px;color:#4B2BD9}
table{width:100%;border-collapse:collapse}
th,td{border-bottom:1px solid #E9EBF3;padding:6px;text-align:left;font-size:11px}
th{background:#F4F5FA;font-weight:700}
.r{text-align:right}
.foot{margin-top:20px;font-size:10px;color:#7A8097;text-align:right}
</style></head><body>
<div class="head">
  ${s.logo ? `<img class="logo" src="${s.logo}" alt="">` : ''}
  <div><h1>${esc(s.nama_usaha)}</h1><div class="muted">Laporan Pendapatan &middot; ${esc(label)}</div>${s.alamat ? `<div class="muted">${esc(s.alamat)}</div>` : ''}</div>
</div>
<div class="kpis">
  <div class="kpi"><small>KENDARAAN</small><b>${totalKendaraan}</b></div>
  <div class="kpi"><small>PENDAPATAN LUNAS</small><b>${rupiah(omzet)}</b></div>
  <div class="kpi"><small>TOTAL DISKON PROMO</small><b>${rupiah(diskon)}</b></div>
  <div class="kpi"><small>BELUM LUNAS</small><b>${belumLunas}</b></div>
</div>
<h2>Per Layanan</h2>
<table><thead><tr><th>Layanan</th><th>Jumlah</th><th class="r">Total</th></tr></thead><tbody>${layananRows}</tbody></table>
<h2>Rincian Transaksi</h2>
<table><thead><tr><th>No</th><th>Tanggal</th><th>Plat</th><th>Layanan</th><th>Promo</th><th class="r">Total</th><th>Bayar</th></tr></thead><tbody>${detailRows}</tbody></table>
<div class="foot">Dicetak ${esc(fmtHari(Date.now()))}</div>
</body></html>`;
}
