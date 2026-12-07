const crypto = require('node:crypto');

const DEFAULT_JWT_SECRET = 'ulife-cms-secret-key-2026-change-me';
const TOKEN_TTL_SEC = 60 * 60 * 24 * 7; // 7 days

let warnedDefaultSecret = false;
function getJwtSecret() {
  const secret = process.env.JWT_SECRET || DEFAULT_JWT_SECRET;
  if (
    !warnedDefaultSecret &&
    process.env.NODE_ENV === 'production' &&
    (secret === DEFAULT_JWT_SECRET || secret.length < 24)
  ) {
    warnedDefaultSecret = true;
    console.warn('[SECURITY WARNING] JWT_SECRET đang dùng giá trị mặc định hoặc quá ngắn trên môi trường production!');
  }
  return secret;
}

// Role-Based Access Control (RBAC) permission matrix
const ROLE_PERMISSIONS = {
  super_admin: ['*'],
  editor: [
    'dashboard:read',
    'taxonomy:read', 'taxonomy:write', 'taxonomy:delete',
    'products:read', 'products:write', 'products:publish', 'products:delete',
    'posts:read', 'posts:write', 'posts:publish', 'posts:delete',
    'media:read', 'media:write', 'media:delete',
    'gallery:read', 'gallery:write', 'gallery:delete',
    'landing:read', 'landing:write', 'landing:publish', 'landing:delete',
    'leads:read', 'leads:write',
    'settings:read'
  ],
  author: [
    'dashboard:read',
    'taxonomy:read',
    'products:read', 'products:write',
    'posts:read', 'posts:write',
    'media:read', 'media:write',
    'gallery:read', 'gallery:write',
    'landing:read', 'landing:write'
  ],
  sales: [
    'dashboard:read',
    'taxonomy:read',
    'products:read',
    'landing:read',
    'leads:read', 'leads:write', 'leads:export'
  ]
};

const ROLE_LABELS = {
  super_admin: 'Quản trị tối cao (Super Admin)',
  editor: 'Biên tập viên (Editor)',
  author: 'Nhân viên đăng bài (Author)',
  sales: 'Tư vấn & CSKH (Sales)'
};

function hasPermission(role, permission) {
  const perms = ROLE_PERMISSIONS[role] || [];
  return perms.includes('*') || perms.includes(permission);
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const derived = crypto.scryptSync(String(password), salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function base64UrlEncode(input) {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input) {
  return Buffer.from(input, 'base64url').toString('utf8');
}

function signToken(payload) {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const body = base64UrlEncode(JSON.stringify({
    ...payload,
    iat: now,
    exp: now + TOKEN_TTL_SEC
  }));
  const signature = crypto
    .createHmac('sha256', getJwtSecret())
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${signature}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expected = crypto
    .createHmac('sha256', getJwtSecret())
    .update(`${header}.${body}`)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(base64UrlDecode(body));
    if (parsed.exp && parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  cookieHeader.split(';').forEach(pair => {
    const idx = pair.indexOf('=');
    if (idx > 0) {
      const k = pair.slice(0, idx).trim();
      const v = decodeURIComponent(pair.slice(idx + 1).trim());
      out[k] = v;
    }
  });
  return out;
}

function createAuthMiddleware(db) {
  function extractUser(req) {
    let token = null;
    const authHeader = req.headers.authorization || '';
    if (authHeader.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
    } else {
      const cookies = parseCookies(req.headers.cookie);
      token = cookies.ulife_admin_token || null;
    }
    const payload = verifyToken(token);
    if (!payload || !payload.uid) return null;
    const user = db.prepare(
      'SELECT id, username, email, full_name, role, is_active FROM users WHERE id = ?'
    ).get(payload.uid);
    if (!user || !user.is_active) return null;
    return {
      ...user,
      permissions: ROLE_PERMISSIONS[user.role] || [],
      role_label: ROLE_LABELS[user.role] || user.role
    };
  }

  function requireAuth(req, res, next) {
    const user = extractUser(req);
    if (!user) {
      return res.status(401).json({ error: 'Vui lòng đăng nhập để truy cập hệ thống quản trị.' });
    }
    req.user = user;
    next();
  }

  function requirePermission(permission) {
    return (req, res, next) => {
      if (!req.user) {
        return res.status(401).json({ error: 'Chưa xác thực.' });
      }
      if (!hasPermission(req.user.role, permission)) {
        return res.status(403).json({
          error: `Tài khoản (${req.user.role_label}) không có quyền thực hiện thao tác "${permission}".`
        });
      }
      next();
    };
  }

  function logAudit(req, action, entityType, entityId, summary) {
    try {
      const u = req.user || {};
      db.prepare(`
        INSERT INTO audit_logs (user_id, username, action, entity_type, entity_id, summary)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(u.id || null, u.username || 'system', action, entityType, String(entityId || ''), summary || '');
    } catch {
      // Never block main workflow on audit log error
    }
  }

  return { extractUser, requireAuth, requirePermission, logAudit };
}

module.exports = {
  ROLE_PERMISSIONS,
  ROLE_LABELS,
  hasPermission,
  hashPassword,
  verifyPassword,
  signToken,
  verifyToken,
  parseCookies,
  createAuthMiddleware
};
