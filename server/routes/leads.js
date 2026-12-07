const crypto = require('node:crypto');
const express = require('express');
const { safeParseJson } = require('../taxonomy');
const { sanitizeCsvCell, validatePhone, validateEmail, createRateLimiter } = require('../security');

function generateOrderCode(type) {
  const now = new Date();
  const ymd = now.toISOString().slice(2, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${type === 'order' ? 'UL-ORD' : 'UL-LEAD'}-${ymd}-${rand}`;
}

function createLeadsRouter(db, auth) {
  const router = express.Router();
  const submitLimiter = createRateLimiter({
    windowMs: 10 * 60 * 1000,
    max: 25,
    message: 'Bạn đã gửi quá nhiều yêu cầu trong thời gian ngắn. Vui lòng thử lại sau ít phút.'
  });
  const trackLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: 60,
    message: 'Quá nhiều lượt ghi nhận kênh liên hệ.'
  });

  // PUBLIC endpoint: Receive consultation leads & quick orders from Landing Pages & Cart
  router.post('/public/submit', submitLimiter, (req, res) => {
    const d = req.body || {};
    const name = String(d.customer_name || '').trim();
    const phone = String(d.customer_phone || '').trim();
    const email = String(d.customer_email || '').trim();
    if (!name || !phone) {
      return res.status(400).json({ error: 'Vui lòng nhập Họ tên và Số điện thoại để Ulife liên hệ.' });
    }
    if (name.length < 2 || name.length > 120) {
      return res.status(400).json({ error: 'Họ tên không hợp lệ (2–120 ký tự).' });
    }
    if (!validatePhone(phone)) {
      return res.status(400).json({ error: 'Số điện thoại không đúng định dạng (9–15 chữ số).' });
    }
    if (!validateEmail(email)) {
      return res.status(400).json({ error: 'Địa chỉ email không đúng định dạng.' });
    }

    const recordType = d.record_type === 'order' ? 'order' : 'lead';
    const lpId = d.landing_page_id ? Number(d.landing_page_id) : null;

    let lpSlug = d.landing_page_slug || '';
    let prodId = d.product_id || '';
    let prodName = d.product_name || '';
    let matchedLpId = null;
    if (lpId) {
      const lp = db.prepare('SELECT id, slug, title, product_id FROM landing_pages WHERE id = ?').get(lpId);
      if (lp) {
        matchedLpId = lp.id;
        lpSlug = lpSlug || lp.slug;
        prodId = prodId || lp.product_id || '';
        prodName = prodName || lp.title;
      }
    }

    // Auto-assign to an active sales user if available
    const salesUser = db.prepare("SELECT id FROM users WHERE role = 'sales' AND is_active = 1 ORDER BY id ASC LIMIT 1").get();

    const insertStmt = db.prepare(`
      INSERT INTO leads_orders (
        code, record_type, status, customer_name, customer_phone, customer_email, channel,
        landing_page_id, landing_page_slug, product_id, product_name, selected_package,
        branch, preferred_date, quantity, total_amount, items_json, note,
        utm_source, utm_medium, utm_campaign, referrer_url, assigned_to
      ) VALUES (?, ?, 'new', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    let info = null;
    let code = '';
    for (let attempt = 0; attempt < 5; attempt++) {
      code = generateOrderCode(recordType);
      try {
        info = insertStmt.run(
          code, recordType, name, phone, email,
          d.channel || 'landing_form', matchedLpId, lpSlug, prodId, prodName,
          d.selected_package || '', d.branch || '', d.preferred_date || '',
          Math.max(1, Number(d.quantity || 1)), Math.max(0, Number(d.total_amount || 0)),
          JSON.stringify(Array.isArray(d.items) ? d.items : []), String(d.note || '').trim().slice(0, 1000),
          String(d.utm_source || '').slice(0, 120), String(d.utm_medium || '').slice(0, 120), String(d.utm_campaign || '').slice(0, 120),
          String(d.referrer_url || req.headers.referer || '').slice(0, 500),
          salesUser ? salesUser.id : null
        );
        break;
      } catch (err) {
        if (String(err.message || '').includes('UNIQUE') && attempt < 4) continue;
        return res.status(500).json({ error: 'Không thể lưu yêu cầu lúc này. Vui lòng thử lại.' });
      }
    }

    if (matchedLpId) {
      db.prepare('UPDATE landing_pages SET lead_count = lead_count + 1 WHERE id = ?').run(matchedLpId);
    }

    res.status(201).json({
      ok: true,
      id: info.lastInsertRowid,
      code,
      message: recordType === 'order'
        ? `Đặt hàng thành công! Mã đơn ${code}. Ulife sẽ xác nhận qua SĐT ${phone}.`
        : `Đăng ký tư vấn thành công! Mã yêu cầu ${code}. Chuyên viên Ulife sẽ liên hệ qua SĐT ${phone} trong ít phút.`
    });
  });

  // PUBLIC endpoint: Track contact channel clicks (Zalo / Messenger / Phone / Email)
  router.post('/public/track-channel', trackLimiter, (req, res) => {
    const { landing_page_id, channel } = req.body || {};
    if (landing_page_id) {
      try {
        db.prepare('UPDATE landing_pages SET lead_count = lead_count + 1 WHERE id = ?').run(Number(landing_page_id));
      } catch {}
    }
    res.json({ ok: true, channel: channel || 'unknown' });
  });

  // ADMIN: List leads & orders with filters + pagination
  router.get('/', auth.requireAuth, auth.requirePermission('leads:read'), (req, res) => {
    const { q, record_type, status, assigned_to, landing_page_slug } = req.query;
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
    const offset = (page - 1) * limit;
    const where = [];
    const params = [];

    if (q) {
      where.push('(l.code LIKE ? OR l.customer_name LIKE ? OR l.customer_phone LIKE ? OR l.customer_email LIKE ? OR l.product_name LIKE ?)');
      const like = `%${q}%`;
      params.push(like, like, like, like, like);
    }
    if (record_type) {
      where.push('l.record_type = ?');
      params.push(record_type);
    }
    if (status) {
      where.push('l.status = ?');
      params.push(status);
    }
    if (assigned_to) {
      where.push('l.assigned_to = ?');
      params.push(Number(assigned_to));
    }
    if (landing_page_slug) {
      where.push('l.landing_page_slug = ?');
      params.push(landing_page_slug);
    }

    const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const filteredTotal = db.prepare(`SELECT COUNT(*) as c FROM leads_orders l ${whereSql}`).get(...params).c;

    const rows = db.prepare(`
      SELECT l.*, u.full_name as assignee_name
      FROM leads_orders l
      LEFT JOIN users u ON u.id = l.assigned_to
      ${whereSql}
      ORDER BY l.created_at DESC
      LIMIT ? OFFSET ?
    `).all(...params, limit, offset);

    const summary = {
      total: db.prepare('SELECT COUNT(*) as c FROM leads_orders').get().c,
      newCount: db.prepare("SELECT COUNT(*) as c FROM leads_orders WHERE status = 'new'").get().c,
      contactedCount: db.prepare("SELECT COUNT(*) as c FROM leads_orders WHERE status = 'contacted'").get().c,
      qualifiedCount: db.prepare("SELECT COUNT(*) as c FROM leads_orders WHERE status = 'qualified'").get().c,
      wonCount: db.prepare("SELECT COUNT(*) as c FROM leads_orders WHERE status = 'won'").get().c
    };

    res.json({
      items: rows.map(r => ({ ...r, items: safeParseJson(r.items_json, []) })),
      summary,
      pagination: { page, limit, total: filteredTotal, totalPages: Math.max(1, Math.ceil(filteredTotal / limit)) }
    });
  });

  // ADMIN: Export CSV (Protected by leads:export + guarded against CSV formula injection)
  router.get('/export.csv', auth.requireAuth, auth.requirePermission('leads:export'), (req, res) => {
    const rows = db.prepare(`
      SELECT l.*, u.full_name as assignee_name
      FROM leads_orders l
      LEFT JOIN users u ON u.id = l.assigned_to
      ORDER BY l.created_at DESC
    `).all();
    const headers = [
      'Mã', 'Loại', 'Trạng thái', 'Khách hàng', 'SĐT', 'Email', 'Kênh',
      'Landing Page', 'Sản phẩm / Khóa học', 'Gói chọn', 'Chi nhánh',
      'Ngày hẹn', 'SL', 'Giá trị (VND)', 'UTM Source', 'UTM Campaign',
      'Phụ trách', 'Ghi chú khách', 'Ghi chú nội bộ', 'Ngày tạo'
    ];
    const lines = [headers.map(sanitizeCsvCell).join(',')];
    for (const r of rows) {
      lines.push([
        r.code, r.record_type, r.status, r.customer_name, r.customer_phone, r.customer_email,
        r.channel, r.landing_page_slug, r.product_name, r.selected_package, r.branch,
        r.preferred_date, r.quantity, r.total_amount, r.utm_source, r.utm_campaign,
        r.assignee_name || '', r.note, r.internal_notes, r.created_at
      ].map(sanitizeCsvCell).join(','));
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="ulife-leads-orders.csv"');
    res.send('\uFEFF' + lines.join('\r\n'));
  });

  // ADMIN: Update lead/order status, assignee, notes
  router.put('/:id', auth.requireAuth, auth.requirePermission('leads:write'), (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM leads_orders WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy đơn/lead.' });

    const d = req.body || {};
    db.prepare(`
      UPDATE leads_orders SET
        status = ?, assigned_to = ?, internal_notes = ?, total_amount = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(
      d.status || existing.status,
      d.assigned_to !== undefined ? (d.assigned_to ? Number(d.assigned_to) : null) : existing.assigned_to,
      d.internal_notes !== undefined ? d.internal_notes : existing.internal_notes,
      d.total_amount !== undefined ? Number(d.total_amount) : existing.total_amount,
      id
    );

    auth.logAudit(req, 'update', 'lead_order', existing.code, `Cập nhật ${existing.code} -> ${d.status || existing.status}`);
    const updated = db.prepare(`
      SELECT l.*, u.full_name as assignee_name
      FROM leads_orders l LEFT JOIN users u ON u.id = l.assigned_to
      WHERE l.id = ?
    `).get(id);
    res.json({ item: updated });
  });

  router.delete('/:id', auth.requireAuth, auth.requirePermission('users:write'), (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT code FROM leads_orders WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy đơn/lead.' });
    db.prepare('DELETE FROM leads_orders WHERE id = ?').run(id);
    auth.logAudit(req, 'delete', 'lead_order', existing.code, `Xóa đơn/lead ${existing.code}`);
    res.json({ ok: true });
  });

  return router;
}

module.exports = { createLeadsRouter };
