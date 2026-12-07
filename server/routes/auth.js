const express = require('express');
const { verifyPassword, hashPassword, signToken, ROLE_LABELS, ROLE_PERMISSIONS } = require('../auth');
const { safeParseJson } = require('../taxonomy');
const { createRateLimiter } = require('../security');

function createAuthRouter(db, auth, cache) {
  const router = express.Router();
  const loginLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 30,
    message: 'Quá nhiều lần thử đăng nhập. Vui lòng thử lại sau 15 phút.'
  });

  router.get('/config', (_req, res) => {
    const isProd = process.env.NODE_ENV === 'production';
    const showDemoAccounts = !isProd && process.env.SHOW_DEMO_ACCOUNTS !== 'false';
    res.json({ showDemoAccounts });
  });

  router.post('/login', loginLimiter, (req, res) => {
    const { username, password } = req.body || {};
    if (!username || !password) {
      return res.status(400).json({ error: 'Vui lòng nhập tên đăng nhập và mật khẩu.' });
    }
    const user = db.prepare('SELECT * FROM users WHERE (username = ? OR email = ?) LIMIT 1')
      .get(String(username).trim(), String(username).trim());
    if (!user || !verifyPassword(password, user.password_hash)) {
      return res.status(401).json({ error: 'Sai tên đăng nhập hoặc mật khẩu.' });
    }
    if (!user.is_active) {
      return res.status(403).json({ error: 'Tài khoản đã bị khóa. Liên hệ Quản trị viên.' });
    }

    db.prepare('UPDATE users SET last_login_at = CURRENT_TIMESTAMP WHERE id = ?').run(user.id);
    const token = signToken({ uid: user.id, role: user.role });

    const isSecure = Boolean(
      req.secure ||
      req.headers['x-forwarded-proto'] === 'https' ||
      process.env.NODE_ENV === 'production'
    );
    res.cookie('ulife_admin_token', token, {
      httpOnly: true,
      secure: isSecure,
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/'
    });

    req.user = user;
    auth.logAudit(req, 'login', 'user', user.id, `Đăng nhập (${ROLE_LABELS[user.role] || user.role})`);

    res.json({
      token,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        full_name: user.full_name,
        role: user.role,
        role_label: ROLE_LABELS[user.role] || user.role,
        permissions: ROLE_PERMISSIONS[user.role] || []
      }
    });
  });

  router.post('/logout', (req, res) => {
    res.clearCookie('ulife_admin_token', { path: '/' });
    res.json({ ok: true });
  });

  router.get('/me', auth.requireAuth, (req, res) => {
    res.json({ user: req.user, roles: ROLE_LABELS });
  });

  router.post('/change-password', auth.requireAuth, (req, res) => {
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword || String(newPassword).length < 6) {
      return res.status(400).json({ error: 'Mật khẩu mới tối thiểu 6 ký tự.' });
    }
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    if (!verifyPassword(currentPassword, user.password_hash)) {
      return res.status(400).json({ error: 'Mật khẩu hiện tại không chính xác.' });
    }
    db.prepare('UPDATE users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
      .run(hashPassword(newPassword), req.user.id);
    auth.logAudit(req, 'change_password', 'user', req.user.id, 'Đổi mật khẩu cá nhân');
    res.json({ ok: true });
  });

  router.get('/settings', auth.requireAuth, (req, res) => {
    const row = db.prepare("SELECT value_json FROM site_settings WHERE key = 'general'").get();
    res.json({ settings: safeParseJson(row && row.value_json, {}) });
  });

  router.put('/settings', auth.requireAuth, auth.requirePermission('settings:write'), (req, res) => {
    const settings = req.body || {};
    db.prepare("INSERT OR REPLACE INTO site_settings (key, value_json, updated_at) VALUES ('general', ?, CURRENT_TIMESTAMP)")
      .run(JSON.stringify(settings));
    auth.logAudit(req, 'update', 'settings', 'general', 'Cập nhật cài đặt website');
    if (cache) cache.invalidate();
    res.json({ ok: true, settings });
  });

  return router;
}

module.exports = { createAuthRouter };
