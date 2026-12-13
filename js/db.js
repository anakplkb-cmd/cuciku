// ================= LAPISAN DATA & AUTENTIKASI =================
import { IS_PREVIEW, firebaseConfig, NAMA_DEFAULT } from './config.js';
import { uid } from './common.js';

export const PREVIEW = IS_PREVIEW;
let auth = null, fdb = null;
if (!IS_PREVIEW) {
  firebase.initializeApp(firebaseConfig);
  auth = firebase.auth();
  fdb = firebase.firestore();
}

export const onAuth = (cb) => (auth ? auth.onAuthStateChanged(cb) : cb(null));

// ---------- Mode preview: data di memori ----------
const mem = { karyawan: {}, layanan: {}, addon: {}, pelanggan: {}, transaksi: {}, promo: {}, slides: {}, pengaturan: {} };

const bannerSvg = (judul, sub, c1, c2) => 'data:image/svg+xml;utf8,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="520" viewBox="0 0 1200 520">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>
  <rect width="1200" height="520" fill="url(#g)"/>
  <circle cx="1020" cy="110" r="190" fill="rgba(255,255,255,.12)"/><circle cx="1120" cy="430" r="120" fill="rgba(255,255,255,.1)"/>
  <text x="80" y="240" font-family="Arial,sans-serif" font-size="74" font-weight="700" fill="#fff">${judul}</text>
  <text x="80" y="312" font-family="Arial,sans-serif" font-size="34" fill="#fff" opacity=".92">${sub}</text></svg>`);

function seedPreview() {
  mem.layanan = {
    l1: { nama: 'Cuci Motor Standar', jenis: 'motor', harga: 20000, durasi_menit: 30, aktif: true, ts: 1 },
    l2: { nama: 'Cuci Motor Premium', jenis: 'motor', harga: 35000, durasi_menit: 45, aktif: true, ts: 2 },
    l3: { nama: 'Cuci Mobil Standar', jenis: 'mobil', harga: 50000, durasi_menit: 60, aktif: true, ts: 3 },
    l4: { nama: 'Cuci Mobil Premium', jenis: 'mobil', harga: 95000, durasi_menit: 90, aktif: true, ts: 4 }
  };
  mem.addon = {
    a1: { nama: 'Semir Ban', harga: 10000, aktif: true, ts: 1 },
    a2: { nama: 'Vacuum Interior', harga: 15000, aktif: true, ts: 2 }
  };
  mem.karyawan = { k1: { username: 'kasir', nama: 'Kasir Demo', aktif: true, ts: 1 } };
  mem.promo = {
    p1: { kode: 'CUCIHEMAT', tipe: 'persen', nilai: 10, minimal: 0, berlaku_sampai: '', kuota: 0, terpakai: 0, aktif: true, tampil_landing: true, deskripsi: 'Diskon 10% untuk semua paket cuci', ts: 1 }
  };
  mem.slides = {
    s1: { judul: 'Cuci Kilat, Hasil Kinclong', subjudul: 'Motor dan mobil bersih dalam hitungan menit', gambar: bannerSvg('Cuci Kilat', 'Motor dan mobil bersih, hasil kinclong', '#6D4AFF', '#4B2BD9'), tombol_teks: 'Lihat Layanan', aktif: true, urutan: 1, ts: 1 },
    s2: { judul: 'Promo Akhir Pekan', subjudul: 'Pakai kode CUCIHEMAT dan dapatkan diskon 10%', gambar: bannerSvg('Promo Akhir Pekan', 'Pakai kode CUCIHEMAT, diskon 10%', '#FF6B1A', '#E4530A'), tombol_teks: 'Lihat Promo', aktif: true, urutan: 2, ts: 2 }
  };
  mem.pengaturan = {
    usaha: { nama_usaha: NAMA_DEFAULT, tagline: 'Cuci motor dan mobil jadi kinclong', alamat: 'Jl. Contoh No. 1, Kota Anda', jam_buka: '08:00 - 17:00', telepon: '0812-0000-0000', logo: '' }
  };
}
if (IS_PREVIEW) seedPreview();

// ---------- Operasi data ----------
export async function dbList(col, limit = 0) {
  if (IS_PREVIEW) {
    const arr = Object.entries(mem[col] || {}).map(([id, v]) => ({ id, ...v }));
    arr.sort((a, b) => (b.ts || 0) - (a.ts || 0));
    return limit ? arr.slice(0, limit) : arr;
  }
  let q = fdb.collection(col);
  if (col === 'transaksi') q = q.orderBy('ts', 'desc').limit(limit || 500);
  const snap = await q.get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function dbSave(col, data, id) {
  const payload = { ...data };
  delete payload.id;
  if (IS_PREVIEW) {
    const nid = id || uid();
    const prev = mem[col][nid] || {};
    mem[col][nid] = { ...prev, ...payload, ts: payload.ts ?? prev.ts ?? Date.now() };
    return nid;
  }
  if (id) { await fdb.collection(col).doc(id).set(payload, { merge: true }); return id; }
  const ref = await fdb.collection(col).add({ ...payload, ts: payload.ts ?? Date.now() });
  return ref.id;
}

export async function dbDelete(col, id) {
  if (IS_PREVIEW) { delete mem[col][id]; return; }
  await fdb.collection(col).doc(id).delete();
}

export async function getSettings() {
  const def = { nama_usaha: NAMA_DEFAULT, tagline: '', alamat: '', jam_buka: '', telepon: '', wa_cs: '', logo: '' };
  if (IS_PREVIEW) return { ...def, ...(mem.pengaturan.usaha || {}) };
  const d = await fdb.collection('pengaturan').doc('usaha').get();
  return { ...def, ...(d.exists ? d.data() : {}) };
}

export async function saveSettings(data) {
  if (IS_PREVIEW) { mem.pengaturan.usaha = { ...(mem.pengaturan.usaha || {}), ...data }; return; }
  await fdb.collection('pengaturan').doc('usaha').set(data, { merge: true });
}

// ---------- Keamanan kata sandi kasir ----------
export async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export function randomSalt() {
  const a = new Uint8Array(12);
  crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// ---------- Autentikasi ----------
// Admin: Firebase Authentication (email & password), harus punya dokumen admin/{uid}.
export async function loginAdmin(email, pass) {
  if (IS_PREVIEW) {
    if (email === 'admin@demo.com' && pass === 'admin123') return { role: 'admin', nama: 'Admin Demo' };
    throw new Error('Email atau kata sandi salah');
  }
  const cred = await auth.signInWithEmailAndPassword(email, pass);
  const adm = await fdb.collection('admin').doc(cred.user.uid).get();
  if (!adm.exists) { await auth.signOut(); throw new Error('Akun ini belum terdaftar sebagai admin'); }
  return { role: 'admin', nama: adm.data().nama || email };
}

// Kasir: username & kata sandi dicocokkan dengan koleksi karyawan, lalu sesi anonim untuk Firestore.
export async function loginKasir(username, pass) {
  if (IS_PREVIEW) {
    if (username === 'kasir' && pass === 'kasir123') return { role: 'kasir', nama: 'Kasir Demo' };
    throw new Error('Username atau kata sandi salah');
  }
  const snap = await fdb.collection('karyawan').where('username', '==', username).where('aktif', '==', true).limit(1).get();
  if (snap.empty) throw new Error('Username atau kata sandi salah');
  const k = snap.docs[0].data();
  if ((await sha256(k.salt + pass)) !== k.passHash) throw new Error('Username atau kata sandi salah');
  await auth.signInAnonymously();
  return { role: 'kasir', nama: k.nama, karyawanId: snap.docs[0].id };
}

export async function getAdminNama(u) {
  if (IS_PREVIEW) return null;
  const d = await fdb.collection('admin').doc(u.uid).get();
  return d.exists ? (d.data().nama || u.email) : null;
}

export async function logoutAll() {
  if (!IS_PREVIEW && auth && auth.currentUser) await auth.signOut();
}

export async function signOutIfAny() {
  if (!IS_PREVIEW && auth && auth.currentUser) await auth.signOut();
}
