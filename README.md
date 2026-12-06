# sow 刺青工作室 — 靜態網站

純靜態（HTML / CSS / JS），可直接部署到 GitHub Pages。

## 資料夾結構

```
/
├── index.html        首頁（作品、教學、預約）
├── admin.html        店長管理台（預約詢問 / 作品集）
├── shell.html        全螢幕外殼（iframes index.html，可選）
├── css/style.css     樣式（含全螢幕與 safe-area 規範）
└── js/
    ├── store.js      資料層（唯一要改的地方）
    ├── main.js       首頁邏輯
    └── admin.js      管理台邏輯
```

## 資料層

目前 `js/store.js` 的 `SUPABASE.enabled = false`，資料存在 localStorage。
改成 `true` 後即切換為 Supabase（雲端優先 + 本地快取 + 離線佇列），UI 完全不用改。

> 純前端模式下，清除瀏覽資料會遺失資料。

## iOS 加入主畫面

Safari 開啟網址 → 分享（方框向上箭頭）→ 加入主畫面 → 從桌面啟動即為 standalone，無網址列。
