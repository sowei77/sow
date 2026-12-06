/* sow 首頁邏輯：只讀寫 SowStore，不直接碰 localStorage / Supabase */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const el = (tag, cls, txt) => { const n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; };

  const gallery = $('#gallery');
  const filters = $('#filters');
  const sourceTag = $('#works-source');

  let all = [];
  let current = '全部';

  /* ---------- Toast ---------- */
  let toastTimer;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('on'), 2600);
  }

  /* ---------- 渲染作品 ---------- */
  function render() {
    gallery.innerHTML = '';
    const list = current === '全部' ? all : all.filter(w => (w.style || '') === current);

    if (!list.length) {
      gallery.appendChild(el('p', 'note-box', '這個分類目前沒有作品。'));
      return;
    }

    list.forEach(w => {
      const card = el('article', 'work');
      const imgBox = el('div', 'work-img');
      if (w.image_url) {
        const img = el('img');
        img.src = w.image_url;
        img.alt = w.title || '作品';
        img.loading = 'lazy';
        img.decoding = 'async';
        img.onerror = () => { img.remove(); imgBox.appendChild(el('span', 'ph', 'image not found')); };
        imgBox.appendChild(img);
      } else {
        imgBox.appendChild(el('span', 'ph', 'no photo yet'));
      }
      const body = el('div', 'work-body');
      body.appendChild(el('h3', null, w.title || '未命名'));
      body.appendChild(el('span', null, w.style || '未分類'));
      if (w.description) body.appendChild(el('p', null, w.description));
      card.append(imgBox, body);
      gallery.appendChild(card);
    });
  }

  /* ---------- 篩選 chips ---------- */
  function renderFilters() {
    const styles = ['全部', ...new Set(all.map(w => w.style).filter(Boolean))];
    filters.innerHTML = '';
    styles.forEach(s => {
      const b = el('button', 'chip', s);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(s === current));
      b.addEventListener('click', () => { current = s; renderFilters(); render(); });
      filters.appendChild(b);
    });
  }

  async function load() {
    const res = await SowStore.listPortfolio({ onlyPublished: true });
    all = res.data || [];
    sourceTag.textContent = res.source === 'cloud' ? '雲端同步 · ' + all.length + ' 件' : '本機資料 · ' + all.length + ' 件';
    renderFilters();
    render();
  }

  /* ---------- 預約表單 ---------- */
  const form = $('#bookForm');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form).entries());
    if (!data.name?.trim() || !data.contact?.trim()) {
      toast('請填姓名與聯絡方式');
      ($('#name').value.trim() ? $('#contact') : $('#name')).focus();
      return;
    }
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true; btn.textContent = '送出中…';
    try {
      const r = await SowStore.createBooking(data);
      form.reset();
      // 送出成功 → 顯示完成頁（含加 LINE 按鈕）
      form.hidden = true;
      const done = $('#bookDone');
      if (done) {
        done.hidden = false;
        done.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      toast(r.queued ? '已暫存本機，連線後自動送出' : '已送出，我們會盡快回覆你');
    } catch (err) {
      toast('送出失敗，請稍後再試');
    } finally {
      btn.disabled = false; btn.textContent = '送出預約詢問';
    }
  });

  /* ---------- 再送一筆：回到表單 ---------- */
  const bookAgain = $('#bookAgain');
  if (bookAgain) {
    bookAgain.addEventListener('click', () => {
      const done = $('#bookDone');
      if (done) done.hidden = true;
      form.hidden = false;
      $('#name')?.focus();
      form.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }

  /* ---------- 導覽高亮 ---------- */
  const sections = ['works', 'learn', 'book'].map(id => document.getElementById(id));
  const spy = new IntersectionObserver((entries) => {
    entries.forEach(en => {
      if (!en.isIntersecting) return;
      document.querySelectorAll('.topnav a[data-nav]').forEach(a =>
        a.classList.toggle('active', a.dataset.nav === en.target.id));
    });
  }, { root: $('#scroll'), threshold: 0.35 });
  sections.forEach(s => s && spy.observe(s));

  /* ---------- iOS Safari 分頁提示 ---------- */
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if (isIOS && !isStandalone && !sessionStorage.getItem('sow.hintClosed')) {
    $('#installHint').classList.add('show');
  }
  $('#hintClose').addEventListener('click', () => {
    $('#installHint').classList.remove('show');
    sessionStorage.setItem('sow.hintClosed', '1');
  });

  /* ---------- 旋轉 / 尺寸變化：修正 100dvh 誤差 ---------- */
  const fixViewport = () => document.documentElement.style.setProperty('--vh', window.innerHeight * 0.01 + 'px');
  fixViewport();
  window.addEventListener('resize', fixViewport);
  window.addEventListener('orientationchange', () => setTimeout(fixViewport, 120));

  load();
})();
