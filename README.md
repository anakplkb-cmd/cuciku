# CuciKu - Landing Page & Aplikasi Kasir Cuci Motor & Mobil (PWA)

Proyek web statis (HTML, CSS, JavaScript modul) dengan Firebase Firestore dan Firebase Authentication.
Bisa di-install di Android dan iPhone sebagai aplikasi.

## Struktur
| File | Fungsi |
|---|---|
| `index.html` | Landing page publik (slide, promo, layanan, kontak) |
| `app.html` | Aplikasi admin & kasir (login, dashboard, transaksi, antrean) |
| `js/config.js` | **Konfigurasi**: `IS_PREVIEW` dan `firebaseConfig` |
| `js/db.js` | Data & autentikasi (Firestore / mode preview) |
| `js/common.js` | Utilitas: splash, toast, kompres gambar, tombol install |
| `js/app.js` | Logika aplikasi admin & kasir |
| `js/landing.js` | Logika landing page |
| `css/style.css` | Desain |
| `sw.js`, `manifest.json` | PWA (install & offline) |
| `firestore.rules` | Aturan keamanan database |

## 1. Atur Firebase
1. Buka https://console.firebase.google.com dan pilih project Anda.
2. **Firestore Database**: pastikan sudah dibuat.
3. **Authentication → Sign-in method**: aktifkan **Email/Password** dan **Anonymous**.
4. **Authentication → Settings → Authorized domains**: pastikan domain Vercel Anda ada di daftar.
5. **Firestore → Rules**: tempel isi `firestore.rules`, lalu **Publish**.

## 2. Isi konfigurasi
Buka **`js/config.js`** (bukan `index.html`):
- Tempel `firebaseConfig` dari **Project settings → Your apps → Web**.
- Ubah `IS_PREVIEW` menjadi `false`.

```js
export const IS_PREVIEW = false;
```

## 3. Akun admin pertama
1. **Authentication → Users → Add user**: isi email dan kata sandi admin. Salin **User UID**.
2. **Firestore → Data**: buat koleksi `admin`, lalu dokumen dengan **Document ID = UID** tadi. Tambahkan field `nama` (string).

Login admin: pilih tab **Admin** di `app.html`, lalu masukkan email dan kata sandi.

## 4. Akun kasir
Admin membuat kasir dari menu **Kasir & Akun**. Kasir login dengan tab **Kasir** memakai username dan kata sandi yang dibuat admin.

## 5. Upload ke GitHub
```bash
git init
git add .
git commit -m "CuciKu: landing page, dashboard, promo"
git branch -M main
git remote add origin https://github.com/USERNAME/NAMA-REPO.git
git push -u origin main
```
Jika repo lama sudah ada, cukup `git add . && git commit && git push`.

## 6. Deploy ke Vercel
- Import repo di https://vercel.com/new. Framework: **Other**, tanpa build command.
- Setiap `git push` akan otomatis men-deploy ulang.

## 7. Pasang di HP
- **Android (Chrome):** buka situs → menu ⋮ → **Install app**.
- **iPhone (Safari):** tombol Bagikan → **Tambah ke Layar Utama**.
- Tombol **Pasang Aplikasi** juga tersedia di landing page dan sidebar.

## Mengubah konten tanpa coding (admin)
- **Logo & nama usaha:** menu **Pengaturan**. Logo diunggah dari perangkat.
- **Slide landing page:** menu **Slide Landing**. Unggah gambar dari perangkat, atur urutan, dan sembunyikan bila perlu.
- **Kode promo:** menu **Promo**. Atur diskon persen atau nominal, minimal belanja, masa berlaku, kuota, dan tampil di landing.
- **Layanan & harga:** menu **Layanan**.

## Catatan keamanan
- Kata sandi kasir disimpan sebagai hash SHA-256 dengan salt. Daftar kasir (termasuk hash) bisa dibaca publik agar login kasir berfungsi. Untuk keamanan lebih tinggi, pindahkan validasi login kasir ke Cloud Function.
- Ukuran gambar dibatasi sekitar 1 MB per dokumen (batas Firestore). Gambar otomatis dikompres saat diunggah.
- Mode preview (`IS_PREVIEW = true`) memakai data memori dan tidak terhubung ke Firebase. Login demo: admin `admin@demo.com` / `admin123`, kasir `kasir` / `kasir123`.
