const express = require('express');
const { buildTaxonomyTree } = require('../taxonomy');

function createTaxonomyRouter(db, auth, tax, cache) {
  const router = express.Router();

  router.get('/', auth.requireAuth, auth.requirePermission('taxonomy:read'), (req, res) => {
    const scope = req.query.scope || null;
    const flat = tax.getAll(scope);

    // Count directly attached items per taxonomy
    const countRows = db.prepare(`
      SELECT taxonomy_id, COUNT(*) as c FROM entity_tags GROUP BY taxonomy_id
    `).all();
    const directCount = {};
    for (const r of countRows) directCount[r.taxonomy_id] = r.c;

    const enriched = flat.map(node => ({
      ...node,
      direct_count: directCount[node.id] || 0
    }));

    res.json({
      items: enriched,
      tree: buildTaxonomyTree(enriched)
    });
  });

  router.get('/:id/spec-template', auth.requireAuth, auth.requirePermission('taxonomy:read'), (req, res) => {
    const specs = tax.getInheritedSpecTemplate(Number(req.params.id));
    const ancestors = tax.getAncestors(Number(req.params.id));
    res.json({ specs, ancestors });
  });

  router.post('/', auth.requireAuth, auth.requirePermission('taxonomy:write'), (req, res) => {
    try {
      if (!req.body || !req.body.name) {
        return res.status(400).json({ error: 'Vui lòng nhập tên danh mục / tag.' });
      }
      const created = tax.createNode(req.body);
      auth.logAudit(req, 'create', 'taxonomy', created.id, `Tạo tag ${created.scope}:${created.path}`);
      if (cache) cache.invalidate();
      res.status(201).json({ item: created });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.put('/:id', auth.requireAuth, auth.requirePermission('taxonomy:write'), (req, res) => {
    try {
      const updated = tax.updateNode(Number(req.params.id), req.body || {});
      auth.logAudit(req, 'update', 'taxonomy', updated.id, `Cập nhật tag ${updated.scope}:${updated.path}`);
      if (cache) cache.invalidate();
      res.json({ item: updated });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.delete('/:id', auth.requireAuth, auth.requirePermission('taxonomy:delete'), (req, res) => {
    try {
      const deleted = tax.deleteNode(Number(req.params.id));
      auth.logAudit(req, 'delete', 'taxonomy', deleted.id, `Xóa tag ${deleted.scope}:${deleted.path}`);
      if (cache) cache.invalidate();
      res.json({ ok: true, deleted });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  return router;
}

module.exports = { createTaxonomyRouter };
