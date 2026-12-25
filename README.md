# Rinko 個人網站總入口

獨立網站：GitHub Pages 靜態前端（docs/）＋ Cloudflare Worker / D1。沒有 ChatGPT API 或登入依賴；原有的外部網站各自仍依其原本的權限與託管服務運作。

## 部署（免費額度）
1. GitHub 此儲存庫 Settings > Pages：Deploy from a branch，main，/docs。
2. Cloudflare Dashboard > Workers & Pages > Create > Import a repository，連結此 GitHub 儲存庫，只授權 rinko-portal。Worker 名稱 rinko-portal-api，分支 main，根目錄 /，留空 build command，Deploy command: npx wrangler deploy。wrangler.jsonc 使用自動資源配置建立獨立 D1。若帳號要求付費，不要升級；先停止。
3. Worker Settings > Variables and Secrets 新增 Secret（非 Text）名為 ADMIN_SECRET。使用密碼管理器產生至少 12 字元的高熵隨機密鑰（建議 24 字元；每個來源 IP 每 5 分鐘最多 8 次錯誤嘗試），私下保管；不要貼到 GitHub、聊天或程式碼。站長在網站用此密鑰登入；只暫存於當前頁面記憶體，重整須重登。
4. 將 Worker 的 HTTPS workers.dev 網址（不含結尾斜線）寫入 docs/index.html 的 PORTAL_API（docs/config.js 保留為參考）。此網址不是密鑰。重新部署後登入、測試新增及刪除，以及兩個瀏覽器的在線數。
5. 原站保留，確認新網站和所有入口都正常後再決定是否停用。

資料庫包含 portal、presence 與 auth_limits（以密鑰雜湊來源 IP 的短效登入限制）；Worker 初次查詢自動建立表。首次讀取回傳遷移的 11 張卡片，第一次編輯才建立版本記錄。公開資料僅卡片，不放私人資料或任何憑證。權限標籤僅提示，實際權限由連結目的地執行。在線數是兩分鐘內活躍工作階段的估計，並非精準獨立訪客數。可由站長下載 JSON 備份。總資料限 1.5 MB，最多 150 張卡片，避免超出 D1 單筆限制。音樂頁為原榜單快照，點歌開 Spotify 搜尋，最新榜單另有官方連結。
