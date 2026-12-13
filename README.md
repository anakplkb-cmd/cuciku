# CuciKu - Aplikasi Pencucian Motor & Mobil (PWA Android)

Aplikasi web statis (HTML/CSS/JS) dengan database Firebase Firestore. Bisa di-install di Android sebagai aplikasi.

## Fitur
- **Admin:** login Firebase Auth (email & password). Kelola layanan, add-on, kasir, pengaturan, dan laporan.
- **Kasir:** login username & password. Buat transaksi, atur antrean (Antre → Dicuci → Selesai), catat pembayaran.
- **Pelanggan:** tersimpan otomatis berdasarkan plat nomor, dengan riwayat cuci.

## 1. Siapkan Firebase
1. Buat project di https://console.firebase.google.com
2. **Firestore Database** → Create database (mode production).
3. **Authentication** → Sign-in method, aktifkan **Email/Password** dan **Anonymous**.
4. **Authentication → Settings → Authorized domains**, tambahkan domain Vercel Anda (misalnya `nama-proyek.vercel.app`).
5. **Project settings → Your apps → Web**, salin objek `firebaseConfig`.
6. Buka `index.html`, tempel `firebaseConfig` ke bagian KONFIGURASI, lalu ubah:
   ```js
   const IS_PREVIEW = false;
   ```

## 2. Buat akun admin pertama
1. **Authentication → Users → Add user**, isi email dan password admin. Salin **User UID**-nya.
2. **Firestore → Start collection**, ID koleksi `admin`, ID dokumen = UID tadi, tambahkan field `nama` (string).

## 3. Pasang aturan keamanan
Firestore → **Rules**, tempel isi `firestore.rules`, lalu **Publish**.

## 4. Upload ke GitHub
```bash
cd cuci-motor-app
git init
git add .
git commit -m "Initial commit: CuciKu PWA"
git branch -M main
git remote add origin https://github.com/USERNAME/cuci-motor.git
git push -u origin main
```

## 5. Deploy ke Vercel
1. https://vercel.com/new → **Import** repo GitHub tadi.
2. Framework Preset: **Other**. Build Command dan Output Directory dikosongkan (biarkan default).
3. **Deploy**. Vercel memberi URL HTTPS, yang wajib untuk PWA.

## 6. Pasang di Android
1. Buka URL Vercel di **Google Chrome** Android.
2. Menu (⋮) → **Install app** / **Tambahkan ke layar utama**.

## Catatan
- Sesi login tidak disimpan di browser. Setelah halaman dimuat ulang, admin login ulang, dan kasir login ulang.
- Untuk produksi yang lebih ketat, validasi login kasir sebaiknya dipindah ke Cloud Function agar hash password tidak terbaca publik.
- Mode preview (`IS_PREVIEW = true`) memakai data memori dan tidak terhubung ke Firebase. Login demo: `admin@demo.com` / `admin123`, `kasir` / `kasir123`.
