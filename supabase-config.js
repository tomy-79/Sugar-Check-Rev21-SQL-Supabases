// Konfigurasi Supabase SQL untuk Sugar Check!
// Aman untuk di-commit ke GitHub Pages karena hanya berisi Project URL & Anon Public Key.
// Keamanan data antar-pengguna dijaga penuh oleh Row Level Security (RLS) di database/schema.sql.
// JANGAN PERNAH menaruh `service_role` key atau `GEMINI_API_KEY` di file ini!

window.SUGAR_CHECK_SUPABASE_CONFIG = {
  // Contoh: 'https://abcdefghijklmno.supabase.co'
  url: 'https://gqfuauergulswszrapqw.supabase.co',
  // Salin "anon public" key dari Supabase Dashboard -> Project Settings -> API
  anonKey: 'sb_publishable_h5jfd6TRUmETQ3WvUundEg_ddaPAVOQ',
  // Opsional: URL redirect setelah Google OAuth (kosongkan agar otomatis mengikuti domain aktif)
  authRedirectTo: ''
};
