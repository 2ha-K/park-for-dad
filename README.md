# 爸，這裡有位

父親節停車地圖第一版。使用手機定位搜尋附近的 TDX 路外停車場與路邊停車區，並可開啟 Google Maps 導航。

## 本機啟動

```bash
npm install
Copy-Item .env.example .env.local
npm run dev
```

在 `.env.local` 填入：

```env
TDX_CLIENT_ID=...
TDX_CLIENT_SECRET=...
```

沒有設定金鑰時，API 會回傳三筆明確標示的示範資料，方便先檢查介面。金鑰只由 Next.js 伺服器端讀取，不會送到瀏覽器。

## 驗證與部署

```bash
npm test
npm run lint
npm run build
```

部署至 Vercel 後，在 Project Settings → Environment Variables 設定同名的兩個 TDX 變數。定位功能在正式環境需要 HTTPS；Vercel 網址預設符合此要求。

地圖採 OpenStreetMap 公開圖磚，適合此低流量家庭用途；若未來公開推廣，請改用具 SLA 與相符用量條款的圖磚供應商。
