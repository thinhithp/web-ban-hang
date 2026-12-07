const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const express = require('express');
const { hashPassword, hasPermission, ROLE_LABELS, ROLE_PERMISSIONS } = require('../auth');

function createUsersRouter(db, auth, drive) {
  const router = express.Router();

  // Dashboard overview stats
  router.get('/dashboard', auth.requireAuth, auth.requirePermission('dashboard:read'), (req, res) => {
    const stats = {
      products: db.prepare('SELECT COUNT(*) as c FROM products').get().c,
      productsPublished: db.prepare("SELECT COUNT(*) as c FROM products WHERE status = 'published'").get().c,
      posts: db.prepare('SELECT COUNT(*) as c FROM posts').get().c,
      taxonomies: db.prepare('SELECT COUNT(*) as c FROM taxonomies').get().c,
      media: db.prepare('SELECT COUNT(*) as c FROM media').get().c,
      landingPages: db.prepare('SELECT COUNT(*) as c FROM landing_pages').get().c,
      landingPagesPublished: db.prepare("SELECT COUNT(*) as c FROM landing_pages WHERE status = 'published'").get().c,
      leadsTotal: db.prepare('SELECT COUNT(*) as c FROM leads_orders').get().c,
      leadsNew: db.prepare("SELECT COUNT(*) as c FROM leads_orders WHERE status = 'new'").get().c,
      totalRevenue: db.prepare("SELECT COALESCE(SUM(total_amount), 0) as s FROM leads_orders WHERE status != 'cancelled'").get().s,
      staffCount: db.prepare('SELECT COUNT(*) as c FROM users WHERE is_active = 1').get().c
    };

    const recentLeads = hasPermission(req.user.role, 'leads:read')
      ? db.prepare(`
          SELECT l.*, u.full_name as assignee_name
          FROM leads_orders l
          LEFT JOIN users u ON u.id = l.assigned_to
          ORDER BY l.created_at DESC LIMIT 8
        `).all()
      : [];

    const topLandingPages = db.prepare(`
      SELECT id, title, slug, template_id, status, view_count, lead_count, updated_at
      FROM landing_pages
      ORDER BY view_count DESC LIMIT 6
    `).all();

    const recentAudit = hasPermission(req.user.role, 'audit:read')
      ? db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 12').all()
      : [];

    res.json({ stats, recentLeads, topLandingPages, recentAudit });
  });

  // List staff users (Super Admin for full management; Sales/Editors can read light list for assignee dropdown)
  router.get('/users', auth.requireAuth, (req, res) => {
    const canManage = req.user.role === 'super_admin';
    const rows = canManage
      ? db.prepare('SELECT id, username, email, full_name, role, is_active, last_login_at, created_at FROM users ORDER BY id ASC').all()
      : db.prepare('SELECT id, username, full_name, role, is_active FROM users WHERE is_active = 1 ORDER BY id ASC').all();
    res.json({
      users: rows.map(u => ({ ...u, role_label: ROLE_LABELS[u.role] || u.role })),
      roles: Object.entries(ROLE_LABELS).map(([key, label]) => ({
        key, label, permissions: ROLE_PERMISSIONS[key] || []
      }))
    });
  });

  router.post('/users', auth.requireAuth, auth.requirePermission('users:write'), (req, res) => {
    const { username, email, full_name, password, role } = req.body || {};
    if (!username || !email || !full_name || !password) {
      return res.status(400).json({ error: 'Vui lòng điền đầy đủ username, email, họ tên và mật khẩu.' });
    }
    if (!ROLE_PERMISSIONS[role]) {
      return res.status(400).json({ error: 'Vai trò phân quyền không hợp lệ.' });
    }
    try {
      const info = db.prepare(`
        INSERT INTO users (username, email, full_name, password_hash, role, is_active)
        VALUES (?, ?, ?, ?, ?, 1)
      `).run(String(username).trim(), String(email).trim(), String(full_name).trim(), hashPassword(password), role);

      auth.logAudit(req, 'create', 'user', info.lastInsertRowid, `Tạo nhân viên ${username} (${role})`);
      const created = db.prepare('SELECT id, username, email, full_name, role, is_active, created_at FROM users WHERE id = ?').get(info.lastInsertRowid);
      res.status(201).json({ user: { ...created, role_label: ROLE_LABELS[created.role] } });
    } catch (err) {
      res.status(400).json({ error: err.message.includes('UNIQUE') ? 'Username hoặc Email đã tồn tại.' : err.message });
    }
  });

  router.put('/users/:id', auth.requireAuth, auth.requirePermission('users:write'), (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy nhân viên.' });

    const { email, full_name, role, is_active, password } = req.body || {};
    if (role && !ROLE_PERMISSIONS[role]) {
      return res.status(400).json({ error: 'Vai trò phân quyền không hợp lệ.' });
    }
    if (id === req.user.id && is_active === 0) {
      return res.status(400).json({ error: 'Không thể tự khóa tài khoản đang đăng nhập.' });
    }

    db.prepare(`
      UPDATE users
      SET email = ?, full_name = ?, role = ?, is_active = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(
      email !== undefined ? String(email).trim() : existing.email,
      full_name !== undefined ? String(full_name).trim() : existing.full_name,
      role || existing.role,
      is_active !== undefined ? (is_active ? 1 : 0) : existing.is_active,
      id
    );

    if (password && String(password).length >= 6) {
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(password), id);
    }

    auth.logAudit(req, 'update', 'user', id, `Cập nhật nhân viên ${existing.username}`);
    const updated = db.prepare('SELECT id, username, email, full_name, role, is_active, last_login_at, created_at FROM users WHERE id = ?').get(id);
    res.json({ user: { ...updated, role_label: ROLE_LABELS[updated.role] } });
  });

  router.delete('/users/:id', auth.requireAuth, auth.requirePermission('users:write'), (req, res) => {
    const id = Number(req.params.id);
    if (id === req.user.id) {
      return res.status(400).json({ error: 'Không thể tự xóa tài khoản đang đăng nhập.' });
    }
    const existing = db.prepare('SELECT username FROM users WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy nhân viên.' });
    db.prepare('DELETE FROM users WHERE id = ?').run(id);
    auth.logAudit(req, 'delete', 'user', id, `Xóa tài khoản ${existing.username}`);
    res.json({ ok: true });
  });

  router.get('/audit-logs', auth.requireAuth, auth.requirePermission('audit:read'), (req, res) => {
    const limit = Math.min(200, Math.max(10, Number(req.query.limit) || 60));
    const logs = db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT ?').all(limit);
    res.json({ logs });
  });

  // Storage status & Google Drive DB backups
  router.get('/storage', auth.requireAuth, auth.requirePermission('settings:read'), async (_req, res) => {
    const status = drive ? drive.getStatus() : { enabled: false, driver: 'local', authMode: 'none', folderId: '', folderUrl: '' };
    let backups = [];
    let backupError = '';
    if (status.enabled) {
      try {
        backups = await drive.listFiles('backups', 15);
      } catch (err) {
        backupError = err.message;
      }
    }
    res.json({ storage: status, backups, backupError });
  });

  router.post('/backup-db', auth.requireAuth, auth.requirePermission('settings:write'), async (req, res) => {
    if (!drive || !drive.isEnabled()) {
      return res.status(400).json({ error: 'Chưa bật Google Drive Storage (STORAGE_DRIVER=gdrive).' });
    }
    const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
    const fileName = `ulife-cms-backup-${stamp}.db`;
    const tmpSnap = path.join(os.tmpdir(), `ulife-snap-${Date.now()}-${Math.random().toString(36).slice(2)}.db`);
    try {
      // Atomic SQLite online snapshot without locking or leaving files on server
      const safePath = tmpSnap.replace(/'/g, "''");
      db.exec(`VACUUM INTO '${safePath}'`);
      const buf = fs.readFileSync(tmpSnap);
      const uploaded = await drive.uploadBuffer({
        buffer: buf,
        filename: fileName,
        mimeType: 'application/x-sqlite3',
        subfolder: 'backups'
      });
      auth.logAudit(req, 'backup', 'database', uploaded.id, `Sao lưu SQLite lên Google Drive: backups/${fileName}`);
      res.status(201).json({ ok: true, backup: uploaded });
    } catch (err) {
      res.status(500).json({ error: err.message || 'Sao lưu cơ sở dữ liệu thất bại.' });
    } finally {
      if (fs.existsSync(tmpSnap)) {
        try { fs.unlinkSync(tmpSnap); } catch {}
      }
    }
  });

  return router;
}

module.exports = { createUsersRouter };
