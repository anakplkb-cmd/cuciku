// ================= KONFIGURASI =================
// Ubah IS_PREVIEW menjadi false SAAT DEPLOY agar terhubung ke Firebase.
export const IS_PREVIEW = true;

// Tempel firebaseConfig dari Firebase Console (Project settings → Your apps → Web)
export const firebaseConfig = {
  apiKey: "API_KEY_ANDA",
  authDomain: "PROJECT_ID.firebaseapp.com",
  projectId: "PROJECT_ID",
  storageBucket: "PROJECT_ID.appspot.com",
  messagingSenderId: "SENDER_ID",
  appId: "APP_ID"
};

export const NAMA_DEFAULT = "CuciKu";
