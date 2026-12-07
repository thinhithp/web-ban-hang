const express = require('express');
const path = require('node:path');
const fs = require('node:fs');
const multer = require('multer');
const { UPLOADS_DIR } = require('../db');
const { slugify, safeParseJson } = require('../taxonomy');

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const ALLOWED_IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif']);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const mimeOk = ALLOWED_IMAGE_MIMES.has(String(file.mimetype || '').toLowerCase());
    const extOk = !ext || ALLOWED_IMAGE_EXTS.has(ext);
    if (mimeOk && extOk) cb(null, true);
    else cb(new Error('Chỉ hỗ trợ ảnh raster an toàn (JPG, PNG, WEBP, GIF). Không hỗ trợ SVG để tránh rủi ro XSS.'));
  }
});

function buildSafeFilename(originalname) {
  const rawExt = path.extname(originalname || '.jpg').toLowerCase();
  const ext = ALLOWED_IMAGE_EXTS.has(rawExt) ? rawExt : '.jpg';
  const base = slugify(path.basename(originalname || 'image', rawExt)).slice(0, 48);
  return `${Date.now()}-${base}${ext}`;
}

function createMediaRouter(db, auth, tax, cache, drive) {
  const router = express.Router();

  router.get('/storage-status', auth.requireAuth, auth.requirePermission('media:read'), (_req, res) => {
    res.json({
      storage: drive ? drive.getStatus() : { enabled: false, driver: 'local', authMode: 'none', folderId: '', folderUrl: '' }
    });
  });

  // Media Library
  router.get('/', auth.requireAuth, auth.requirePermission('media:read'), (req, res) => {
    const { q, source } = req.query;
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 60));
    const offset = (page - 1) * limit;
    const where = [];
    const params = [];
    if (q) {
      where.push('(filename LIKE ? OR alt_text LIKE ? OR caption LIKE ?)');
      const like = `%${q}%`;
      params.push(like, like, like);
    }
    if (source) {
      where.push('source = ?');
      params.push(source);
    }
    const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const total = db.prepare(`SELECT COUNT(*) as c FROM media ${whereSql}`).get(...params).c;
    const items = db.prepare(`
      SELECT * FROM media
      ${whereSql}
      ORDER BY CASE WHEN source IN ('gdrive', 'upload') THEN 0 ELSE 1 END, id DESC
      LIMIT ? OFFSET ?
    `).all(...params, limit, offset);
    res.json({
      items,
      storage: drive ? drive.getStatus() : { enabled: false, driver: 'local', authMode: 'none' },
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) }
    });
  });

  router.post('/upload', auth.requireAuth, auth.requirePermission('media:write'), (req, res) => {
    upload.single('file')(req, res, async (err) => {
      if (err) return res.status(400).json({ error: err.message });
      if (!req.file || !req.file.buffer) return res.status(400).json({ error: 'Không tìm thấy file ảnh tải lên.' });

      const safeFilename = buildSafeFilename(req.file.originalname);
      const altText = (req.body && req.body.alt_text) || req.file.originalname.replace(/\.[^.]+$/, '');
      const caption = (req.body && req.body.caption) || '';

      try {
        let url = '';
        let source = 'upload';
        let driveFileId = '';

        if (drive && drive.isEnabled()) {
          const uploaded = await drive.uploadBuffer({
            buffer: req.file.buffer,
            filename: safeFilename,
            mimeType: req.file.mimetype || 'image/jpeg',
            subfolder: 'media'
          });
          driveFileId = uploaded.id;
          url = `/media/drive/${uploaded.id}`;
          source = 'gdrive';
        } else {
          if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
          fs.writeFileSync(path.join(UPLOADS_DIR, safeFilename), req.file.buffer);
          url = `uploads/${safeFilename}`;
          source = 'upload';
        }

        const info = db.prepare(`
          INSERT INTO media (filename, url, mime_type, size_bytes, alt_text, caption, source, drive_file_id, uploaded_by)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(safeFilename, url, req.file.mimetype, req.file.size, altText, caption, source, driveFileId, req.user.id);

        auth.logAudit(req, 'upload', 'media', info.lastInsertRowid, `Tải ảnh lên (${source}): ${safeFilename}`);
        const item = db.prepare('SELECT * FROM media WHERE id = ?').get(info.lastInsertRowid);
        res.status(201).json({ item });
      } catch (uploadErr) {
        res.status(500).json({ error: uploadErr.message || 'Lỗi tải ảnh lên bộ nhớ.' });
      }
    });
  });

  router.put('/:id', auth.requireAuth, auth.requirePermission('media:write'), (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM media WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy ảnh.' });
    const { alt_text, caption } = req.body || {};
    db.prepare('UPDATE media SET alt_text = ?, caption = ? WHERE id = ?')
      .run(alt_text !== undefined ? alt_text : existing.alt_text, caption !== undefined ? caption : existing.caption, id);
    res.json({ item: db.prepare('SELECT * FROM media WHERE id = ?').get(id) });
  });

  router.delete('/:id', auth.requireAuth, auth.requirePermission('media:delete'), async (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM media WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy ảnh.' });

    if (existing.source === 'gdrive' && existing.drive_file_id && drive && drive.isEnabled()) {
      try {
        await drive.deleteFile(existing.drive_file_id);
      } catch (delErr) {
        console.warn('Warning: failed to delete Google Drive file:', delErr.message);
      }
    } else if (existing.source === 'upload') {
      const fullPath = path.join(UPLOADS_DIR, existing.filename);
      if (fs.existsSync(fullPath)) {
        try { fs.unlinkSync(fullPath); } catch {}
      }
    }
    db.prepare('DELETE FROM media WHERE id = ?').run(id);
    auth.logAudit(req, 'delete', 'media', id, `Xóa media (${existing.source}) ${existing.filename}`);
    res.json({ ok: true });
  });

  // Gallery Lookbook CRUD
  router.get('/gallery/items', auth.requireAuth, auth.requirePermission('gallery:read'), (req, res) => {
    const rows = db.prepare('SELECT * FROM gallery_items ORDER BY updated_at DESC').all();
    const tagsMap = tax.getTagsMap('gallery', rows.map(r => r.id));
    res.json({
      items: rows.map(r => ({
        ...r,
        tagged_product_ids: safeParseJson(r.tagged_product_ids_json, []),
        tags: tagsMap[r.id] || [],
        tag_ids: (tagsMap[r.id] || []).map(t => t.id)
      }))
    });
  });

  router.post('/gallery/items', auth.requireAuth, auth.requirePermission('gallery:write'), (req, res) => {
    const d = req.body || {};
    if (!d.title || !d.img) return res.status(400).json({ error: 'Vui lòng nhập tiêu đề và chọn hình ảnh.' });
    const id = d.id || `gal-${Date.now().toString(36)}`;
    db.prepare(`
      INSERT INTO gallery_items (id, title, location, season, ratio, img, caption, seo_keywords, tagged_product_ids_json, status, author_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, String(d.title).trim(), d.location || '', d.season || '', d.ratio || 'tall',
      d.img, d.caption || '', d.seo_keywords || '',
      JSON.stringify(d.tagged_product_ids || []), d.status || 'published', req.user.id
    );
    if (Array.isArray(d.tag_ids)) tax.setEntityTags('gallery', id, d.tag_ids);
    auth.logAudit(req, 'create', 'gallery', id, `Thêm ảnh Lookbook "${d.title}"`);
    if (cache) cache.invalidate();
    res.status(201).json({ item: db.prepare('SELECT * FROM gallery_items WHERE id = ?').get(id) });
  });

  router.put('/gallery/items/:id', auth.requireAuth, auth.requirePermission('gallery:write'), (req, res) => {
    const existing = db.prepare('SELECT * FROM gallery_items WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy mục ảnh.' });
    const d = req.body || {};
    db.prepare(`
      UPDATE gallery_items SET
        title = ?, location = ?, season = ?, ratio = ?, img = ?, caption = ?,
        seo_keywords = ?, tagged_product_ids_json = ?, status = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(
      d.title !== undefined ? d.title : existing.title,
      d.location !== undefined ? d.location : existing.location,
      d.season !== undefined ? d.season : existing.season,
      d.ratio !== undefined ? d.ratio : existing.ratio,
      d.img !== undefined ? d.img : existing.img,
      d.caption !== undefined ? d.caption : existing.caption,
      d.seo_keywords !== undefined ? d.seo_keywords : existing.seo_keywords,
      d.tagged_product_ids !== undefined ? JSON.stringify(d.tagged_product_ids) : existing.tagged_product_ids_json,
      d.status !== undefined ? d.status : existing.status,
      existing.id
    );
    if (Array.isArray(d.tag_ids)) tax.setEntityTags('gallery', existing.id, d.tag_ids);
    auth.logAudit(req, 'update', 'gallery', existing.id, `Cập nhật ảnh Lookbook "${d.title || existing.title}"`);
    if (cache) cache.invalidate();
    res.json({ item: db.prepare('SELECT * FROM gallery_items WHERE id = ?').get(existing.id) });
  });

  router.delete('/gallery/items/:id', auth.requireAuth, auth.requirePermission('gallery:delete'), (req, res) => {
    const existing = db.prepare('SELECT id, title FROM gallery_items WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy mục ảnh.' });
    db.prepare("DELETE FROM entity_tags WHERE entity_type = 'gallery' AND entity_id = ?").run(existing.id);
    db.prepare('DELETE FROM gallery_items WHERE id = ?').run(existing.id);
    auth.logAudit(req, 'delete', 'gallery', existing.id, `Xóa ảnh Lookbook "${existing.title}"`);
    if (cache) cache.invalidate();
    res.json({ ok: true });
  });

  return router;
}

module.exports = { createMediaRouter };
