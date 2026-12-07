const express = require('express');
const { slugify, safeParseJson } = require('../taxonomy');
const { hasPermission } = require('../auth');
const { sanitizeHtml } = require('../security');

function serializePost(row, tags = []) {
  return {
    ...row,
    faqs: safeParseJson(row.faqs_json, []),
    related_product_ids: safeParseJson(row.related_product_ids_json, []),
    tags,
    tag_ids: tags.map(t => t.id)
  };
}

function createPostsRouter(db, auth, tax, cache) {
  const router = express.Router();

  router.get('/', auth.requireAuth, auth.requirePermission('posts:read'), (req, res) => {
    const { q, post_type, status, taxonomy_id } = req.query;
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
    const offset = (page - 1) * limit;
    const where = [];
    const params = [];

    if (q) {
      where.push('(p.title LIKE ? OR p.excerpt LIKE ? OR p.geo_region LIKE ?)');
      const like = `%${q}%`;
      params.push(like, like, like);
    }
    if (post_type) {
      where.push('p.post_type = ?');
      params.push(post_type);
    }
    if (status) {
      where.push('p.status = ?');
      params.push(status);
    }
    if (taxonomy_id) {
      const descIds = tax.getDescendantIds(Number(taxonomy_id));
      if (descIds.length) {
        const ph = descIds.map(() => '?').join(',');
        where.push(`EXISTS (SELECT 1 FROM entity_tags et WHERE et.entity_type = 'post' AND et.entity_id = p.id AND et.taxonomy_id IN (${ph}))`);
        params.push(...descIds);
      } else {
        return res.json({ items: [], pagination: { page, limit, total: 0, totalPages: 1 } });
      }
    }

    const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const total = db.prepare(`SELECT COUNT(*) as c FROM posts p ${whereSql}`).get(...params).c;

    const rows = db.prepare(`
      SELECT p.*, u.full_name as author_name
      FROM posts p
      LEFT JOIN users u ON u.id = p.author_id
      ${whereSql}
      ORDER BY p.updated_at DESC
      LIMIT ? OFFSET ?
    `).all(...params, limit, offset);
    const tagsMap = tax.getTagsMap('post', rows.map(r => r.id));

    res.json({
      items: rows.map(r => serializePost(r, tagsMap[r.id] || [])),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) }
    });
  });

  router.get('/:id', auth.requireAuth, auth.requirePermission('posts:read'), (req, res) => {
    const row = db.prepare('SELECT * FROM posts WHERE id = ? OR slug = ?').get(req.params.id, req.params.id);
    if (!row) return res.status(404).json({ error: 'Không tìm thấy bài viết.' });
    res.json({ item: serializePost(row, tax.getEntityTags('post', row.id)) });
  });

  router.post('/', auth.requireAuth, auth.requirePermission('posts:write'), (req, res) => {
    const d = req.body || {};
    if (!d.title) return res.status(400).json({ error: 'Vui lòng nhập tiêu đề bài viết.' });

    const id = d.id ? String(d.id).trim() : `post-${Date.now().toString(36)}`;
    let slug = slugify(d.slug || d.title);
    if (db.prepare('SELECT id FROM posts WHERE slug = ?').get(slug)) {
      slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
    }

    let status = d.status || 'draft';
    if (status === 'published' && !hasPermission(req.user.role, 'posts:publish')) {
      status = 'pending_review';
    }

    try {
      db.prepare(`
        INSERT INTO posts (
          id, post_type, title, slug, cover_img, excerpt, content_html, read_time,
          geo_region, ai_summary, faqs_json, related_product_ids_json,
          seo_title, seo_description, seo_keywords, status, author_id, published_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CASE WHEN ? = 'published' THEN CURRENT_TIMESTAMP ELSE NULL END)
      `).run(
        id, d.post_type || 'blog', String(d.title).trim(), slug, d.cover_img || '',
        d.excerpt || '', sanitizeHtml(d.content_html || ''), d.read_time || '5 phút đọc',
        d.geo_region || '', d.ai_summary || '', JSON.stringify(d.faqs || []),
        JSON.stringify(d.related_product_ids || []),
        d.seo_title || `${d.title} | Ulife.vn`, d.seo_description || d.excerpt || '',
        d.seo_keywords || '', status, req.user.id, status
      );

      if (Array.isArray(d.tag_ids)) {
        tax.setEntityTags('post', id, d.tag_ids);
      }

      auth.logAudit(req, 'create', 'post', id, `Tạo bài viết "${d.title}" (${status})`);
      if (cache) cache.invalidate();
      const created = db.prepare('SELECT * FROM posts WHERE id = ?').get(id);
      res.status(201).json({ item: serializePost(created, tax.getEntityTags('post', id)) });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.put('/:id', auth.requireAuth, auth.requirePermission('posts:write'), (req, res) => {
    const existing = db.prepare('SELECT * FROM posts WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy bài viết.' });

    if (req.user.role === 'author' && existing.author_id !== req.user.id) {
      return res.status(403).json({ error: 'Nhân viên đăng bài chỉ được sửa bài viết của chính mình.' });
    }

    const d = req.body || {};
    let status = d.status !== undefined ? d.status : existing.status;
    if (status === 'published' && !hasPermission(req.user.role, 'posts:publish')) {
      status = 'pending_review';
    }
    const nextSlug = d.slug !== undefined ? slugify(d.slug || d.title || existing.title) : existing.slug;

    try {
      db.prepare(`
        UPDATE posts SET
          post_type = ?, title = ?, slug = ?, cover_img = ?, excerpt = ?, content_html = ?,
          read_time = ?, geo_region = ?, ai_summary = ?, faqs_json = ?,
          related_product_ids_json = ?, seo_title = ?, seo_description = ?, seo_keywords = ?,
          status = ?, published_at = COALESCE(published_at, CASE WHEN ? = 'published' THEN CURRENT_TIMESTAMP ELSE NULL END),
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(
        d.post_type || existing.post_type,
        d.title !== undefined ? String(d.title).trim() : existing.title,
        nextSlug,
        d.cover_img !== undefined ? d.cover_img : existing.cover_img,
        d.excerpt !== undefined ? d.excerpt : existing.excerpt,
        d.content_html !== undefined ? sanitizeHtml(d.content_html) : existing.content_html,
        d.read_time !== undefined ? d.read_time : existing.read_time,
        d.geo_region !== undefined ? d.geo_region : existing.geo_region,
        d.ai_summary !== undefined ? d.ai_summary : existing.ai_summary,
        d.faqs !== undefined ? JSON.stringify(d.faqs) : existing.faqs_json,
        d.related_product_ids !== undefined ? JSON.stringify(d.related_product_ids) : existing.related_product_ids_json,
        d.seo_title !== undefined ? d.seo_title : existing.seo_title,
        d.seo_description !== undefined ? d.seo_description : existing.seo_description,
        d.seo_keywords !== undefined ? d.seo_keywords : existing.seo_keywords,
        status, status, existing.id
      );

      if (Array.isArray(d.tag_ids)) {
        tax.setEntityTags('post', existing.id, d.tag_ids);
      }

      auth.logAudit(req, 'update', 'post', existing.id, `Cập nhật bài viết "${d.title || existing.title}" (${status})`);
      if (cache) cache.invalidate();
      const updated = db.prepare('SELECT * FROM posts WHERE id = ?').get(existing.id);
      res.json({ item: serializePost(updated, tax.getEntityTags('post', existing.id)) });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.delete('/:id', auth.requireAuth, auth.requirePermission('posts:delete'), (req, res) => {
    const existing = db.prepare('SELECT id, title FROM posts WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy bài viết.' });
    db.prepare("DELETE FROM entity_tags WHERE entity_type = 'post' AND entity_id = ?").run(existing.id);
    db.prepare('DELETE FROM posts WHERE id = ?').run(existing.id);
    auth.logAudit(req, 'delete', 'post', existing.id, `Xóa bài viết "${existing.title}"`);
    if (cache) cache.invalidate();
    res.json({ ok: true });
  });

  return router;
}

module.exports = { createPostsRouter, serializePost };
