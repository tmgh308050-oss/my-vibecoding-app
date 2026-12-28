# 電器認證紀錄系統

適用手機與電腦的公司內部紀錄網站。前端部署在 Cloudflare Pages，資料庫、登入和照片儲存使用 Supabase。公司同仁須由管理者邀請並核准；同仁只能新增、查看、修改及刪除自己建立的紀錄，管理者可以管理所有紀錄及同仁帳號。

管理者登入後可下載現場入口 QR Code。手機相機掃描後會開啟 HTTPS 網址；未登入者先看到登入頁，登入後會直接進入新增表單。也可以不安裝 PWA，直接用手機瀏覽器操作。

## 需要的服務

- Node.js 20.19+ 或 22.12+
- 一個 Supabase 專案
- 一個 Cloudflare 帳號（Pages 免費方案可先用於測試；額度及條款依服務商公告）

## 一、設定 Supabase

1. 在 [Supabase](https://supabase.com/) 建立專案。
2. 開啟專案的 **SQL Editor**，執行 [`supabase/schema.sql`](./supabase/schema.sql) 全部內容。這會建立資料表、私有照片 bucket、帳號核准流程及資料列權限（RLS）。如果使用既有專案，SQL 會為舊紀錄補上「未指定」電器名稱。
3. 到 **Authentication → Users** 建立你的管理者帳號。建立後複製該使用者的 UUID。
4. 在 SQL Editor 執行下列指令，替換管理者 UUID 和電子郵件：

   ```sql
   insert into public.user_roles (user_id, role, is_active, email)
   values ('管理者的使用者 UUID', 'admin', true, '管理者電子郵件')
   on conflict (user_id) do update
   set role = 'admin', is_active = true, email = excluded.email;
   ```

5. 在 **Authentication → URL Configuration** 設定正式網站網址：
   - **Site URL**：部署完成後取得的 `https://你的專案.pages.dev`
   - **Redirect URLs**：加入 `https://你的專案.pages.dev/**`
6. 關閉公開自行註冊。邀請同仁時，從 **Authentication → Users** 使用邀請功能建立帳號；同仁接受邀請後會出現在系統的「同仁帳號」清單，管理者可核准或停用。

停用帳號會阻止新的資料庫存取和照片連結，但保留既有紀錄；已產生的短效照片連結最長有效 5 分鐘。請勿刪除 Auth 使用者，除非你確定要一併刪除其帳號資料。

## 二、本機設定與測試

1. 將 `.env.example` 複製為 `.env`，填入 Supabase 專案的 **Project URL** 和 **Publishable key**（舊專案可使用 anon key）：

   ```text
   VITE_SUPABASE_URL=https://你的專案.supabase.co
   VITE_SUPABASE_ANON_KEY=你的publishable或anon key
   ```

   這兩項是瀏覽器端設定，不是管理員密碼。**不可填入或公開 `service_role` / secret key。**資料安全由 Supabase RLS 政策控管。

2. 安裝相依套件並啟動：

   ```bash
   npm install
   npm run dev
   ```

   本機網址是 `http://127.0.0.1:3011/`。本機開發可用 `localhost` 測試；手機相機和 PWA 請以正式 HTTPS 網址確認。

## 三、部署至 Cloudflare Pages

### Git 整合部署

在 Cloudflare Dashboard 開啟 **Workers & Pages → Create → Pages → Connect to Git**，選擇包含本專案的 Git repository，設定：

- **Build command**：`npm run build`
- **Build output directory**：`dist`
- **Root directory**：本專案所在資料夾（若 repository 根目錄就是本專案則留空）
- **Environment variable**：設定 `NODE_VERSION=22`

在 Pages 專案的 **Settings → Environment variables** 加入 `VITE_SUPABASE_URL` 和 `VITE_SUPABASE_ANON_KEY`，再觸發部署。Vite 會在建置時把這兩個瀏覽器端設定寫入前端檔案，這是預期行為；絕不可設定或使用 `service_role` key。

### 手動上傳建置結果

若尚未使用 Git 部署，可在本機設定好 `.env` 後執行：

```bash
npm install
npm run build
```

接著在 Cloudflare Pages 建立 **Direct Upload** 專案，以上傳 `dist` 資料夾內容的方式發布。每次更新程式碼，都要重新建置並上傳新版 `dist`。

Cloudflare Pages 會提供 `https://你的專案.pages.dev` HTTPS 網址。取得網址後回到 Supabase 的 **Authentication → URL Configuration**，確認 Site URL 和 Redirect URLs 都已設定為此網址。

## 使用與驗證

1. 用管理者帳號登入，在「同仁帳號」區核准受邀的同仁。
2. 管理者下載「現場快速入口 QR Code」並提供同仁掃描。QR Code 只包含網站網址，不包含帳號或權限。
3. 同仁登入後可以新增拍照地點、日期、電器名稱及照片；同仁只能管理自己的紀錄。
4. 管理者可以查看及管理所有紀錄，也能停用同仁帳號。
5. 可在手機瀏覽器直接使用；若瀏覽器支援，也可加入手機主畫面。相機拍照、QR Code 和登入流程請用正式 HTTPS 網址實測。

## 免費方案注意事項

Supabase 免費方案有資料庫、照片容量與使用量限制，閒置專案可能暫停，且免費方案備份能力有限。先用測試資料驗證流程，正式使用前請安排定期匯出資料與照片備份，並檢查服務商當下的額度、暫停政策和條款。不要把此免費測試部署視為唯一備份。
