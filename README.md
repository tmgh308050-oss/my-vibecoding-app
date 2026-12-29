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

## 四、日常修改網站並自動部署

第一次完成上一節的 **Git 整合部署** 後，平常修改網站不需要手動上傳 `dist`。只要把修改存進 Git，並推送到 Cloudflare 設定的正式分支，Cloudflare Pages 就會自動重新建置和發布。

本專案目前的正式分支是 `main`，Cloudflare Pages 已設定推送到 `main` 時自動部署。簡單來說：

1. **修改並儲存**：在 VS Code 修改程式，按 `Ctrl+S` 儲存。
2. **提交（Commit）**：把這次要發布的檔案和說明存成一個版本。
3. **推送（Push）**：把這個版本送到 GitHub。
4. **自動部署**：Cloudflare Pages 看見 GitHub 的新版本後，自動建置並更新網站。

請注意：只按 `Ctrl+S` 只會儲存在自己的電腦；只按 **Commit** 也還沒有送到 GitHub。必須完成 **Push**，Cloudflare 才會收到更新。

### 方法 A：使用 VS Code 按鈕（建議）

以下步驟適用於已在 VS Code 開啟本專案的情況。

1. **修改檔案並儲存**
   - 在 VS Code 開啟要修改的檔案，例如登入頁外觀在 `src/style.css`。
   - 完成修改後按 `Ctrl+S`。
   - 若不確定改對沒有，可以先在本機開啟網站預覽：在 VS Code 上方選單點 **Terminal → New Terminal**，輸入 `npm run dev`，再用終端機顯示的本機網址查看。結束預覽時回到終端機按 `Ctrl+C`。

2. **打開原始檔控制**
   - 點 VS Code 左側的「原始檔控制」圖示（分支形狀）。
   - 你會看到一份「變更」清單。清單中的檔案是本次修改過、尚未提交的檔案。
   - 點檔案名稱可以檢查修改內容。確認只包含你想發布的修改。

3. **選擇要發布的檔案**
   - 對要發布的檔案按旁邊的 **＋**（暫存變更）。例如這次調整登入頁就選 `src/style.css`。
   - 「暫存」是告訴 Git：「這個檔案要放進下一個版本。」
   - 不要把不認識或不打算發布的檔案一起加入。尤其不要發布 `.env`、密碼、管理員金鑰或其他秘密資料。

4. **建立提交（Commit）**
   - 在原始檔控制上方的訊息欄輸入一句容易看懂的說明，例如：`調整登入頁標題字級`。
   - 按 **Commit／認可**。若 VS Code 詢問是否先暫存所有變更，請選擇取消或否，回到清單確認檔案後，只暫存要發布的檔案。
   - Commit 只是把修改記錄在本機，現在還沒有更新 GitHub 或正式網站。

5. **推送到 GitHub**
   - 按 **Sync Changes／同步變更** 或 **Push／推送**。第一次使用時，VS Code 可能會請你登入 GitHub，依畫面指示完成登入。
   - 如果畫面詢問是否要先 Pull／同步遠端變更，通常選擇同步即可。若出現衝突或錯誤訊息，不要刪除檔案或強制覆蓋；先保留訊息並尋求協助。
   - 推送完成後，這次修改才會送到 GitHub 的 `main` 分支。

6. **確認 Cloudflare 部署完成**
   - 登入 Cloudflare Dashboard，打開 **Workers & Pages → my-vibecoding-app → Deployments**。
   - 在 Production 部署清單中查看最新一筆。來源應是 `main`，部署狀態完成或成功後，才代表正式網站已更新。
   - 如果狀態顯示建置失敗，點進該筆部署查看 Build log（建置記錄）；失敗時網站通常仍保留上一個成功版本。

7. **查看正式網站**
   - 開啟正式網址：<https://my-vibecoding-app.pages.dev>。
   - 若頁面看起來還是舊的，先按 `Ctrl+F5` 強制重新載入。手機瀏覽器可關閉該頁後重新開啟網址。
   - 確認畫面和功能都正常後，這次修改才算完成。

### 方法 B：使用終端機

也可以在 VS Code 的 **Terminal → New Terminal** 開啟終端機。確認終端機目前位於本專案資料夾後，逐行輸入以下指令。本專案的正式分支是 `main`。

1. 查看有哪些檔案被修改：

   ```powershell
   git status
   ```

   檢查清單，只繼續處理你預期修改的檔案。如果看到 `.env` 或不認識的檔案，不要把它加入版本；先確認原因。

2. （建議）在本機先確認程式可以建置：

   ```powershell
   npm run build
   ```

   如果 PowerShell 顯示執行原則錯誤，請改用：

   ```powershell
   npm.cmd run build
   ```

   看到建置成功訊息後再繼續。此步驟只在本機檢查，不會發布網站。

3. 把要發布的檔案加入下一個版本。以下用登入頁樣式檔作例子；修改其他檔案時，請換成實際檔案路徑：

   ```powershell
   git add src/style.css
   ```

   如果這次修改了多個檔案，逐一指定路徑，例如 `git add src/style.css src/main.js`。不要使用 `git add .`，以免不小心把其他檔案（例如私人設定）一起加入。

4. 再次檢查即將提交的內容：

   ```powershell
   git status
   git diff --cached
   ```

   確認列出的檔案和內容都正確。若發現不該發布的檔案，先停止，不要提交。

5. 建立提交，並在引號中寫下這次修改的簡短說明：

   ```powershell
   git commit -m "調整登入頁標題字級"
   ```

6. 推送到正式分支：

   ```powershell
   git push origin main
   ```

7. 回到 Cloudflare Dashboard 的 **Deployments** 查看最新 Production 部署；成功後打開正式網址確認結果。

### 常見問題

- **推送後 Cloudflare 沒有新部署**：確認 `git push` 有成功、推送的分支是 `main`，並到 Cloudflare **Settings → Build → Branch control** 確認 Production branch 是 `main` 且 Automatic deployments 已啟用。
- **部署出現失敗**：打開 Cloudflare 最新部署的 Build log，依錯誤訊息修正後，再提交並推送一次。
- **Cloudflare 顯示成功，但網頁看起來沒變**：確認開啟的是正式網址而非本機網址，按 `Ctrl+F5` 後再查看。
- **修改只在本機測試，不想讓正式網站更新**：不要 Commit 和 Push；本機的預覽不會自動改動正式網站。
- **`dist` 資料夾**：它是建置產生的檔案，Git 已忽略它。Git 整合部署會由 Cloudflare 收到原始碼後自行執行 `npm run build`，一般不需要手動修改或提交 `dist`。

## 使用與驗證

1. 用管理者帳號登入，在「同仁帳號」區核准受邀的同仁。
2. 管理者下載「現場快速入口 QR Code」並提供同仁掃描。QR Code 只包含網站網址，不包含帳號或權限。
3. 同仁登入後可以新增拍照地點、日期、電器名稱及照片；同仁只能管理自己的紀錄。
4. 管理者可以查看及管理所有紀錄，也能停用同仁帳號。
5. 可在手機瀏覽器直接使用；若瀏覽器支援，也可加入手機主畫面。相機拍照、QR Code 和登入流程請用正式 HTTPS 網址實測。

## 免費方案注意事項

Supabase 免費方案有資料庫、照片容量與使用量限制，閒置專案可能暫停，且免費方案備份能力有限。先用測試資料驗證流程，正式使用前請安排定期匯出資料與照片備份，並檢查服務商當下的額度、暫停政策和條款。不要把此免費測試部署視為唯一備份。
