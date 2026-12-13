// Sugar Check! SQL Database Adapter (Supabase PostgreSQL + Fallback Lokal Terenkripsi)
// Mengelola penyimpanan untuk:
//   1. Login & Profil (`auth.users` + `public.profiles`)
//   2. Catatan Gula — Hari Ini & Riwayat (`public.sugar_logs`)
//   3. Tracker Aktivitas & Kalori (`public.activity_logs`)
// Tidak ada lagi penyimpanan Google Sheets/Excel dan tidak ada password teks polos (plain text).

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SugarCheckDB = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const DEFAULT_LIMITS = { remaja: 45, dewasa: 50, lansia: 35 };
  let cachedClient = null;
  let cachedConfigKey = '';

  function getRuntimeConfig() {
    const cfg = (typeof window !== 'undefined' && window.SUGAR_CHECK_SUPABASE_CONFIG) || {};
    const url = String(cfg.url || '').trim().replace(/\/+$/, '');
    const anonKey = String(cfg.anonKey || '').trim();
    const authRedirectTo = String(cfg.authRedirectTo || '').trim();
    return { url, anonKey, authRedirectTo };
  }

  function isConfigured() {
    const { url, anonKey } = getRuntimeConfig();
    if (!url || !anonKey) return false;
    if (url.includes('YOUR_PROJECT') || anonKey.includes('YOUR_ANON')) return false;
    return /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url) || /^https?:\/\//i.test(url);
  }

  function getClient() {
    if (!isConfigured()) return null;
    if (typeof window === 'undefined' || !window.supabase || typeof window.supabase.createClient !== 'function') {
      return null;
    }
    const cfg = getRuntimeConfig();
    const key = cfg.url + '::' + cfg.anonKey;
    if (cachedClient && cachedConfigKey === key) return cachedClient;
    cachedClient = window.supabase.createClient(cfg.url, cfg.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    });
    cachedConfigKey = key;
    return cachedClient;
  }

  // -----------------------------------------------------------------------
  // Pure-JS SHA-256 fallback (dipakai hanya bila crypto.subtle tidak tersedia,
  // misalnya saat membuka file:// lokal, agar password TETAP di-hash + salt)
  // -----------------------------------------------------------------------
  function sha256FallbackHex(ascii) {
    function rightRotate(value, amount) {
      return (value >>> amount) | (value << (32 - amount));
    }
    const maxWord = Math.pow(2, 32);
    const words = [];
    const utf8 = unescape(encodeURIComponent(String(ascii)));
    const bitLength = utf8.length * 8;
    const hash = [];
    const k = [];
    let primeCounter = 0;
    const isComposite = {};
    for (let candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (let i = 0; i < 313; i += candidate) isComposite[i] = candidate;
        hash[primeCounter] = (Math.pow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter++] = (Math.pow(candidate, 1 / 3) * maxWord) | 0;
      }
    }
    let msg = utf8 + '\x80';
    while ((msg.length % 64) - 56) msg += '\x00';
    for (let i = 0; i < msg.length; i++) {
      const j = msg.charCodeAt(i);
      words[i >> 2] |= j << ((3 - i) % 4) * 8;
    }
    words[words.length] = (bitLength / maxWord) | 0;
    words[words.length] = bitLength;
    for (let j = 0; j < words.length;) {
      const w = words.slice(j, (j += 16));
      const oldHash = hash.slice(0);
      for (let i = 0; i < 64; i++) {
        const w15 = w[i - 15];
        const w2 = w[i - 2];
        const a = hash[0];
        const e = hash[4];
        const temp1 = hash[7]
          + (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25))
          + ((e & hash[5]) ^ (~e & hash[6]))
          + k[i]
          + (w[i] = (i < 16) ? w[i] : (
            w[i - 16]
            + (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3))
            + w[i - 7]
            + (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))
          ) | 0);
        const temp2 = (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22))
          + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash.unshift((temp1 + temp2) | 0);
        hash[4] = (hash[4] + temp1) | 0;
        hash.pop();
      }
      for (let i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
    }
    let result = '';
    for (let i = 0; i < 8; i++) {
      for (let j = 3; j + 1; j--) {
        const b = (hash[i] >> (j * 8)) & 255;
        result += (b < 16 ? '0' : '') + b.toString(16);
      }
    }
    return result;
  }

  function generateSalt(bytesLen = 12) {
    try {
      if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
        const buf = new Uint8Array(bytesLen);
        crypto.getRandomValues(buf);
        return Array.from(buf).map(b => b.toString(16).padStart(2, '0')).join('');
      }
    } catch (_) {}
    let out = '';
    for (let i = 0; i < bytesLen * 2; i++) {
      out += Math.floor(Math.random() * 16).toString(16);
    }
    return out;
  }

  async function sha256Hex(text) {
    try {
      if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
        const encoded = new TextEncoder().encode(String(text));
        const digest = await crypto.subtle.digest('SHA-256', encoded);
        return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
      }
    } catch (_) {}
    return sha256FallbackHex(text);
  }

  async function hashPassword(password, existingSalt = '') {
    const salt = existingSalt || generateSalt(12);
    // Stretched salted SHA-256 untuk mode fallback lokal tanpa plain-text
    let digest = `${salt}:${String(password)}`;
    for (let i = 0; i < 12; i++) {
      digest = await sha256Hex(`${salt}:${digest}`);
    }
    return `sc_sha256$${salt}$${digest}`;
  }

  async function verifyPassword(password, storedHash) {
    const raw = String(storedHash || '');
    if (!raw) return false;
    if (raw.startsWith('sc_sha256$')) {
      const parts = raw.split('$');
      if (parts.length !== 3) return false;
      const computed = await hashPassword(password, parts[1]);
      return computed === raw;
    }
    return false;
  }

  // -----------------------------------------------------------------------
  // Helper pemetaan data aplikasi <-> kolom SQL
  // -----------------------------------------------------------------------
  function mapAgeGroup(ageGroupRaw, dob) {
    const g = String(ageGroupRaw || '').toLowerCase();
    if (g.includes('lansia')) return 'lansia';
    if (g.includes('dewasa')) return 'dewasa';
    if (g.includes('remaja')) return 'remaja';
    const birthYear = Number(String(dob || '2006-01-01').slice(0, 4)) || 2006;
    const age = Math.max(10, new Date().getFullYear() - birthYear);
    if (age >= 50) return 'lansia';
    if (age >= 21) return 'dewasa';
    return 'remaja';
  }

  function evaluateCalorieBalance(kaloriMasuk, kaloriTerbakar) {
    const masuk = Math.max(0, Math.round(Number(kaloriMasuk) || 0));
    const terbakar = Math.max(0, Math.round(Number(kaloriTerbakar) || 0));
    const selisih = masuk - terbakar;
    let balanceStatus = 'Seimbang';
    if (selisih > 300) balanceStatus = 'Surplus Tinggi';
    else if (selisih < 0) balanceStatus = 'Defisit';
    return {
      calories_in_kcal: masuk,
      calories_out_kcal: terbakar,
      calorie_diff_kcal: selisih,
      balance_status: balanceStatus
    };
  }

  function getLocalDateKey(dateObj = new Date()) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function buildProfileRow(userId, userObj, profileQuiz) {
    const dob = /^\d{4}-\d{2}-\d{2}$/.test(String(userObj.birthday || '')) ? userObj.birthday : '2006-01-01';
    const ageGroup = mapAgeGroup(profileQuiz && profileQuiz.ageGroup, dob);
    const limit = Number(profileQuiz && profileQuiz.dailyLimit) || DEFAULT_LIMITS[ageGroup] || 50;
    const cleanUsername = String(userObj.handle || userObj.email || 'user')
      .toLowerCase()
      .replace(/^@+/, '')
      .replace(/[^a-z0-9._]/g, '')
      .slice(0, 32) || ('user_' + String(userId).slice(0, 6));

    return {
      id: userId,
      username: cleanUsername,
      email: String(userObj.email || '').trim().toLowerCase(),
      full_name: String(userObj.name || '').trim() || cleanUsername,
      phone: String(userObj.phone || '-').trim() || '-',
      birthday: dob,
      gender: userObj.gender === 'P' ? 'P' : 'L',
      photo_url: userObj.photoUrl || null,
      age_group: ageGroup,
      activity_level: (profileQuiz && profileQuiz.activity) || 'cukup',
      goal: (profileQuiz && profileQuiz.goal) || 'umum',
      daily_sugar_limit_g: limit,
      weight_kg: Number.isFinite(Number(userObj.weight_kg)) && Number(userObj.weight_kg) > 0 ? Number(userObj.weight_kg) : null,
      height_cm: Number.isFinite(Number(userObj.height_cm)) && Number(userObj.height_cm) > 0 ? Number(userObj.height_cm) : null,
      health_status: userObj.health_status || 'standar',
      sync_source: userObj.sync_source || 'manual',
      account_status: 'Aktif'
    };
  }

  function buildSugarLogRow(userId, entry, dateKey) {
    return {
      user_id: userId,
      client_log_id: String(entry.logId || Date.now()),
      log_date: dateKey || getLocalDateKey(),
      log_time: String(entry.time || '00:00').slice(0, 10),
      product_id: entry.productId ? String(entry.productId) : null,
      item_name: String(entry.name || 'Item'),
      brand: String(entry.brand || (entry.isManualEntry ? 'Catatan Manual' : 'Produk Kemasan')),
      category: String(entry.category || 'Minuman Kemasan'),
      serving_size: String(entry.size || '1 Kemasan'),
      sugar_per_pack_g: Math.max(0, Number(entry.sugarPerPack ?? entry.sugarPerServing ?? 0) || 0),
      natural_sugar_g: Math.max(0, Number(entry.naturalSugar) || 0),
      added_sugar_g: Math.max(0, Number(entry.addedSugar ?? entry.sugarPerPack ?? 0) || 0),
      servings_per_pack: Math.max(0.1, Number(entry.servingsPerPack) || 1),
      sugar_per_serving_g: Math.max(0, Number(entry.sugarPerServing ?? entry.sugarPerPack ?? 0) || 0),
      calories_kcal: Math.max(0, Math.round(Number(entry.calories) || 0)),
      fat_g: Math.max(0, Number(entry.fat) || 0),
      sat_fat_g: Math.max(0, Number(entry.satFat) || 0),
      carbs_g: Math.max(0, Number(entry.carbs) || 0),
      protein_g: Math.max(0, Number(entry.protein) || 0),
      sodium_mg: Math.max(0, Number(entry.sodium) || 0),
      is_manual_entry: Boolean(entry.isManualEntry),
      color_bg: entry.colorBg || '#F6F0E0',
      color_accent: entry.colorAccent || '#221A16',
      bottle_type: entry.bottleType || 'bottle',
      image_url: entry.imageUrl || null
    };
  }

  function mapSugarLogRowToEntry(row) {
    const numericId = Number(row.client_log_id);
    return {
      logId: Number.isFinite(numericId) ? numericId : row.client_log_id,
      productId: row.product_id || null,
      isManualEntry: Boolean(row.is_manual_entry),
      name: row.item_name || 'Item',
      brand: row.brand || 'Produk Kemasan',
      category: row.category || 'Minuman Kemasan',
      size: row.serving_size || '1 Kemasan',
      sugarPerPack: Number(row.sugar_per_pack_g) || 0,
      naturalSugar: Number(row.natural_sugar_g) || 0,
      addedSugar: Number(row.added_sugar_g) || 0,
      servingsPerPack: Number(row.servings_per_pack) || 1,
      sugarPerServing: Number(row.sugar_per_serving_g) || Number(row.sugar_per_pack_g) || 0,
      calories: Number(row.calories_kcal) || 0,
      fat: Number(row.fat_g) || 0,
      satFat: Number(row.sat_fat_g) || 0,
      carbs: Number(row.carbs_g) || 0,
      protein: Number(row.protein_g) || 0,
      sodium: Number(row.sodium_mg) || 0,
      colorBg: row.color_bg || '#F6F0E0',
      colorAccent: row.color_accent || '#221A16',
      bottleType: row.bottle_type || 'bottle',
      imageUrl: row.image_url || null,
      time: row.log_time || '00:00'
    };
  }

  function buildActivityLogRow(userId, userObj, dateKey) {
    const walkSteps = Math.max(0, Math.round(Number(userObj.walk_steps) || 0));
    const runSteps = Math.max(0, Math.round(Number(userObj.run_steps) || 0));
    const standMin = Math.max(0, Math.round(Number(userObj.stand_minutes) || 0));
    const weightKg = Number(userObj.weight_kg) > 0 ? Number(userObj.weight_kg) : null;
    const heightCm = Number(userObj.height_cm) > 0 ? Number(userObj.height_cm) : null;
    const wFactor = Math.min(1.6, Math.max(0.75, (weightKg || 60) / 60));
    const calOut = Number(userObj.calories_out_kcal) > 0
      ? Math.round(Number(userObj.calories_out_kcal))
      : Math.round(((walkSteps * 0.04) + (runSteps * 0.08) + (standMin * 1.2)) * wFactor);
    const calBase = Math.max(0, Math.round(Number(userObj.calories_base_kcal) || 0));
    const calIn = Math.max(0, Math.round(Number(userObj.calories_in_kcal) || calBase));
    const bal = evaluateCalorieBalance(calIn, calOut);
    const intensity = runSteps >= 2000 ? 'Tinggi' : (walkSteps >= 4000 ? 'Sedang' : 'Ringan');

    return {
      user_id: userId,
      log_date: dateKey || getLocalDateKey(),
      walk_steps: walkSteps,
      run_steps: runSteps,
      stand_minutes: standMin,
      calories_base_kcal: calBase,
      calories_in_kcal: bal.calories_in_kcal,
      calories_out_kcal: bal.calories_out_kcal,
      calorie_diff_kcal: bal.calorie_diff_kcal,
      balance_status: bal.balance_status,
      intensity,
      activity_summary: `Jalan ${walkSteps} lkh • Lari ${runSteps} lkh • Aktif ${standMin} mnt`,
      sync_source: userObj.sync_source || 'manual',
      health_status: userObj.health_status || 'standar',
      weight_kg: weightKg,
      height_cm: heightCm
    };
  }

  async function getActiveAuthUser() {
    const client = getClient();
    if (!client) return null;
    try {
      const { data, error } = await client.auth.getUser();
      if (error || !data || !data.user) return null;
      return data.user;
    } catch (_) {
      return null;
    }
  }

  // -----------------------------------------------------------------------
  // OPERASI SQL: AUTH, PROFIL, CATATAN GULA, TRACKER AKTIVITAS
  // -----------------------------------------------------------------------
  async function fetchAllUserData(authUser) {
    const client = getClient();
    if (!client || !authUser) return null;

    const uid = authUser.id;
    const todayKey = getLocalDateKey();

    const [profileRes, sugarRes, activityRes, chatRes] = await Promise.all([
      client.from('profiles').select('*').eq('id', uid).maybeSingle(),
      client.from('sugar_logs').select('*').eq('user_id', uid).order('log_date', { ascending: false }).order('created_at', { ascending: false }).limit(500),
      client.from('activity_logs').select('*').eq('user_id', uid).order('log_date', { ascending: false }).limit(14),
      client.from('chat_history').select('messages, archive').eq('user_id', uid).maybeSingle().then(r => r, () => ({ data: null }))
    ]);

    let activities = Array.isArray(activityRes.data) ? activityRes.data : [];
    let profile = profileRes.data || null;
    if (!profile) {
      // Pengguna baru dari Google OAuth atau login perdana setelah verifikasi email:
      // pulihkan seluruh biodata & aktivitas awal dari user_metadata agar tidak hilang
      const meta = authUser.user_metadata || {};
      const email = authUser.email || '';
      const rawSlug = (meta.username || email.split('@')[0] || 'user').toLowerCase().replace(/[^a-z0-9._]/g, '').slice(0, 20) || 'user';
      const initUserInput = {
        name: meta.full_name || meta.name || rawSlug,
        handle: '@' + rawSlug,
        email,
        phone: meta.phone || '-',
        birthday: meta.birthday || '2006-01-01',
        gender: meta.gender === 'P' ? 'P' : 'L',
        photoUrl: meta.avatar_url || null,
        weight_kg: meta.weight_kg ?? null,
        height_cm: meta.height_cm ?? null,
        health_status: meta.health_status || 'standar',
        sync_source: meta.sync_source || 'manual',
        calories_base_kcal: Number(meta.calories_base_kcal) || 0,
        calories_in_kcal: Number(meta.calories_in_kcal) || 0,
        calories_out_kcal: Number(meta.calories_out_kcal) || 0,
        walk_steps: Number(meta.walk_steps) || 0,
        run_steps: Number(meta.run_steps) || 0,
        stand_minutes: Number(meta.stand_minutes) || 0
      };
      const initQuiz = {
        ageGroup: meta.age_group || 'remaja',
        activity: meta.activity_level || 'cukup',
        goal: meta.goal || 'umum',
        dailyLimit: Number(meta.daily_sugar_limit_g) || 50
      };
      let initProfile = buildProfileRow(uid, initUserInput, initQuiz);

      let ins = await client.from('profiles').upsert(initProfile, { onConflict: 'id' }).select('*').single();
      if (ins.error && (ins.error.code === '23505' || /username/i.test(String(ins.error.message || '')))) {
        // Cegah gagal simpan bila prefix username bentrok dengan akun lain
        const uniqueUsername = `${initProfile.username.slice(0, 24)}_${String(uid).replace(/-/g, '').slice(0, 6)}`;
        initProfile = { ...initProfile, username: uniqueUsername };
        ins = await client.from('profiles').upsert(initProfile, { onConflict: 'id' }).select('*').single();
      }
      profile = ins.data || initProfile;

      const hasInitialActivityMeta = Boolean(
        initUserInput.walk_steps || initUserInput.run_steps || initUserInput.stand_minutes ||
        initUserInput.calories_base_kcal || initUserInput.calories_out_kcal ||
        initUserInput.weight_kg || initUserInput.height_cm
      );
      if (activities.length === 0 && hasInitialActivityMeta) {
        const initActRow = buildActivityLogRow(uid, initUserInput, todayKey);
        const actIns = await client.from('activity_logs').upsert(initActRow, { onConflict: 'user_id,log_date' }).select('*').single();
        if (actIns && actIns.data) {
          activities = [actIns.data];
        }
      }
    }

    const dailyHistory = {};
    if (Array.isArray(sugarRes.data)) {
      for (const row of sugarRes.data) {
        const dk = String(row.log_date || todayKey).slice(0, 10);
        if (!dailyHistory[dk]) dailyHistory[dk] = [];
        dailyHistory[dk].push(mapSugarLogRowToEntry(row));
      }
    }

    const todayAct = activities.find(a => String(a.log_date).slice(0, 10) === todayKey) || activities[0] || null;

    const userObj = {
      id: uid,
      name: profile.full_name || profile.username || 'Pengguna',
      handle: '@' + String(profile.username || 'user').replace(/^@+/, ''),
      email: profile.email || authUser.email || '',
      phone: profile.phone || '-',
      birthday: profile.birthday || '2006-01-01',
      gender: profile.gender === 'P' ? 'P' : 'L',
      photoUrl: profile.photo_url || null,
      weight_kg: profile.weight_kg !== null && profile.weight_kg !== undefined ? Number(profile.weight_kg) : (todayAct?.weight_kg ?? null),
      height_cm: profile.height_cm !== null && profile.height_cm !== undefined ? Number(profile.height_cm) : (todayAct?.height_cm ?? null),
      health_status: todayAct?.health_status || profile.health_status || 'standar',
      calories_base_kcal: Number(todayAct?.calories_base_kcal) || 0,
      calories_in_kcal: Number(todayAct?.calories_in_kcal) || 0,
      calories_out_kcal: Number(todayAct?.calories_out_kcal) || 0,
      walk_steps: Number(todayAct?.walk_steps) || 0,
      run_steps: Number(todayAct?.run_steps) || 0,
      stand_minutes: Number(todayAct?.stand_minutes) || 0,
      sync_source: todayAct?.sync_source || profile.sync_source || 'manual',
      last_synced_at: todayAct?.updated_at || profile.updated_at || null,
      tracker_tokens: {}
    };

    const profileQuiz = {
      ageGroup: profile.age_group || 'remaja',
      activity: profile.activity_level || 'cukup',
      goal: profile.goal || 'umum',
      dailyLimit: Number(profile.daily_sugar_limit_g) || 50
    };

    const chatMessages = (chatRes && chatRes.data && Array.isArray(chatRes.data.messages)) ? chatRes.data.messages : [];
    const chatArchive = (chatRes && chatRes.data && Array.isArray(chatRes.data.archive)) ? chatRes.data.archive : [];

    return { userObj, profileQuiz, dailyHistory, chatMessages, chatArchive };
  }

  async function signUp(userObj, password, profileQuiz) {
    const client = getClient();
    if (!client) return { ok: false, mode: 'local-fallback' };
    const email = String(userObj.email || '').trim().toLowerCase();
    const cleanUsername = String(userObj.handle || '').toLowerCase().replace(/^@+/, '');

    const dob = /^\d{4}-\d{2}-\d{2}$/.test(String(userObj.birthday || '')) ? userObj.birthday : '2006-01-01';
    const ageGroup = mapAgeGroup(profileQuiz && profileQuiz.ageGroup, dob);
    const dailyLimit = Number(profileQuiz && profileQuiz.dailyLimit) || DEFAULT_LIMITS[ageGroup] || 50;

    const { data, error } = await client.auth.signUp({
      email,
      password,
      options: {
        data: {
          username: cleanUsername,
          full_name: userObj.name || cleanUsername,
          phone: userObj.phone || '-',
          birthday: dob,
          gender: userObj.gender === 'P' ? 'P' : 'L',
          age_group: ageGroup,
          activity_level: (profileQuiz && profileQuiz.activity) || 'cukup',
          goal: (profileQuiz && profileQuiz.goal) || 'umum',
          daily_sugar_limit_g: dailyLimit,
          weight_kg: Number.isFinite(Number(userObj.weight_kg)) && Number(userObj.weight_kg) > 0 ? Number(userObj.weight_kg) : null,
          height_cm: Number.isFinite(Number(userObj.height_cm)) && Number(userObj.height_cm) > 0 ? Number(userObj.height_cm) : null,
          health_status: userObj.health_status || 'standar',
          sync_source: userObj.sync_source || 'manual',
          calories_base_kcal: Math.max(0, Math.round(Number(userObj.calories_base_kcal) || 0)),
          calories_in_kcal: Math.max(0, Math.round(Number(userObj.calories_in_kcal) || 0)),
          calories_out_kcal: Math.max(0, Math.round(Number(userObj.calories_out_kcal) || 0)),
          walk_steps: Math.max(0, Math.round(Number(userObj.walk_steps) || 0)),
          run_steps: Math.max(0, Math.round(Number(userObj.run_steps) || 0)),
          stand_minutes: Math.max(0, Math.round(Number(userObj.stand_minutes) || 0))
        }
      }
    });
    if (error) return { ok: false, mode: 'supabase', error: error.message };

    const authUser = data && data.user;
    const hasSession = Boolean(data && data.session);
    if (authUser && hasSession) {
      const profileRow = buildProfileRow(authUser.id, userObj, profileQuiz);
      const { error: profErr } = await client.from('profiles').upsert(profileRow, { onConflict: 'id' });
      if (profErr) {
        return { ok: false, mode: 'supabase', error: 'Akun dibuat, namun gagal menyimpan profil SQL: ' + profErr.message };
      }
      const actRow = buildActivityLogRow(authUser.id, userObj, getLocalDateKey());
      const { error: actErr } = await client.from('activity_logs').upsert(actRow, { onConflict: 'user_id,log_date' });
      if (actErr) {
        return { ok: false, mode: 'supabase', error: 'Profil tersimpan, namun gagal menyimpan aktivitas SQL: ' + actErr.message };
      }
      return {
        ok: true,
        mode: 'supabase',
        needsEmailConfirm: false,
        userObj: { ...userObj, id: authUser.id }
      };
    }

    return {
      ok: true,
      mode: 'supabase',
      needsEmailConfirm: true,
      message: 'Pendaftaran berhasil! Cek kotak masuk email kamu untuk verifikasi akun sebelum login.'
    };
  }

  async function signIn(identifier, password) {
    const client = getClient();
    if (!client) return { ok: false, mode: 'local-fallback' };

    let loginEmail = String(identifier || '').trim().toLowerCase();
    if (!loginEmail.includes('@')) {
      try {
        const rpcRes = await client.rpc('resolve_login_email', { p_username: loginEmail });
        if (rpcRes && !rpcRes.error && rpcRes.data) {
          loginEmail = String(rpcRes.data).trim().toLowerCase();
        } else {
          return {
            ok: false,
            mode: 'supabase',
            error: 'Username tidak ditemukan. Coba masuk menggunakan alamat Email terdaftar.'
          };
        }
      } catch (_) {
        return {
          ok: false,
          mode: 'supabase',
          error: 'Silakan masukkan alamat Email yang terdaftar.'
        };
      }
    }

    const { data, error } = await client.auth.signInWithPassword({ email: loginEmail, password });
    if (error || !data || !data.user) {
      return {
        ok: false,
        mode: 'supabase',
        error: error ? error.message : 'Email atau password salah.'
      };
    }

    const bundle = await fetchAllUserData(data.user);
    return { ok: true, mode: 'supabase', ...bundle };
  }

  async function signInWithGoogle() {
    const client = getClient();
    if (!client) return { ok: false, mode: 'local-fallback' };
    const cfg = getRuntimeConfig();
    const redirectTo = cfg.authRedirectTo || (typeof window !== 'undefined' ? window.location.origin + window.location.pathname : undefined);
    const { data, error } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: redirectTo ? { redirectTo } : undefined
    });
    if (error) return { ok: false, mode: 'supabase', error: error.message };
    return { ok: true, mode: 'supabase', data };
  }

  async function restoreSession() {
    const client = getClient();
    if (!client) return { ok: false, mode: 'local-fallback' };
    try {
      const { data, error } = await client.auth.getSession();
      if (error || !data || !data.session || !data.session.user) {
        return { ok: false, mode: 'supabase', authenticated: false };
      }
      const bundle = await fetchAllUserData(data.session.user);
      return { ok: true, mode: 'supabase', authenticated: true, ...bundle };
    } catch (err) {
      return { ok: false, mode: 'supabase', error: String(err.message || err) };
    }
  }

  async function signOut() {
    const client = getClient();
    if (!client) return { ok: true, mode: 'local-fallback' };
    try {
      await client.auth.signOut();
      return { ok: true, mode: 'supabase' };
    } catch (err) {
      return { ok: false, mode: 'supabase', error: String(err.message || err) };
    }
  }

  async function saveProfile(userObj, profileQuiz) {
    if (!userObj || !userObj.handle || userObj.handle === '@tamu') return { ok: false, skipped: true };
    const client = getClient();
    if (!client) return { ok: true, mode: 'local-fallback' };
    const authUser = await getActiveAuthUser();
    if (!authUser) return { ok: false, mode: 'supabase', error: 'Belum login SQL' };
    const row = buildProfileRow(authUser.id, userObj, profileQuiz);
    const { error } = await client.from('profiles').upsert(row, { onConflict: 'id' });
    return error ? { ok: false, mode: 'supabase', error: error.message } : { ok: true, mode: 'supabase' };
  }

  async function insertSugarLog(userObj, entry, dateKey) {
    if (!userObj || !userObj.handle || userObj.handle === '@tamu' || !entry) return { ok: false, skipped: true };
    const client = getClient();
    if (!client) return { ok: true, mode: 'local-fallback' };
    const authUser = await getActiveAuthUser();
    if (!authUser) return { ok: false, mode: 'supabase', error: 'Belum login SQL' };
    const row = buildSugarLogRow(authUser.id, entry, dateKey);
    const { error } = await client.from('sugar_logs').upsert(row, { onConflict: 'user_id,client_log_id' });
    return error ? { ok: false, mode: 'supabase', error: error.message } : { ok: true, mode: 'supabase' };
  }

  async function deleteSugarLog(dateKey, logId) {
    const client = getClient();
    if (!client) return { ok: true, mode: 'local-fallback' };
    const authUser = await getActiveAuthUser();
    if (!authUser) return { ok: false, mode: 'supabase', error: 'Belum login SQL' };
    const { error } = await client
      .from('sugar_logs')
      .delete()
      .eq('user_id', authUser.id)
      .eq('client_log_id', String(logId));
    return error ? { ok: false, mode: 'supabase', error: error.message } : { ok: true, mode: 'supabase' };
  }

  async function resetDaySugarLogs(dateKey) {
    const client = getClient();
    if (!client) return { ok: true, mode: 'local-fallback' };
    const authUser = await getActiveAuthUser();
    if (!authUser) return { ok: false, mode: 'supabase', error: 'Belum login SQL' };
    const { error } = await client
      .from('sugar_logs')
      .delete()
      .eq('user_id', authUser.id)
      .eq('log_date', dateKey || getLocalDateKey());
    return error ? { ok: false, mode: 'supabase', error: error.message } : { ok: true, mode: 'supabase' };
  }

  async function upsertActivityLog(userObj, dateKey) {
    if (!userObj || !userObj.handle || userObj.handle === '@tamu') return { ok: false, skipped: true };
    const client = getClient();
    if (!client) return { ok: true, mode: 'local-fallback' };
    const authUser = await getActiveAuthUser();
    if (!authUser) return { ok: false, mode: 'supabase', error: 'Belum login SQL' };
    const row = buildActivityLogRow(authUser.id, userObj, dateKey);
    const { error } = await client.from('activity_logs').upsert(row, { onConflict: 'user_id,log_date' });
    return error ? { ok: false, mode: 'supabase', error: error.message } : { ok: true, mode: 'supabase' };
  }

  async function saveChatState(userObj, chatMessages, chatArchive) {
    if (!userObj || !userObj.handle || userObj.handle === '@tamu') return { ok: false, skipped: true };
    const client = getClient();
    if (!client) return { ok: true, mode: 'local-fallback' };
    const authUser = await getActiveAuthUser();
    if (!authUser) return { ok: false, mode: 'supabase', error: 'Belum login SQL' };
    const row = {
      user_id: authUser.id,
      messages: Array.isArray(chatMessages) ? chatMessages : [],
      archive: Array.isArray(chatArchive) ? chatArchive : []
    };
    const { error } = await client.from('chat_history').upsert(row, { onConflict: 'user_id' });
    return error ? { ok: false, mode: 'supabase', error: error.message } : { ok: true, mode: 'supabase' };
  }

  return {
    isConfigured,
    getClient,
    hashPassword,
    verifyPassword,
    evaluateCalorieBalance,
    buildProfileRow,
    buildSugarLogRow,
    mapSugarLogRowToEntry,
    buildActivityLogRow,
    signUp,
    signIn,
    signInWithGoogle,
    restoreSession,
    signOut,
    saveProfile,
    insertSugarLog,
    deleteSugarLog,
    resetDaySugarLogs,
    upsertActivityLog,
    saveChatState
  };
}));
