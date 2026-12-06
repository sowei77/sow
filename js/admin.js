/* sow 管理台 */
(() => {
  const $ = (s) => document.querySelector(s);
  const el = (t, c, x) => { const n = document.createElement(t); if (c) n.className = c; if (x != null) n.textContent = x; return n; };
  let toastTimer;
  const toast = (m) => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 2400); };
  const fmt = (iso) => { try { return new Date(iso).toLocaleString('zh-TW', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }); } catch { return iso; } };

  const STATUS = { new: ['新詢問', 'new'], replied: ['已回覆', ''], done: ['已完成', ''], archived: ['已封存', ''] };

  /* ---------- 登入狀態 ---------- */
  function showPane() {
    const u = SowStore.currentUser();
    $('#paneLogin').classList.toggle('on', !u);
    $('#paneAdmin').classList.toggle('on', !!u);
    if (u) {
      $('#whoami').textContent = u.email;
      $('#syncBanner').innerHTML = SowStore.mode === 'supabase'
        ? `✔ 已連線 Supabase，資料存在雲端。<b>跨裝置同步中</b>${SowStore.pending ? ' ｜ 待補送 ' + SowStore.pending + ' 筆' : ''}`
        : `⚠ 目前為純前端模式，資料只存在<b>這台裝置的瀏覽器</b>，清除瀏覽資料會遺失。`;
      loadAll();
    }
  }

  $('#modeHint').textContent = SowStore.mode === 'supabase'
    ? '使用 Supabase 帳號登入。'
    : '目前為純前端模式，管理密碼：sow2026';

  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('#loginMsg').textContent = '';
    const r = await SowStore.signIn($('#email').value.trim(), $('#password').value);
    if (!r.ok) { $('#loginMsg').textContent = r.message || '登入失敗'; return; }
    showPane();
  });

  $('#logout').addEventListener('click', async () => { await SowStore.signOut(); showPane(); });

  /* ---------- 分頁切換 ---------- */
  $('#tabBookings').addEventListener('click', () => switchTab('bookings'));
  $('#tabWorks').addEventListener('click', () => switchTab('works'));
  function switchTab(t) {
    const b = t === 'bookings';
    $('#tabBookings').setAttribute('aria-pressed', String(b));
    $('#tabWorks').setAttribute('aria-pressed', String(!b));
    $('#viewBookings').style.display = b ? '' : 'none';
    $('#viewWorks').style.display = b ? 'none' : '';
  }

  /* ---------- 資料 ---------- */
  let bookings = [], works = [];

  async function loadAll() {
    const b = await SowStore.listBookings();
    bookings = b.data || [];
    const w = await SowStore.listPortfolio({});
    works = w.data || [];
    renderBookings();
    renderWorks();
  }

  function renderBookings() {
    const box = $('#bookingList');
    box.innerHTML = '';
    if (!bookings.length) { box.appendChild(el('p', 'note-box', '目前沒有預約詢問。')); return; }
    bookings.forEach(b => box.appendChild(bookingItem(b)));
  }

  function bookingItem(b) {
    const it = el('div', 'item');
    const head = el('div');
    head.style.display = 'flex'; head.style.justifyContent = 'space-between'; head.style.gap = '12px'; head.style.alignItems = 'baseline';
    head.appendChild(el('h4', null, `${b.name} · ${b.contact}`));
    const st = STATUS[b.status] || ['—', ''];
    head.appendChild(el('span', `badge ${st[1]}`, st[0]));
    it.appendChild(head);
    it.appendChild(el('div', 'meta', `${fmt(b.created_at)} ｜ 位置：${b.placement || '未填'} ｜ 風格：${b.style || '未定'} ｜ 期望：${b.preferred_date || '不指定'}`));
    if (b.note) it.appendChild(el('div', 'body', b.note));
    if (b.ref_image_url) {
      const a = el('a', 'meta', '參考圖 ↗');
      a.href = b.ref_image_url; a.target = '_blank'; a.rel = 'noopener noreferrer';
      a.style.display = 'inline-block'; a.style.marginTop = '8px';
      it.appendChild(a);
    }
    const acts = el('div', 'acts');
    [['replied', '標記已回覆'], ['done', '標記完成'], ['archived', '封存']].forEach(([s, label]) => {
      if (b.status === s) return;
      const btn = el('button', 'mini', label);
      btn.type = 'button';
      btn.addEventListener('click', async () => { await SowStore.updateBooking(b.id, { status: s }); await loadAll(); toast('已更新為「' + label + '」'); });
      acts.appendChild(btn);
    });
    it.appendChild(acts);
    return it;
  }

  function renderWorks() {
    const box = $('#workList');
    box.innerHTML = '';
    if (!works.length) { box.appendChild(el('p', 'note-box', '尚無作品。')); return; }
    works.forEach(w => {
      const it = el('div', 'item');
      it.appendChild(el('h4', null, w.title || '未命名'));
      it.appendChild(el('div', 'meta', `${w.style || '未分類'} ｜ ${w.published === false ? '未上架' : '已上架'}`));
      if (w.description) it.appendChild(el('div', 'body', w.description));
      const acts = el('div', 'acts');
      const tog = el('button', 'mini', w.published === false ? '上架' : '下架');
      tog.type = 'button';
      tog.addEventListener('click', async () => { await SowStore.savePortfolio({ ...w, published: w.published === false }); await loadAll(); toast('已切換上架狀態'); });
      const del = el('button', 'mini warn', '刪除');
      del.type = 'button';
      del.addEventListener('click', async () => {
        if (!confirm('確定刪除「' + (w.title || '未命名') + '」？')) return;
        await SowStore.deletePortfolio(w.id); await loadAll(); toast('已刪除');
      });
      acts.append(tog, del);
      it.appendChild(acts);
      box.appendChild(it);
    });
  }

  $('#workForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = $('#w_title').value.trim();
    if (!title) return;
    await SowStore.savePortfolio({
      title,
      style: $('#w_style').value.trim() || '未分類',
      image_url: $('#w_image').value.trim(),
      description: $('#w_desc').value.trim(),
      published: true,
      sort_order: works.length + 1,
    });
    $('#workForm').reset();
    await loadAll();
    toast('作品已新增');
  });

  /* ---------- 工具列 ---------- */
  $('#refreshBtn').addEventListener('click', async () => {
    await loadAll();
    toast('已重新整理');
  });

  $('#claimBtn').addEventListener('click', async () => {
    if (!confirm('把「沒有歸屬」的預約全部認領到你的帳號？\n（只影響 user_id 為空的資料，不會動到別人的）')) return;
    const r = await SowStore.claimOrphanBookings();
    if (!r.ok) { toast(r.message || '認領失敗'); return; }
    await loadAll();
    toast('已認領完成');
  });

  showPane();
})();
