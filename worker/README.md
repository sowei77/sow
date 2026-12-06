# sow LINE 通知 Worker

Cloudflare Worker，負責兩件事：

1. `POST /push` — 網站送單成功後呼叫，推播新預約到店長 LINE
2. `POST /webhook` — LINE 官方回呼，處理加好友/訊息事件

## 部署

```bash
cd worker
npx wrangler deploy

npx wrangler secret put LINE_TOKEN
npx wrangler secret put LINE_SECRET
npx wrangler secret put OWNER_ID
npx wrangler secret put PUSH_KEY
```

## LINE 端設定

Messaging API → Webhook URL 設為：
```
https://sow-line-notify.sowei3030.workers.dev/webhook
```
並開啟 Use webhook。
