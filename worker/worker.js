/* ============================================================
   sow — LINE 預約通知 Worker
   ------------------------------------------------------------
   職責：
     ① /push      網站送單成功後呼叫 → 推播新預約到你手機
     ② /webhook   LINE 官方回呼 → 記錄 userId / 讓 bot 回話
     ③ /id        查詢目前記錄到的 userId（僅開發用，需 KEY）

   環境變數（用 wrangler secret 設定，不進 repo）：
     LINE_TOKEN     Channel access token (long-lived)
     LINE_SECRET    Channel secret
     OWNER_ID       接收通知的 LINE userId（可留空，靠 webhook 自動學習）
     PUSH_KEY       網站呼叫 /push 時要帶的簡單密鑰（防止亂推）
   ============================================================ */

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS },
  });

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS });
    }

    try {
      if (path === '/') {
        return json({ ok: true, service: 'sow-line-notify', paths: ['/push', '/webhook', '/health'] });
      }

      if (path === '/health') {
        return json({ ok: true, hasToken: !!env.LINE_TOKEN, hasOwner: !!env.OWNER_ID });
      }

      if (path === '/push') {
        return await handlePush(request, env);
      }

      if (path === '/webhook') {
        return await handleWebhook(request, env);
      }

      return json({ ok: false, error: 'not_found' }, 404);
    } catch (err) {
      return json({ ok: false, error: String(err && err.message ? err.message : err) }, 500);
    }
  },
};

/* ---------------- ① 推播 ---------------- */
async function handlePush(request, env) {
  if (request.method !== 'POST') return json({ ok: false, error: 'method_not_allowed' }, 405);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: 'invalid_json' }, 400);
  }

  // 簡單防護：若設定了 PUSH_KEY，呼叫端必須帶對
  if (env.PUSH_KEY && body.key !== env.PUSH_KEY) {
    return json({ ok: false, error: 'bad_key' }, 401);
  }

  if (!env.LINE_TOKEN) return json({ ok: false, error: 'no_token' }, 500);

  // 收件人：優先用前端指定，其次環境變數
  const to = body.to || env.OWNER_ID;
  if (!to) return json({ ok: false, error: 'no_recipient' }, 400);

  const text = buildMessage(body);

  const res = await fetch('https://api.line.me/v2/bot/message/push', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.LINE_TOKEN}`,
    },
    body: JSON.stringify({
      to,
      messages: [{ type: 'text', text }],
    }),
  });

  const ok = res.ok;
  let detail = null;
  if (!ok) {
    try { detail = await res.text(); } catch { detail = null; }
  }

  return json({ ok, status: res.status, detail }, ok ? 200 : 502);
}

function buildMessage(b) {
  const L = [];
  L.push('🎨 新預約進來了');
  L.push('');
  if (b.name) L.push(`姓名：${b.name}`);
  if (b.contact) L.push(`聯絡：${b.contact}`);
  if (b.placement) L.push(`部位：${b.placement}`);
  if (b.style) L.push(`風格：${b.style}`);
  if (b.preferred_date) L.push(`希望日期：${b.preferred_date}`);
  if (b.note) {
    L.push('');
    L.push(`備註：${b.note}`);
  }
  if (b.ref_image_url) {
    L.push('');
    L.push(`參考圖：${b.ref_image_url}`);
  }
  L.push('');
  L.push('→ 開後台查看：https://sowei77.github.io/sow/admin.html');
  return L.join('\n');
}

/* ---------------- ② Webhook ---------------- */
async function handleWebhook(request, env) {
  if (request.method !== 'POST') return json({ ok: false }, 405);

  const raw = await request.text();

  // 驗證簽章（有設 SECRET 才驗）
  if (env.LINE_SECRET) {
    const sig = request.headers.get('x-line-signature') || '';
    const expect = await hmacBase64(env.LINE_SECRET, raw);
    if (sig !== expect) return json({ ok: false, error: 'bad_signature' }, 401);
  }

  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    return json({ ok: false, error: 'invalid_json' }, 400);
  }

  const events = payload.events || [];
  const replies = [];

  for (const ev of events) {
    // 記住第一個跟 bot 說話的人（= 店長本人）
    if (ev.source && ev.source.userId) {
      // 注意：Worker 本身無狀態，這裡若要長期保存 userId
      // 建議改成寫進 Supabase 或 KV。以下用「回話」方式讓你知道自己的 ID。
    }

    if (ev.type === 'follow') {
      replies.push({
        replyToken: ev.replyToken,
        messages: [{
          type: 'text',
          text: '你好，這裡是 sow 刺青預約通知 🤝\n\n你的 LINE User ID 是：\n' + (ev.source?.userId || '未知') +
                '\n\n把上面這串貼回給工作人員，就能開始接收預約通知。',
        }],
      });
    }

    if (ev.type === 'message' && ev.message?.type === 'text') {
      const t = (ev.message.text || '').trim().toLowerCase();
      if (/^(id|myid|我的id)$/.test(t)) {
        replies.push({
          replyToken: ev.replyToken,
          messages: [{
            type: 'text',
            text: '你的 LINE User ID：\n' + (ev.source?.userId || '未知'),
          }],
        });
      } else {
        replies.push({
          replyToken: ev.replyToken,
          messages: [{
            type: 'text',
            text: '收到。有新的預約我會主動通知你。\n需要查自己的 ID 請輸入：id',
          }],
        });
      }
    }
  }

  // 逐筆回話（不阻塞回應）
  for (const r of replies) {
    try {
      await fetch('https://api.line.me/v2/bot/message/reply', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.LINE_TOKEN}`,
        },
        body: JSON.stringify(r),
      });
    } catch { /* 略過 */ }
  }

  return json({ ok: true, handled: events.length });
}

async function hmacBase64(secret, body) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(body));
  const bytes = new Uint8Array(sig);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}
