const express = require('express');
const { slugify, safeParseJson } = require('../taxonomy');
const { hasPermission } = require('../auth');
const { sanitizeHtml } = require('../security');

function serializeProduct(row, tags = [], landingPage = null) {
  return {
    ...row,
    online_exclusive: !!row.online_exclusive,
    gallery: safeParseJson(row.gallery_json, []),
    swatches: safeParseJson(row.swatches_json, []),
    sizes: safeParseJson(row.sizes_json, []),
    specs: safeParseJson(row.specs_json, []),
    geo_tags: safeParseJson(row.geo_tags_json, []),
    faqs: safeParseJson(row.faqs_json, []),
    cta_config: safeParseJson(row.cta_config_json, {}),
    tags,
    tag_ids: tags.map(t => t.id),
    landing_page: landingPage
  };
}

function createProductsRouter(db, auth, tax, cache) {
  const router = express.Router();

  router.get('/', auth.requireAuth, auth.requirePermission('products:read'), (req, res) => {
    const { q, status, taxonomy_id, product_type } = req.query;
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
    const offset = (page - 1) * limit;
    const where = [];
    const params = [];

    if (q) {
      where.push('(p.name LIKE ? OR p.sku LIKE ? OR p.id LIKE ? OR p.tagline LIKE ?)');
      const like = `%${q}%`;
      params.push(like, like, like, like);
    }
    if (status) {
      where.push('p.status = ?');
      params.push(status);
    }
    if (product_type) {
      where.push('p.product_type = ?');
      params.push(product_type);
    }
    if (taxonomy_id) {
      const descIds = tax.getDescendantIds(Number(taxonomy_id));
      if (descIds.length) {
        const ph = descIds.map(() => '?').join(',');
        where.push(`EXISTS (SELECT 1 FROM entity_tags et WHERE et.entity_type = 'product' AND et.entity_id = p.id AND et.taxonomy_id IN (${ph}))`);
        params.push(...descIds);
      } else {
        return res.json({ items: [], pagination: { page, limit, total: 0, totalPages: 1 } });
      }
    }

    const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const total = db.prepare(`SELECT COUNT(*) as c FROM products p ${whereSql}`).get(...params).c;

    const sql = `
      SELECT p.*, u.full_name as author_name
      FROM products p
      LEFT JOIN users u ON u.id = p.author_id
      ${whereSql}
      ORDER BY p.updated_at DESC
      LIMIT ? OFFSET ?
    `;
    const rows = db.prepare(sql).all(...params, limit, offset);
    const ids = rows.map(r => r.id);
    const tagsMap = tax.getTagsMap('product', ids);

    // Map published landing pages linked to each product
    const lpRows = db.prepare('SELECT id, product_id, slug, title, status FROM landing_pages WHERE product_id IS NOT NULL').all();
    const lpByProd = {};
    for (const lp of lpRows) {
      if (!lpByProd[lp.product_id]) lpByProd[lp.product_id] = lp;
    }

    res.json({
      items: rows.map(r => serializeProduct(r, tagsMap[r.id] || [], lpByProd[r.id] || null)),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) }
    });
  });

  router.get('/:id', auth.requireAuth, auth.requirePermission('products:read'), (req, res) => {
    const row = db.prepare('SELECT * FROM products WHERE id = ? OR slug = ?').get(req.params.id, req.params.id);
    if (!row) return res.status(404).json({ error: 'Không tìm thấy sản phẩm.' });
    const tags = tax.getEntityTags('product', row.id);
    const lp = db.prepare('SELECT id, slug, title, status FROM landing_pages WHERE product_id = ? LIMIT 1').get(row.id) || null;
    res.json({ item: serializeProduct(row, tags, lp) });
  });

  router.post('/', auth.requireAuth, auth.requirePermission('products:write'), (req, res) => {
    const d = req.body || {};
    if (!d.name) return res.status(400).json({ error: 'Vui lòng nhập tên sản phẩm.' });

    const id = d.id ? String(d.id).trim() : `UL-${Date.now().toString(36).toUpperCase()}`;
    let slug = slugify(d.slug || d.name);
    if (db.prepare('SELECT id FROM products WHERE slug = ?').get(slug)) {
      slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
    }

    // Authors cannot self-publish directly
    let status = d.status || 'draft';
    if (status === 'published' && !hasPermission(req.user.role, 'products:publish')) {
      status = 'pending_review';
    }

    const salePrice = Number(d.sale_price || 0);
    const comparePrice = Number(d.compare_price || salePrice);
    const discountPct = d.discount_pct !== undefined
      ? Number(d.discount_pct)
      : (comparePrice > salePrice && comparePrice > 0 ? Math.round((1 - salePrice / comparePrice) * 100) : 0);

    try {
      db.prepare(`
        INSERT INTO products (
          id, sku, name, slug, tagline, product_type, sale_price, compare_price, discount_pct,
          online_exclusive, stock_status, sold_count, rating, review_count, main_img,
          gallery_json, swatches_json, sizes_json, material, short_description, detail_html,
          specs_json, geo_tags_json, seo_title, seo_description, seo_keywords, ai_summary,
          faqs_json, cta_config_json, status, author_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id, d.sku || id, String(d.name).trim(), slug, d.tagline || '', d.product_type || 'physical',
        salePrice, comparePrice, discountPct, d.online_exclusive ? 1 : 0, d.stock_status || 'in_stock',
        Number(d.sold_count || 0), Number(d.rating || 5), Number(d.review_count || 0),
        d.main_img || '', JSON.stringify(d.gallery || []), JSON.stringify(d.swatches || []),
        JSON.stringify(d.sizes || []), d.material || '', d.short_description || '', sanitizeHtml(d.detail_html || ''),
        JSON.stringify(d.specs || []), JSON.stringify(d.geo_tags || []),
        d.seo_title || `${d.name} | Ulife.vn`, d.seo_description || d.short_description || '',
        d.seo_keywords || '', d.ai_summary || '', JSON.stringify(d.faqs || []),
        JSON.stringify(d.cta_config || {}), status, req.user.id
      );

      if (Array.isArray(d.tag_ids)) {
        tax.setEntityTags('product', id, d.tag_ids);
      }

      auth.logAudit(req, 'create', 'product', id, `Tạo sản phẩm "${d.name}" (${status})`);
      if (cache) cache.invalidate();
      const created = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
      res.status(201).json({ item: serializeProduct(created, tax.getEntityTags('product', id)) });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.put('/:id', auth.requireAuth, auth.requirePermission('products:write'), (req, res) => {
    const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy sản phẩm.' });

    // Authors can only edit their own non-published drafts/pending items
    if (req.user.role === 'author' && existing.author_id !== req.user.id) {
      return res.status(403).json({ error: 'Nhân viên đăng bài chỉ được sửa sản phẩm do chính mình tạo.' });
    }

    const d = req.body || {};
    let status = d.status !== undefined ? d.status : existing.status;
    if (status === 'published' && !hasPermission(req.user.role, 'products:publish')) {
      status = 'pending_review';
    }

    const salePrice = d.sale_price !== undefined ? Number(d.sale_price) : existing.sale_price;
    const comparePrice = d.compare_price !== undefined ? Number(d.compare_price) : existing.compare_price;
    const discountPct = d.discount_pct !== undefined
      ? Number(d.discount_pct)
      : (comparePrice > salePrice && comparePrice > 0 ? Math.round((1 - salePrice / comparePrice) * 100) : existing.discount_pct);

    const nextSlug = d.slug !== undefined ? slugify(d.slug || d.name || existing.name) : existing.slug;

    try {
      db.prepare(`
        UPDATE products SET
          sku = ?, name = ?, slug = ?, tagline = ?, product_type = ?,
          sale_price = ?, compare_price = ?, discount_pct = ?, online_exclusive = ?,
          stock_status = ?, main_img = ?, gallery_json = ?, swatches_json = ?, sizes_json = ?,
          material = ?, short_description = ?, detail_html = ?, specs_json = ?,
          geo_tags_json = ?, seo_title = ?, seo_description = ?, seo_keywords = ?,
          ai_summary = ?, faqs_json = ?, cta_config_json = ?, status = ?,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(
        d.sku !== undefined ? d.sku : existing.sku,
        d.name !== undefined ? String(d.name).trim() : existing.name,
        nextSlug,
        d.tagline !== undefined ? d.tagline : existing.tagline,
        d.product_type !== undefined ? d.product_type : existing.product_type,
        salePrice, comparePrice, discountPct,
        d.online_exclusive !== undefined ? (d.online_exclusive ? 1 : 0) : existing.online_exclusive,
        d.stock_status !== undefined ? d.stock_status : existing.stock_status,
        d.main_img !== undefined ? d.main_img : existing.main_img,
        d.gallery !== undefined ? JSON.stringify(d.gallery) : existing.gallery_json,
        d.swatches !== undefined ? JSON.stringify(d.swatches) : existing.swatches_json,
        d.sizes !== undefined ? JSON.stringify(d.sizes) : existing.sizes_json,
        d.material !== undefined ? d.material : existing.material,
        d.short_description !== undefined ? d.short_description : existing.short_description,
        d.detail_html !== undefined ? sanitizeHtml(d.detail_html) : existing.detail_html,
        d.specs !== undefined ? JSON.stringify(d.specs) : existing.specs_json,
        d.geo_tags !== undefined ? JSON.stringify(d.geo_tags) : existing.geo_tags_json,
        d.seo_title !== undefined ? d.seo_title : existing.seo_title,
        d.seo_description !== undefined ? d.seo_description : existing.seo_description,
        d.seo_keywords !== undefined ? d.seo_keywords : existing.seo_keywords,
        d.ai_summary !== undefined ? d.ai_summary : existing.ai_summary,
        d.faqs !== undefined ? JSON.stringify(d.faqs) : existing.faqs_json,
        d.cta_config !== undefined ? JSON.stringify(d.cta_config) : existing.cta_config_json,
        status,
        existing.id
      );

      if (Array.isArray(d.tag_ids)) {
        tax.setEntityTags('product', existing.id, d.tag_ids);
      }

      auth.logAudit(req, 'update', 'product', existing.id, `Cập nhật sản phẩm "${d.name || existing.name}" (${status})`);
      if (cache) cache.invalidate();
      const updated = db.prepare('SELECT * FROM products WHERE id = ?').get(existing.id);
      res.json({ item: serializeProduct(updated, tax.getEntityTags('product', existing.id)) });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.delete('/:id', auth.requireAuth, auth.requirePermission('products:delete'), (req, res) => {
    const existing = db.prepare('SELECT id, name FROM products WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy sản phẩm.' });
    db.prepare("DELETE FROM entity_tags WHERE entity_type = 'product' AND entity_id = ?").run(existing.id);
    db.prepare('DELETE FROM products WHERE id = ?').run(existing.id);
    auth.logAudit(req, 'delete', 'product', existing.id, `Xóa sản phẩm "${existing.name}"`);
    if (cache) cache.invalidate();
    res.json({ ok: true });
  });

  return router;
}

module.exports = { createProductsRouter, serializeProduct };
