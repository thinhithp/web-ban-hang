// Zero-dependency Google Drive v3 Storage Engine (OAuth2 Refresh Token + Service Account JWT)
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { Readable } = require('node:stream');

const DRIVE_API = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';
const TOKEN_URI = 'https://oauth2.googleapis.com/token';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive';

function base64Url(input) {
  return Buffer.from(input).toString('base64url');
}

function createDriveStorage(customConfig = null) {
  let tokenCache = { accessToken: '', expiresAt: 0 };
  const subfolderCache = new Map();

  function getConfig() {
    const env = customConfig || process.env;
    const driver = String(env.STORAGE_DRIVER || '').trim().toLowerCase();
    const folderId = String(env.GDRIVE_FOLDER_ID || '').trim();
    const clientId = String(env.GDRIVE_CLIENT_ID || '').trim();
    const clientSecret = String(env.GDRIVE_CLIENT_SECRET || '').trim();
    const refreshToken = String(env.GDRIVE_REFRESH_TOKEN || '').trim();
    const saPath = String(env.GDRIVE_SERVICE_ACCOUNT_PATH || '').trim();
    const saJson = String(env.GDRIVE_SERVICE_ACCOUNT_JSON || '').trim();

    const hasOAuth = Boolean(clientId && clientSecret && refreshToken);
    const hasSA = Boolean(saJson || (saPath && fs.existsSync(saPath)));
    const authMode = hasOAuth ? 'oauth2' : (hasSA ? 'service_account' : 'none');

    // Enabled when driver is 'gdrive' (or unset with valid credentials + folderId), disabled if driver === 'local'
    const enabled = driver !== 'local' && Boolean(folderId) && authMode !== 'none';

    return {
      enabled,
      driver: enabled ? 'gdrive' : 'local',
      authMode,
      folderId,
      clientId,
      clientSecret,
      refreshToken,
      saPath,
      saJson
    };
  }

  function isEnabled() {
    return getConfig().enabled;
  }

  function getStatus() {
    const cfg = getConfig();
    return {
      enabled: cfg.enabled,
      driver: cfg.driver,
      authMode: cfg.authMode,
      folderId: cfg.folderId || '',
      folderUrl: cfg.folderId ? `https://drive.google.com/drive/folders/${cfg.folderId}` : ''
    };
  }

  async function getAccessToken() {
    const now = Date.now();
    if (tokenCache.accessToken && tokenCache.expiresAt > now + 60_000) {
      return tokenCache.accessToken;
    }

    const cfg = getConfig();
    if (!cfg.enabled) {
      throw new Error('Google Drive storage chưa được cấu hình.');
    }

    let bodyParams;
    if (cfg.authMode === 'oauth2') {
      bodyParams = new URLSearchParams({
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        refresh_token: cfg.refreshToken,
        grant_type: 'refresh_token'
      });
    } else if (cfg.authMode === 'service_account') {
      const sa = cfg.saJson
        ? JSON.parse(cfg.saJson)
        : JSON.parse(fs.readFileSync(path.resolve(cfg.saPath), 'utf8'));
      const iat = Math.floor(now / 1000);
      const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
      const claim = base64Url(JSON.stringify({
        iss: sa.client_email,
        scope: DRIVE_SCOPE,
        aud: sa.token_uri || TOKEN_URI,
        iat,
        exp: iat + 3600
      }));
      const signer = crypto.createSign('RSA-SHA256');
      signer.update(`${header}.${claim}`);
      const sig = signer.sign(sa.private_key, 'base64url');
      bodyParams = new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: `${header}.${claim}.${sig}`
      });
    } else {
      throw new Error('Không tìm thấy thông tin xác thực Google Drive.');
    }

    const res = await fetch(TOKEN_URI, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: bodyParams.toString()
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.access_token) {
      throw new Error(`Lỗi xác thực Google Drive (${res.status}): ${data.error_description || data.error || 'Unknown error'}`);
    }

    tokenCache = {
      accessToken: data.access_token,
      expiresAt: now + Math.max(300, Number(data.expires_in || 3600)) * 1000
    };
    return tokenCache.accessToken;
  }

  async function ensureSubfolder(subfolderName) {
    const cfg = getConfig();
    if (!subfolderName) return cfg.folderId;

    const cacheKey = `${cfg.folderId}:${subfolderName}`;
    if (subfolderCache.has(cacheKey)) return subfolderCache.get(cacheKey);

    const token = await getAccessToken();
    const safeName = String(subfolderName).replace(/'/g, "\\'");
    const q = `name = '${safeName}' and '${cfg.folderId}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
    const searchUrl = `${DRIVE_API}?q=${encodeURIComponent(q)}&fields=files(id,name)&supportsAllDrives=true&includeItemsFromAllDrives=true&pageSize=1`;

    const searchRes = await fetch(searchUrl, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const searchData = await searchRes.json().catch(() => ({}));
    if (searchRes.ok && Array.isArray(searchData.files) && searchData.files.length > 0) {
      const id = searchData.files[0].id;
      subfolderCache.set(cacheKey, id);
      return id;
    }

    const createRes = await fetch(`${DRIVE_API}?supportsAllDrives=true&fields=id,name`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        name: subfolderName,
        mimeType: 'application/vnd.google-apps.folder',
        parents: [cfg.folderId]
      })
    });
    const created = await createRes.json().catch(() => ({}));
    if (!createRes.ok || !created.id) {
      throw new Error(`Không thể tạo thư mục "${subfolderName}" trên Google Drive (${createRes.status}).`);
    }
    subfolderCache.set(cacheKey, created.id);
    return created.id;
  }

  async function uploadBuffer({ buffer, filename, mimeType = 'application/octet-stream', subfolder = 'media' }) {
    const token = await getAccessToken();
    const parentId = await ensureSubfolder(subfolder);

    const boundary = `ulife_${crypto.randomBytes(12).toString('hex')}`;
    const metaPart = Buffer.from(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${JSON.stringify({ name: filename, parents: [parentId] })}\r\n` +
      `--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`,
      'utf8'
    );
    const endPart = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
    const body = Buffer.concat([metaPart, Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer), endPart]);

    const res = await fetch(
      `${DRIVE_UPLOAD_API}?uploadType=multipart&supportsAllDrives=true&fields=id,name,mimeType,size,webViewLink,createdTime`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
          'Content-Length': String(body.length)
        },
        body
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.id) {
      const msg = data?.error?.message || `HTTP ${res.status}`;
      throw new Error(`Upload lên Google Drive thất bại: ${msg}`);
    }
    return data;
  }

  async function downloadStream(fileId) {
    const token = await getAccessToken();
    const res = await fetch(
      `${DRIVE_API}/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
      {
        headers: { Authorization: `Bearer ${token}` }
      }
    );
    if (res.status === 404) return null;
    if (!res.ok || !res.body) {
      throw new Error(`Không thể tải file từ Google Drive (HTTP ${res.status}).`);
    }
    return {
      contentType: res.headers.get('content-type') || 'application/octet-stream',
      contentLength: res.headers.get('content-length') || '',
      etag: res.headers.get('etag') || `"gd-${fileId}"`,
      stream: Readable.fromWeb(res.body)
    };
  }

  async function deleteFile(fileId) {
    if (!fileId) return false;
    const token = await getAccessToken();
    const res = await fetch(
      `${DRIVE_API}/${encodeURIComponent(fileId)}?supportsAllDrives=true`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      }
    );
    if (res.status === 404 || res.status === 204 || res.ok) return true;
    const data = await res.json().catch(() => ({}));
    throw new Error(`Xóa file trên Google Drive thất bại: ${data?.error?.message || res.status}`);
  }

  async function listFiles(subfolder = 'backups', pageSize = 20) {
    const token = await getAccessToken();
    const parentId = await ensureSubfolder(subfolder);
    const q = `'${parentId}' in parents and trashed = false`;
    const url = `${DRIVE_API}?q=${encodeURIComponent(q)}&orderBy=createdTime%20desc&pageSize=${Math.min(100, pageSize)}&fields=files(id,name,mimeType,size,createdTime,webViewLink)&supportsAllDrives=true&includeItemsFromAllDrives=true`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(`Không thể liệt kê file trên Google Drive (${res.status}).`);
    }
    return data.files || [];
  }

  return {
    isEnabled,
    getStatus,
    ensureSubfolder,
    uploadBuffer,
    downloadStream,
    deleteFile,
    listFiles
  };
}

module.exports = { createDriveStorage };
