-- =========================================================================
-- Sugar Check! — Skema Database SQL (PostgreSQL / Supabase)
-- Fitur: Login & Profil, Catatan Gula — Hari Ini, Tracker Aktivitas & Kalori
-- Keamanan: Row Level Security (RLS) ketat per user_id (auth.uid())
-- =========================================================================
-- Cara pakai:
-- 1. Buat proyek gratis di https://supabase.com
-- 2. Buka menu "SQL Editor" -> "New query"
-- 3. Salin seluruh isi file ini lalu klik "Run"
-- 4. Buka "Project Settings -> API", salin Project URL & anon public key
--    ke file `supabase-config.js`
-- =========================================================================

-- 0. Fungsi helper untuk memperbarui kolom updated_at otomatis
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- =========================================================================
-- 1. TABEL PROFIL & LOGIN (terhubung ke auth.users milik Supabase Auth)
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL DEFAULT '',
  phone TEXT DEFAULT '-',
  birthday DATE DEFAULT DATE '2006-01-01',
  gender TEXT NOT NULL DEFAULT 'L' CHECK (gender IN ('L', 'P')),
  photo_url TEXT,
  age_group TEXT NOT NULL DEFAULT 'remaja' CHECK (age_group IN ('remaja', 'dewasa', 'lansia')),
  activity_level TEXT NOT NULL DEFAULT 'cukup',
  goal TEXT NOT NULL DEFAULT 'umum',
  daily_sugar_limit_g NUMERIC(6,2) NOT NULL DEFAULT 50 CHECK (daily_sugar_limit_g > 0),
  weight_kg NUMERIC(5,1) CHECK (weight_kg IS NULL OR weight_kg > 0),
  height_cm NUMERIC(5,1) CHECK (height_cm IS NULL OR height_cm > 0),
  health_status TEXT NOT NULL DEFAULT 'standar',
  sync_source TEXT NOT NULL DEFAULT 'manual',
  account_status TEXT NOT NULL DEFAULT 'Aktif',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profiles_username ON public.profiles (LOWER(username));

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- =========================================================================
-- 2. TABEL CATATAN GULA — HARI INI & RIWAYAT HARIAN
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.sugar_logs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  client_log_id TEXT NOT NULL,
  log_date DATE NOT NULL DEFAULT CURRENT_DATE,
  log_time TEXT NOT NULL DEFAULT '00:00',
  product_id TEXT,
  item_name TEXT NOT NULL,
  brand TEXT NOT NULL DEFAULT 'Produk Kemasan',
  category TEXT NOT NULL DEFAULT 'Minuman Kemasan',
  serving_size TEXT NOT NULL DEFAULT '1 Kemasan',
  sugar_per_pack_g NUMERIC(7,2) NOT NULL DEFAULT 0 CHECK (sugar_per_pack_g >= 0),
  natural_sugar_g NUMERIC(7,2) NOT NULL DEFAULT 0 CHECK (natural_sugar_g >= 0),
  added_sugar_g NUMERIC(7,2) NOT NULL DEFAULT 0 CHECK (added_sugar_g >= 0),
  servings_per_pack NUMERIC(5,2) NOT NULL DEFAULT 1 CHECK (servings_per_pack > 0),
  sugar_per_serving_g NUMERIC(7,2) NOT NULL DEFAULT 0 CHECK (sugar_per_serving_g >= 0),
  calories_kcal INTEGER NOT NULL DEFAULT 0 CHECK (calories_kcal >= 0),
  fat_g NUMERIC(6,2) NOT NULL DEFAULT 0,
  sat_fat_g NUMERIC(6,2) NOT NULL DEFAULT 0,
  carbs_g NUMERIC(6,2) NOT NULL DEFAULT 0,
  protein_g NUMERIC(6,2) NOT NULL DEFAULT 0,
  sodium_mg NUMERIC(7,2) NOT NULL DEFAULT 0,
  is_manual_entry BOOLEAN NOT NULL DEFAULT FALSE,
  color_bg TEXT DEFAULT '#F6F0E0',
  color_accent TEXT DEFAULT '#221A16',
  bottle_type TEXT DEFAULT 'bottle',
  image_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_sugar_logs_user_client UNIQUE (user_id, client_log_id)
);

CREATE INDEX IF NOT EXISTS idx_sugar_logs_user_date
  ON public.sugar_logs (user_id, log_date DESC, created_at DESC);

-- =========================================================================
-- 3. TABEL TRACKER AKTIVITAS & KALORI HARIAN (1 baris unik per user/tanggal)
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.activity_logs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  log_date DATE NOT NULL DEFAULT CURRENT_DATE,
  walk_steps INTEGER NOT NULL DEFAULT 0 CHECK (walk_steps >= 0),
  run_steps INTEGER NOT NULL DEFAULT 0 CHECK (run_steps >= 0),
  stand_minutes INTEGER NOT NULL DEFAULT 0 CHECK (stand_minutes >= 0),
  calories_base_kcal INTEGER NOT NULL DEFAULT 0 CHECK (calories_base_kcal >= 0),
  calories_in_kcal INTEGER NOT NULL DEFAULT 0 CHECK (calories_in_kcal >= 0),
  calories_out_kcal INTEGER NOT NULL DEFAULT 0 CHECK (calories_out_kcal >= 0),
  calorie_diff_kcal INTEGER NOT NULL DEFAULT 0,
  balance_status TEXT NOT NULL DEFAULT 'Seimbang',
  intensity TEXT NOT NULL DEFAULT 'Ringan',
  activity_summary TEXT NOT NULL DEFAULT '',
  sync_source TEXT NOT NULL DEFAULT 'manual',
  health_status TEXT NOT NULL DEFAULT 'standar',
  weight_kg NUMERIC(5,1) CHECK (weight_kg IS NULL OR weight_kg > 0),
  height_cm NUMERIC(5,1) CHECK (height_cm IS NULL OR height_cm > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_activity_logs_user_date UNIQUE (user_id, log_date)
);

CREATE INDEX IF NOT EXISTS idx_activity_logs_user_date
  ON public.activity_logs (user_id, log_date DESC);

DROP TRIGGER IF EXISTS trg_activity_logs_updated_at ON public.activity_logs;
CREATE TRIGGER trg_activity_logs_updated_at
  BEFORE UPDATE ON public.activity_logs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- =========================================================================
-- 3B. TABEL RIWAYAT CHAT GULU AI (1 baris per user_id)
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.chat_history (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  messages JSONB NOT NULL DEFAULT '[]'::jsonb,
  archive JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_chat_history_updated_at ON public.chat_history;
CREATE TRIGGER trg_chat_history_updated_at
  BEFORE UPDATE ON public.chat_history
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- =========================================================================
-- 4. ROW LEVEL SECURITY (RLS) — MENCEGAH KEBOCORAN DATA ANTAR PENGGUNA
-- =========================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sugar_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_history ENABLE ROW LEVEL SECURITY;

-- Kebijakan tabel profiles
DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
CREATE POLICY "profiles_select_own" ON public.profiles
  FOR SELECT USING (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_insert_own" ON public.profiles
  FOR INSERT WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_delete_own" ON public.profiles;
CREATE POLICY "profiles_delete_own" ON public.profiles
  FOR DELETE USING (auth.uid() = id);

-- Kebijakan tabel sugar_logs
DROP POLICY IF EXISTS "sugar_logs_select_own" ON public.sugar_logs;
CREATE POLICY "sugar_logs_select_own" ON public.sugar_logs
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "sugar_logs_insert_own" ON public.sugar_logs;
CREATE POLICY "sugar_logs_insert_own" ON public.sugar_logs
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "sugar_logs_update_own" ON public.sugar_logs;
CREATE POLICY "sugar_logs_update_own" ON public.sugar_logs
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "sugar_logs_delete_own" ON public.sugar_logs;
CREATE POLICY "sugar_logs_delete_own" ON public.sugar_logs
  FOR DELETE USING (auth.uid() = user_id);

-- Kebijakan tabel activity_logs
DROP POLICY IF EXISTS "activity_logs_select_own" ON public.activity_logs;
CREATE POLICY "activity_logs_select_own" ON public.activity_logs
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "activity_logs_insert_own" ON public.activity_logs;
CREATE POLICY "activity_logs_insert_own" ON public.activity_logs
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "activity_logs_update_own" ON public.activity_logs;
CREATE POLICY "activity_logs_update_own" ON public.activity_logs
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "activity_logs_delete_own" ON public.activity_logs;
CREATE POLICY "activity_logs_delete_own" ON public.activity_logs
  FOR DELETE USING (auth.uid() = user_id);

-- Kebijakan tabel chat_history
DROP POLICY IF EXISTS "chat_history_select_own" ON public.chat_history;
CREATE POLICY "chat_history_select_own" ON public.chat_history
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "chat_history_insert_own" ON public.chat_history;
CREATE POLICY "chat_history_insert_own" ON public.chat_history
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "chat_history_update_own" ON public.chat_history;
CREATE POLICY "chat_history_update_own" ON public.chat_history
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "chat_history_delete_own" ON public.chat_history;
CREATE POLICY "chat_history_delete_own" ON public.chat_history
  FOR DELETE USING (auth.uid() = user_id);

-- =========================================================================
-- 5. VIEW RINGKASAN HARIAN (menghormati RLS pengguna aktif)
--    Menggabungkan seluruh tanggal unik dari sugar_logs & activity_logs
--    agar hari yang hanya memiliki catatan aktivitas tidak terlewat.
-- =========================================================================
CREATE OR REPLACE VIEW public.daily_user_summary
WITH (security_invoker = true)
AS
WITH user_dates AS (
  SELECT user_id, log_date FROM public.sugar_logs
  UNION
  SELECT user_id, log_date FROM public.activity_logs
),
sugar_agg AS (
  SELECT
    user_id,
    log_date,
    SUM(sugar_per_pack_g) AS total_sugar_g,
    COUNT(*) AS item_count
  FROM public.sugar_logs
  GROUP BY user_id, log_date
)
SELECT
  p.id AS user_id,
  p.username,
  p.full_name,
  p.age_group,
  p.daily_sugar_limit_g,
  COALESCE(ud.log_date, CURRENT_DATE) AS log_date,
  COALESCE(s.total_sugar_g, 0) AS total_sugar_g,
  GREATEST(p.daily_sugar_limit_g - COALESCE(s.total_sugar_g, 0), 0) AS remaining_sugar_g,
  COALESCE(s.item_count, 0) AS sugar_item_count,
  COALESCE(a.walk_steps, 0) AS walk_steps,
  COALESCE(a.run_steps, 0) AS run_steps,
  COALESCE(a.stand_minutes, 0) AS stand_minutes,
  COALESCE(a.calories_in_kcal, 0) AS calories_in_kcal,
  COALESCE(a.calories_out_kcal, 0) AS calories_out_kcal,
  COALESCE(a.calorie_diff_kcal, 0) AS calorie_diff_kcal,
  COALESCE(a.balance_status, 'Seimbang') AS balance_status
FROM public.profiles p
LEFT JOIN user_dates ud
  ON ud.user_id = p.id
LEFT JOIN sugar_agg s
  ON s.user_id = p.id AND s.log_date = ud.log_date
LEFT JOIN public.activity_logs a
  ON a.user_id = p.id AND a.log_date = ud.log_date;

-- =========================================================================
-- 6. RPC OPSIONAL: Login menggunakan Username (selain Email)
--    Hanya mengembalikan email yang cocok secara persis tanpa mengekspos tabel profiles.
-- =========================================================================
CREATE OR REPLACE FUNCTION public.resolve_login_email(p_username TEXT)
RETURNS TEXT
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT email
  FROM public.profiles
  WHERE LOWER(username) = LOWER(REGEXP_REPLACE(TRIM(COALESCE(p_username, '')), '^@+', ''))
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.resolve_login_email(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_login_email(TEXT) TO anon, authenticated;
