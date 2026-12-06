/* ============================================================
   sow — 資料層（唯一要換的地方）
   ------------------------------------------------------------
   這一支檔案把「資料從哪來」抽象掉。UI 只呼叫 SowStore.*，
   完全不知道背後是 localStorage 還是 Supabase。
   ------------------------------------------------------------
   目前狀態：純前端模式（localStorage）。清除瀏覽資料會遺失。
   接 Supabase：把下方 SUPABASE 區塊的 url / key 填好即可，
   UI 不用動一行。
   ============================================================ */
const SowStore = (() => {
  /* ---------- ① 後端設定：想接 Supabase 只改這裡 ---------- */
  const SUPABASE = {
    url: 'https://uciebwgkjtoexvrqpnfd.supabase.co',
    key: 'sb_publishable_Xysso1VxwSrlEy04jd9RWw_KAaOPPY7',
    enabled: true, // 已接 Supabase 雲端
  };

  /* ---------- ①-B 推播通知：新預約即時通知店長 ---------- */
  const NOTIFY = {
    endpoint: 'https://sow-line-notify.sowei3030.workers.dev/push',
    key: 'sow2026push',
    enabled: true,
  };

  // 送出後通知店長；失敗不影響訪客流程，靜默處理
  function notifyOwner(booking) {
    if (!NOTIFY.enabled || !NOTIFY.endpoint) return;
    try {
      fetch(NOTIFY.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          key: NOTIFY.key,
          name: booking.name,
          contact: booking.contact,
          placement: booking.placement,
          style: booking.style,
          preferred_date: booking.preferred_date,
          note: booking.note,
          ref_image_url: booking.ref_image_url,
        }),
        keepalive: true,
      }).catch(() => {});
    } catch { /* 略過 */ }
  }

  /* ---------- ② 通用 ---------- */
  const LS = {
    portfolio: 'sow.portfolio',
    bookings: 'sow.bookings',
    queue: 'sow.queue',
    user: 'sow.user',
  };
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now() + Math.random().toString(16).slice(2));
  const now = () => new Date().toISOString();
  const online = () => navigator.onLine && !!sb;

  /* ---------- ③ Supabase 客戶端（CDN 已載入時才有） ---------- */
  let sb = null;
  if (SUPABASE.enabled && window.supabase && SUPABASE.url && SUPABASE.key) {
    sb = window.supabase.createClient(SUPABASE.url, SUPABASE.key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    });
  }

  /* ---------- ④ 種子資料（第一次開啟時示範用） ---------- */
  const SEED = {
    portfolio: [
      { id: 'seed-1', title: '蛇與牡丹', style: '日式傳統', description: '整臂包手，黑灰打底，牡丹保留留白色階。', image_url: '', published: true, sort_order: 1, created_at: now() },
      { id: 'seed-2', title: '山海線條', style: '極簡線條', description: '前臂單線構成，適合第一次刺青。', image_url: '', published: true, sort_order: 2, created_at: now() },
      { id: 'seed-3', title: '寫實玫瑰與雀鳥', style: '黑灰寫實', description: '肩胛位置，層次柔焦，癒合後霧感明顯。', image_url: '', published: true, sort_order: 3, created_at: now() },
      { id: 'seed-4', title: '學員練習：幾何', style: '教學作品', description: '基礎班第四週，直線穩定度訓練。', image_url: '', published: true, sort_order: 4, created_at: now() },
    ],
    bookings: [],
  };

  /* ---------- ⑤ 本地初始化 ---------- */
  function initLocal() {
    if (!localStorage.getItem(LS.portfolio)) write(LS.portfolio, SEED.portfolio);
    if (!localStorage.getItem(LS.bookings)) write(LS.bookings, SEED.bookings);
    if (!localStorage.getItem(LS.queue)) write(LS.queue, []);
  }
  initLocal();

  /* ---------- ⑥ 離線佇列：恢復連線後自動補送 ---------- */
  function pushQueue(op) {
    const q = read(LS.queue, []);
    q.push({ ...op, queued_at: now() });
    write(LS.queue, q);
  }
  async function flushQueue() {
    if (!online()) return;
    const q = read(LS.queue, []);
    if (!q.length) return;
    const rest = [];
    for (const op of q) {
      try {
        if (op.type === 'insertPortfolio' || op.type === 'insertBooking') {
          const table = op.type === 'insertPortfolio' ? 'portfolio' : 'bookings';
          const { error } = await sb.from(table).insert(op.payload);
          if (error) throw error;
        } else if (op.type === 'updateBooking') {
          const { error } = await sb.from('bookings').update(op.payload).eq('id', op.id);
          if (error) throw error;
        } else if (op.type === 'deletePortfolio') {
          const { error } = await sb.from('portfolio').delete().eq('id', op.id);
          if (error) throw error;
        }
      } catch { rest.push(op); }
    }
    write(LS.queue, rest);
  }
  window.addEventListener('online', flushQueue);

  /* ---------- ⑦ 公開 API（UI 只認得這幾個） ---------- */
  async function listPortfolio({ onlyPublished = false } = {}) {
    if (online()) {
      let q = sb.from('portfolio').select('*').order('sort_order', { ascending: true });
      if (onlyPublished) q = q.eq('published', true);
      const { data, error } = await q;
      if (!error && data) { write(LS.portfolio, data); return { data, source: 'cloud' }; }
    }
    const local = read(LS.portfolio, []);
    return { data: onlyPublished ? local.filter(p => p.published !== false) : local, source: 'local' };
  }

  async function savePortfolio(item) {
    const local = read(LS.portfolio, []);
    const row = { ...item, id: item.id || uid(), created_at: item.created_at || now() };
    const i = local.findIndex(p => p.id === row.id);
    i >= 0 ? (local[i] = { ...local[i], ...row }) : local.push(row);
    write(LS.portfolio, local);

    if (online()) {
      const { user } = (await sb.auth.getUser()).data || {};
      const payload = { ...row, user_id: user?.id };
      const { data, error } = await sb.from('portfolio').upsert(payload).select().single();
      if (error) pushQueue({ type: 'insertPortfolio', payload });
      else return { data, source: 'cloud' };
    }
    return { data: row, source: 'local' };
  }

  async function deletePortfolio(id) {
    write(LS.portfolio, read(LS.portfolio, []).filter(p => p.id !== id));
    if (online()) {
      const { error } = await sb.from('portfolio').delete().eq('id', id);
      if (error) pushQueue({ type: 'deletePortfolio', id });
    }
    return { ok: true };
  }

  async function listBookings() {
    if (online()) {
      const { data, error } = await sb.from('bookings').select('*').order('created_at', { ascending: false });
      if (!error && data) { write(LS.bookings, data); return { data, source: 'cloud' }; }
    }
    return { data: read(LS.bookings, []), source: 'local' };
  }

  async function createBooking(form) {
    const row = {
      id: uid(), name: form.name, contact: form.contact,
      placement: form.placement || '', style: form.style || '',
      ref_image_url: form.ref_image_url || '', preferred_date: form.preferred_date || null,
      status: 'new', note: form.note || '', created_at: now(),
    };
    const local = read(LS.bookings, []);
    local.unshift(row);
    write(LS.bookings, local);

    if (online()) {
      // 未登入訪客也可送出：user_id 由資料庫函式 sow_owner_id() 指派給店長
      const { user } = (await sb.auth.getUser()).data || {};
      const { data, error } = await sb.rpc('submit_booking', {
        p_name: row.name, p_contact: row.contact, p_placement: row.placement,
        p_style: row.style, p_ref: row.ref_image_url, p_date: row.preferred_date, p_note: row.note,
      });
      if (error) pushQueue({ type: 'insertBooking', payload: { ...row, user_id: user?.id } });
      else if (Array.isArray(data) && data[0]?.id) {
        const saved = { ...row, id: data[0].id };
        notifyOwner(saved); // 雲端存檔成功 → 推播給店長
        return { data: saved, source: 'cloud' };
      }
    }
    // 離線 / 純本機模式：仍先通知，避免漏接
    if (!online()) notifyOwner(row);
    return { data: row, queued: !online() };
  }

  async function updateBooking(id, patch) {
    const local = read(LS.bookings, []);
    const i = local.findIndex(b => b.id === id);
    if (i >= 0) { local[i] = { ...local[i], ...patch }; write(LS.bookings, local); }
    if (online()) {
      const { error } = await sb.from('bookings').update(patch).eq('id', id);
      if (error) pushQueue({ type: 'updateBooking', id, payload: patch });
    }
    return { ok: true };
  }

  /* ---------- ⑧ 登入 ---------- */
  async function signIn(email, password) {
    if (!sb) {
      // 無後端模擬：本機管理密碼 sow2026
      if (password === 'sow2026') {
        write(LS.user, { email: email || 'local@sow', local: true });
        return { ok: true, local: true };
      }
      return { ok: false, message: '目前為純前端模式，管理密碼 sow2026。' };
    }
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) {
      // 常見錯誤給白話提示
      const m = String(error.message || '').toLowerCase();
      let msg = '電子郵件或密碼不正確。';
      if (m.includes('email not confirmed')) msg = '這個帳號還沒驗證。請到 Supabase → Authentication → Users，把 Email Confirmed 設為確認。';
      if (m.includes('invalid api key')) msg = 'Supabase 金鑰設定有誤，請確認 store.js 的 anon key。';
      return { ok: false, message: msg };
    }
    write(LS.user, { email: data.user.email, id: data.user.id });
    return { ok: true };
  }
  async function signOut() {
    localStorage.removeItem(LS.user);
    try { if (sb) await sb.auth.signOut(); } catch { /* 略過 */ }
  }
  function currentUser() {
    const u = read(LS.user, null);
    if (!u) return null;
    // 有雲端時，額外確認 session 還活著；失效則清掉本地狀態
    if (sb && !u.local) {
      sb.auth.getSession().then(({ data }) => {
        if (!data || !data.session) localStorage.removeItem(LS.user);
      }).catch(() => {});
    }
    return u;
  }

  /* ---------- ⑨ 資料修復工具（後台用） ---------- */
  // 把所有孤兒預約（user_id 不是目前登入者）認領回來
  async function claimOrphanBookings() {
    if (!online()) return { ok: false, message: '需要雲端連線' };
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return { ok: false, message: '請先登入' };
    const { error } = await sb.from('bookings').update({ user_id: user.id }).is('user_id', null);
    if (error) return { ok: false, message: error.message };
    return { ok: true };
  }

  return {
    listPortfolio, savePortfolio, deletePortfolio,
    listBookings, createBooking, updateBooking,
    signIn, signOut, currentUser,
    claimOrphanBookings,
    flushQueue,
    get mode() { return sb ? 'supabase' : 'local'; },
    get pending() { return read(LS.queue, []).length; },
  };
})();
