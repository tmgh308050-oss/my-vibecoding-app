import { createClient } from '@supabase/supabase-js';
import QRCode from 'qrcode';
import './style.css';

const app = document.querySelector('#app');
const runtimeConfig = window.__APP_CONFIG__ || {};
const config = {
  url: import.meta.env.VITE_SUPABASE_URL || runtimeConfig.url,
  key: import.meta.env.VITE_SUPABASE_ANON_KEY || runtimeConfig.anonKey,
};
const supabase = config.url && config.key ? createClient(config.url, config.key) : null;
const bucket = 'certification-photos';
let currentUser = null;
let currentRole = null;
let records = [];
let employees = [];
let searchTerm = '';
let editingRecord = null;
let photoPreviewUrl = null;
let loginMessage = '';

function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[char]);
}

function showNotice(message, type = 'error') {
  const notice = document.querySelector('#notice');
  if (!notice) return;
  notice.textContent = message;
  notice.className = `notice ${type}`;
  notice.hidden = false;
}

function clearNotice() {
  const notice = document.querySelector('#notice');
  if (notice) notice.hidden = true;
}

function renderSetup() {
  app.innerHTML = `
    <main class="setup-page">
      <section class="setup-card">
        <div class="brand-mark">電</div>
        <p class="eyebrow">電器認證紀錄</p>
        <h1>完成雲端設定即可開始</h1>
        <p>請先建立 Supabase 專案，並依照 <code>README.md</code> 設定資料庫、管理者帳號與環境變數。</p>
        <p class="setup-hint">設定完成後重新啟動網站，就能登入並上傳現場照片。</p>
      </section>
    </main>`;
}

function renderLogin(message = '') {
  loginMessage = message;
  app.innerHTML = `
    <main class="login-page">
      <section class="login-card">
        <div class="brand-mark">電</div>
        <p class="eyebrow">電器認證紀錄</p>
        <h1>公司同仁登入</h1>
        <p class="muted">登入後可新增紀錄，並管理自己建立的資料。</p>
        <div id="notice" class="notice error" ${message ? '' : 'hidden'}>${escapeHtml(message)}</div>
        <form id="login-form">
          <label for="email">電子郵件</label>
          <input id="email" name="email" type="email" autocomplete="username" placeholder="name@example.com" required />
          <label for="password">密碼</label>
          <input id="password" name="password" type="password" autocomplete="current-password" placeholder="輸入密碼" required />
          <button class="button primary full" type="submit">登入系統</button>
        </form>
        <p class="login-footnote">帳號由管理者邀請並核准，不開放自行註冊。</p>
      </section>
    </main>`;

  document.querySelector('#login-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    clearNotice();
    const form = new FormData(event.currentTarget);
    const button = event.currentTarget.querySelector('button');
    button.disabled = true;
    button.textContent = '登入中…';
    const { error } = await supabase.auth.signInWithPassword({
      email: form.get('email').trim(),
      password: form.get('password'),
    });
    if (error) {
      showNotice('登入失敗，請確認電子郵件與密碼。');
      button.disabled = false;
      button.textContent = '登入系統';
    }
  });
}

function renderApp() {
  const isAdmin = currentRole.role === 'admin';
  app.innerHTML = `
    <div class="app-shell">
      <header class="topbar">
        <a class="brand" href="#" aria-label="電器認證紀錄首頁">
          <span class="brand-mark small">電</span>
          <span>電器認證紀錄</span>
        </a>
        <div class="account">
          <span class="role-badge">${isAdmin ? '管理者' : '同仁'}</span>
          <span class="account-email">${escapeHtml(currentUser.email)}</span>
          <button id="logout" class="button quiet" type="button">登出</button>
        </div>
      </header>
      <main class="main-content">
        <section class="page-heading">
          <div>
            <p class="eyebrow">${isAdmin ? '系統管理' : '現場紀錄'}</p>
            <h1>電器認證紀錄</h1>
            <p class="muted">${isAdmin ? '管理所有紀錄與同仁帳號。' : '新增紀錄，並查看與管理自己建立的資料。'}</p>
          </div>
          <span class="record-count" id="record-count">0 筆紀錄</span>
        </section>
        <div id="notice" class="notice error" hidden></div>
        ${isAdmin ? `
          <section class="admin-tools">
            <div class="panel employee-panel">
              <div class="panel-heading">
                <div>
                  <h2>同仁帳號</h2>
                  <p class="muted">先在 Supabase Authentication 邀請同仁，再於此核准或停用。</p>
                </div>
              </div>
              <div id="employee-list" class="employee-list"><div class="loading-state">正在載入帳號…</div></div>
            </div>
            <div class="panel qr-panel">
              <div class="panel-heading">
                <div>
                  <h2>現場快速入口 QR Code</h2>
                  <p class="muted">同仁用手機相機掃描，登入後會直接開啟新增表單。</p>
                </div>
              </div>
              <img id="entry-qr" class="entry-qr" alt="電器認證紀錄新增入口 QR Code" />
              <a id="download-qr" class="button quiet qr-download" download="電器認證紀錄入口.png">下載 QR Code</a>
            </div>
          </section>` : ''}
        <section class="content-grid">
          <section class="panel form-panel">
            <div class="panel-heading">
              <div>
                <h2 id="form-title">新增紀錄</h2>
                <p class="muted">填寫拍照地點、日期與電器名稱，並附上現場照片。</p>
              </div>
              <span class="step-badge" id="form-badge">新增</span>
            </div>
            <form id="record-form">
              <label for="location">拍照地點 <span class="required">*</span></label>
              <input id="location" name="location" maxlength="160" placeholder="例如：台北市信義區 ○○大樓" required />
              <label for="performed-on">日期 <span class="required">*</span></label>
              <input id="performed-on" name="performed_on" type="date" required />
              <label for="appliance-name">電器名稱 <span class="required">*</span></label>
              <input id="appliance-name" name="appliance_name" maxlength="160" placeholder="例如：配電盤、空調主機" required />
              <label for="photo">現場照片 <span class="required" id="photo-required">*</span></label>
              <label class="upload-box" for="photo">
                <span class="upload-icon" aria-hidden="true">＋</span>
                <span class="upload-copy"><strong id="upload-title">拍照或選擇照片</strong><small id="upload-help">支援 JPG、PNG、WebP，最大 10 MB</small></span>
                <input id="photo" name="photo" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" required />
              </label>
              <div id="photo-preview" class="photo-preview" hidden></div>
              <label for="notes">備註 <span class="optional">選填</span></label>
              <textarea id="notes" name="notes" rows="3" maxlength="1000" placeholder="補充設備狀況或現場說明…"></textarea>
              <div class="form-actions">
                <button id="save-record" class="button primary full" type="submit">儲存紀錄</button>
                <button id="cancel-edit" class="button quiet full" type="button" hidden>取消編輯</button>
              </div>
            </form>
          </section>
          <section class="records-section">
            <div class="records-toolbar">
              <div>
                <h2>${isAdmin ? '所有紀錄' : '我的紀錄'}</h2>
                <p class="muted">依檢查日期排列</p>
              </div>
              <label class="search-box">
                <span aria-hidden="true">⌕</span>
                <input id="search" type="search" placeholder="搜尋地點或電器" aria-label="搜尋地點或電器" />
              </label>
            </div>
            <div id="records-list" class="records-list">
              <div class="loading-state">正在載入紀錄…</div>
            </div>
          </section>
        </section>
      </main>
      <footer class="footer">電器認證紀錄 <span>·</span> 照片安全儲存於雲端</footer>
    </div>`;

  document.querySelector('#logout').addEventListener('click', async () => {
    const { error } = await supabase.auth.signOut();
    if (error) showNotice(`登出失敗：${error.message}`);
  });
  document.querySelector('#record-form').addEventListener('submit', saveRecord);
  document.querySelector('#photo').addEventListener('change', previewPhoto);
  document.querySelector('#cancel-edit').addEventListener('click', resetRecordForm);
  document.querySelector('#search').addEventListener('input', (event) => {
    searchTerm = event.target.value.trim().toLocaleLowerCase();
    renderRecords();
  });

  loadRecords();
  if (isAdmin) {
    loadEmployees();
    renderEntryQr();
  }
  if (new URLSearchParams(window.location.search).has('new')) {
    window.history.replaceState({}, '', `${window.location.pathname}${window.location.hash}`);
    window.setTimeout(() => document.querySelector('#location')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 100);
  }
}

async function renderEntryQr() {
  try {
    const entryUrl = new URL(window.location.href);
    entryUrl.search = '';
    entryUrl.hash = '';
    entryUrl.searchParams.set('new', '1');
    const dataUrl = await QRCode.toDataURL(entryUrl.toString(), {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 220,
      color: { dark: '#202b25', light: '#ffffff' },
    });
    const image = document.querySelector('#entry-qr');
    const download = document.querySelector('#download-qr');
    if (image && download) {
      image.src = dataUrl;
      download.href = dataUrl;
    }
  } catch (error) {
    showNotice(`無法產生 QR Code：${error.message}`);
  }
}

async function loadEmployees() {
  const list = document.querySelector('#employee-list');
  if (!list) return;
  const { data, error } = await supabase
    .from('user_roles')
    .select('user_id, email, is_active, role, created_at')
    .eq('role', 'employee')
    .order('created_at', { ascending: true });
  if (error) {
    list.innerHTML = '';
    showNotice(`無法載入同仁帳號：${error.message}`);
    return;
  }
  employees = data || [];
  if (!employees.length) {
    list.innerHTML = '<p class="empty-accounts">目前沒有受邀的同仁帳號。請先到 Supabase Authentication → Users 邀請同仁。</p>';
    return;
  }
  list.innerHTML = employees.map((employee) => `
    <div class="employee-row">
      <div class="employee-info">
        <strong>${escapeHtml(employee.email || '尚未設定電子郵件')}</strong>
        <span class="account-status ${employee.is_active ? 'active' : 'inactive'}">${employee.is_active ? '已開通' : '待核准 / 已停用'}</span>
      </div>
      <button class="button ${employee.is_active ? 'quiet' : 'primary'} employee-toggle"
        data-user-id="${escapeHtml(employee.user_id)}"
        data-active="${employee.is_active}"
        type="button">${employee.is_active ? '停用' : '核准開通'}</button>
    </div>`).join('');
  list.querySelectorAll('.employee-toggle').forEach((button) => {
    button.addEventListener('click', () => setEmployeeAccess(button.dataset.userId, button.dataset.active !== 'true'));
  });
  renderRecords();
}

async function setEmployeeAccess(userId, isActive) {
  clearNotice();
  const { data, error } = await supabase
    .from('user_roles')
    .update({ is_active: isActive })
    .eq('user_id', userId)
    .eq('role', 'employee')
    .select('user_id')
    .maybeSingle();
  if (error || !data) {
    showNotice(`更新同仁權限失敗：${error?.message || '找不到可管理的同仁帳號。'}`);
    return;
  }
  showNotice(isActive ? '同仁帳號已開通。' : '同仁帳號已停用；既有紀錄仍會保留。', 'success');
  await loadEmployees();
}

function previewPhoto(event) {
  const file = event.target.files[0];
  const preview = document.querySelector('#photo-preview');
  const title = document.querySelector('#upload-title');
  const help = document.querySelector('#upload-help');
  if (!file) {
    preview.hidden = true;
    title.textContent = '拍照或選擇照片';
    help.textContent = '支援 JPG、PNG、WebP，最大 10 MB';
    return;
  }
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) {
    event.target.value = '';
    preview.hidden = true;
    title.textContent = '拍照或選擇照片';
    help.textContent = '請選擇 JPG、PNG、WebP 格式，且小於 10 MB';
    showNotice('照片格式不支援或檔案超過 10 MB。');
    return;
  }
  clearNotice();
  title.textContent = file.name;
  help.textContent = `${(file.size / 1024 / 1024).toFixed(1)} MB`;
  if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
  photoPreviewUrl = URL.createObjectURL(file);
  preview.innerHTML = `<img src="${photoPreviewUrl}" alt="照片預覽" />`;
  preview.hidden = false;
}

async function saveRecord(event) {
  event.preventDefault();
  clearNotice();
  const form = event.currentTarget;
  const data = new FormData(form);
  const photo = data.get('photo');
  const button = document.querySelector('#save-record');
  const hasPhoto = photo instanceof File && photo.size > 0;
  if (!editingRecord && !hasPhoto) {
    showNotice('請先拍照或選擇一張現場照片。');
    return;
  }
  button.disabled = true;
  button.textContent = hasPhoto ? '正在上傳…' : '正在儲存…';

  const wasEditing = Boolean(editingRecord);
  let photoPath = editingRecord?.photo_path;
  let photoName = editingRecord?.photo_name;
  if (hasPhoto) {
    const safeName = photo.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const ownerId = editingRecord?.created_by || currentUser.id;
    photoPath = `${ownerId}/${crypto.randomUUID()}-${safeName}`;
    photoName = photo.name;
    const { error: uploadError } = await supabase.storage.from(bucket).upload(photoPath, photo, {
      contentType: photo.type,
      upsert: false,
    });
    if (uploadError) {
      showNotice(`照片上傳失敗：${uploadError.message}`);
      button.disabled = false;
      button.textContent = editingRecord ? '儲存修改' : '儲存紀錄';
      return;
    }
  }

  const recordValues = {
    location: data.get('location').trim(),
    performed_on: data.get('performed_on'),
    appliance_name: data.get('appliance_name').trim(),
    notes: data.get('notes').trim() || null,
    photo_path: photoPath,
    photo_name: photoName,
  };
  const result = editingRecord
    ? await supabase.from('certification_records').update(recordValues).eq('id', editingRecord.id).select('id').single()
    : await supabase.from('certification_records').insert({ ...recordValues, created_by: currentUser.id }).select('id').single();

  if (result.error) {
    let cleanupMessage = '';
    if (hasPhoto) {
      const { error: cleanupError } = await supabase.storage.from(bucket).remove([photoPath]);
      if (cleanupError) cleanupMessage = `（新上傳照片清理失敗：${cleanupError.message}）`;
    }
    showNotice(`紀錄儲存失敗：${result.error.message}${cleanupMessage}`);
    button.disabled = false;
    button.textContent = editingRecord ? '儲存修改' : '儲存紀錄';
    return;
  }

  let cleanupMessage = '';
  if (editingRecord && hasPhoto) {
    const { error: cleanupError } = await supabase.storage.from(bucket).remove([editingRecord.photo_path]);
    if (cleanupError) cleanupMessage = ` 舊照片清理失敗：${cleanupError.message}`;
  }
  resetRecordForm();
  showNotice(`${wasEditing ? '紀錄修改' : '紀錄'}已成功儲存。${cleanupMessage}`, cleanupMessage ? 'error' : 'success');
  await loadRecords();
}

function resetRecordForm() {
  const form = document.querySelector('#record-form');
  if (!form) return;
  editingRecord = null;
  form.reset();
  document.querySelector('#form-title').textContent = '新增紀錄';
  document.querySelector('#form-badge').textContent = '新增';
  document.querySelector('#photo-required').textContent = '*';
  document.querySelector('#photo').required = true;
  document.querySelector('#save-record').textContent = '儲存紀錄';
  document.querySelector('#save-record').disabled = false;
  document.querySelector('#cancel-edit').hidden = true;
  document.querySelector('#photo-preview').hidden = true;
  document.querySelector('#upload-title').textContent = '拍照或選擇照片';
  document.querySelector('#upload-help').textContent = '支援 JPG、PNG、WebP，最大 10 MB';
  if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
  photoPreviewUrl = null;
}

function beginEdit(id) {
  const record = records.find((item) => item.id === id);
  if (!record) return;
  editingRecord = record;
  const form = document.querySelector('#record-form');
  form.elements.location.value = record.location;
  form.elements.performed_on.value = record.performed_on;
  form.elements.appliance_name.value = record.appliance_name;
  form.elements.notes.value = record.notes || '';
  form.elements.photo.value = '';
  document.querySelector('#form-title').textContent = '修改紀錄';
  document.querySelector('#form-badge').textContent = '修改';
  document.querySelector('#photo-required').textContent = '選填';
  document.querySelector('#photo').required = false;
  document.querySelector('#save-record').textContent = '儲存修改';
  document.querySelector('#cancel-edit').hidden = false;
  document.querySelector('#upload-title').textContent = '保留原照片，或選擇新照片';
  document.querySelector('#upload-help').textContent = record.photo_name;
  document.querySelector('#photo-preview').hidden = true;
  document.querySelector('#record-form').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function loadRecords() {
  const list = document.querySelector('#records-list');
  if (!list) return;
  const { data, error } = await supabase
    .from('certification_records')
    .select('id, location, performed_on, appliance_name, notes, photo_path, photo_name, created_by, created_at')
    .order('performed_on', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) {
    list.innerHTML = '';
    showNotice(`無法載入紀錄：${error.message}`);
    return;
  }
  records = data || [];
  renderRecords();
}

async function renderRecords() {
  const list = document.querySelector('#records-list');
  if (!list) return;
  const filtered = records.filter((record) =>
    `${record.location} ${record.appliance_name}`.toLocaleLowerCase().includes(searchTerm),
  );
  document.querySelector('#record-count').textContent = `${records.length} 筆紀錄`;
  if (!filtered.length) {
    list.innerHTML = `<div class="empty-state"><span class="empty-icon">⌖</span><strong>${searchTerm ? '找不到符合的紀錄' : '還沒有認證紀錄'}</strong><p>${searchTerm ? '試試其他地點或電器名稱。' : '新增第一筆現場紀錄，照片與資料會整理在這裡。'}</p></div>`;
    return;
  }
  const imageResults = await Promise.all(filtered.map((record) =>
    supabase.storage.from(bucket).createSignedUrl(record.photo_path, 5 * 60),
  ));
  list.innerHTML = filtered.map((record, index) => {
    const signedUrl = imageResults[index].data?.signedUrl;
    const creator = employees.find((employee) => employee.user_id === record.created_by)?.email;
    return `
      <article class="record-card">
        <div class="record-photo">
          ${signedUrl
            ? `<a href="${escapeHtml(signedUrl)}" target="_blank" rel="noopener noreferrer"><img src="${escapeHtml(signedUrl)}" alt="${escapeHtml(record.location)} ${escapeHtml(record.appliance_name)}現場照片" loading="lazy" /></a>`
            : '<span class="photo-unavailable">照片暫時無法載入</span>'}
        </div>
        <div class="record-details">
          <div class="record-title-row">
            <h3>${escapeHtml(record.appliance_name)}</h3>
            <div class="record-actions">
              <button class="edit-button" data-id="${escapeHtml(record.id)}" type="button" aria-label="修改 ${escapeHtml(record.appliance_name)} 的紀錄">修改</button>
              <button class="delete-button" data-id="${escapeHtml(record.id)}" type="button" aria-label="刪除 ${escapeHtml(record.appliance_name)} 的紀錄">刪除</button>
            </div>
          </div>
          <p class="record-location">${escapeHtml(record.location)}</p>
          <p class="record-date"><span aria-hidden="true">◷</span> ${escapeHtml(formatDate(record.performed_on))}</p>
          ${currentRole.role === 'admin' && creator ? `<p class="record-creator">建立者：${escapeHtml(creator)}</p>` : ''}
          ${record.notes ? `<p class="record-notes">${escapeHtml(record.notes)}</p>` : ''}
          <p class="photo-name">${escapeHtml(record.photo_name)}</p>
        </div>
      </article>`;
  }).join('');
  list.querySelectorAll('.edit-button').forEach((button) => {
    button.addEventListener('click', () => beginEdit(button.dataset.id));
  });
  list.querySelectorAll('.delete-button').forEach((button) => {
    button.addEventListener('click', () => deleteRecord(button.dataset.id));
  });
}

function formatDate(value) {
  const date = new Date(`${value}T00:00:00`);
  return new Intl.DateTimeFormat('zh-TW', { year: 'numeric', month: 'long', day: 'numeric' }).format(date);
}

async function deleteRecord(id) {
  const record = records.find((item) => item.id === id);
  if (!record || !window.confirm(`確定刪除「${record.appliance_name}」這筆紀錄與照片嗎？`)) return;
  clearNotice();
  const { error: deleteError } = await supabase.from('certification_records').delete().eq('id', id);
  if (deleteError) {
    showNotice(`刪除紀錄失敗：${deleteError.message}`);
    return;
  }
  const { error: photoError } = await supabase.storage.from(bucket).remove([record.photo_path]);
  if (photoError) showNotice(`紀錄已刪除，但照片清理失敗：${photoError.message}`);
  else showNotice('紀錄與照片已刪除。', 'success');
  await loadRecords();
}

async function checkAccess() {
  if (!currentUser) {
    currentRole = null;
    renderLogin(loginMessage);
    return;
  }
  const { data, error } = await supabase
    .from('user_roles')
    .select('role, is_active')
    .eq('user_id', currentUser.id)
    .maybeSingle();
  if (error) {
    renderLogin('無法確認帳號權限，請稍後再試或聯絡管理者。');
    return;
  }
  if (!data || !data.is_active) {
    const message = data ? '帳號尚未核准或已停用，請聯絡系統管理者。' : '此帳號尚未加入系統，請聯絡系統管理者。';
    loginMessage = message;
    await supabase.auth.signOut();
    renderLogin(message);
    return;
  }
  loginMessage = '';
  currentRole = data;
  renderApp();
}

async function start() {
  if (!supabase) {
    renderSetup();
    return;
  }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch((error) => {
      console.error('Service worker registration failed:', error);
    });
  }
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error) {
    renderLogin('無法確認登入狀態，請重新整理頁面。');
    return;
  }
  currentUser = session?.user ?? null;
  await checkAccess();
  supabase.auth.onAuthStateChange((_event, sessionState) => {
    currentUser = sessionState?.user ?? null;
    window.setTimeout(checkAccess, 0);
  });
}

start();
