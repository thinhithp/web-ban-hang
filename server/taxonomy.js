// Hierarchical N-level Taxonomy & Tag Engine (Materialized Path)

function slugify(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'muc';
}

function buildTaxonomyTree(flatRows) {
  const byId = new Map();
  const roots = [];
  flatRows.forEach(row => {
    byId.set(row.id, {
      ...row,
      spec_template: safeParseJson(row.spec_template_json, []),
      children: []
    });
  });
  flatRows.forEach(row => {
    const node = byId.get(row.id);
    if (row.parent_id && byId.has(row.parent_id)) {
      byId.get(row.parent_id).children.push(node);
    } else {
      roots.push(node);
    }
  });
  return roots;
}

function safeParseJson(str, fallback) {
  if (!str) return fallback;
  try { return JSON.parse(str); } catch { return fallback; }
}

function createTaxonomyService(db) {
  function getAll(scope = null) {
    const rows = scope
      ? db.prepare('SELECT * FROM taxonomies WHERE scope = ? ORDER BY depth ASC, sort_order ASC, name ASC').all(scope)
      : db.prepare('SELECT * FROM taxonomies ORDER BY scope ASC, depth ASC, sort_order ASC, name ASC').all();
    return rows.map(r => ({
      ...r,
      spec_template: safeParseJson(r.spec_template_json, []),
      segments: r.path.split('/').filter(Boolean)
    }));
  }

  function getById(id) {
    const row = db.prepare('SELECT * FROM taxonomies WHERE id = ?').get(Number(id));
    if (!row) return null;
    return {
      ...row,
      spec_template: safeParseJson(row.spec_template_json, [])
    };
  }

  function getByPath(scope, rawPath) {
    const clean = '/' + String(rawPath || '').replace(/^\/+|\/+$/g, '');
    const row = db.prepare('SELECT * FROM taxonomies WHERE scope = ? AND path = ?').get(scope, clean);
    if (!row) return null;
    return { ...row, spec_template: safeParseJson(row.spec_template_json, []) };
  }

  function getBySlug(scope, slug) {
    const row = db.prepare('SELECT * FROM taxonomies WHERE scope = ? AND slug = ? ORDER BY depth ASC LIMIT 1').get(scope, slug);
    if (!row) return null;
    return { ...row, spec_template: safeParseJson(row.spec_template_json, []) };
  }

  // Returns taxonomy + all descendant IDs (so filtering a parent tag includes all deep child tags!)
  function getDescendantIds(taxonomyId) {
    const node = getById(taxonomyId);
    if (!node) return [];
    const rows = db.prepare(`
      SELECT id FROM taxonomies
      WHERE scope = ? AND (path = ? OR path LIKE ?)
    `).all(node.scope, node.path, `${node.path}/%`);
    return rows.map(r => r.id);
  }

  // Returns ancestor breadcrumb chain from root down to node
  function getAncestors(taxonomyId) {
    const node = getById(taxonomyId);
    if (!node) return [];
    const segments = node.path.split('/').filter(Boolean);
    const paths = [];
    let acc = '';
    for (const seg of segments) {
      acc += '/' + seg;
      paths.push(acc);
    }
    if (!paths.length) return [];
    const placeholders = paths.map(() => '?').join(',');
    return db.prepare(`
      SELECT id, scope, parent_id, name, slug, path, depth
      FROM taxonomies
      WHERE scope = ? AND path IN (${placeholders})
      ORDER BY depth ASC
    `).all(node.scope, ...paths);
  }

  // Recomputes materialized path & depth for a node and all its descendants
  function recomputeSubtreePaths(nodeId) {
    const node = db.prepare('SELECT * FROM taxonomies WHERE id = ?').get(nodeId);
    if (!node) return;
    let newPath = `/${node.slug}`;
    let newDepth = 0;
    if (node.parent_id) {
      const parent = db.prepare('SELECT path, depth FROM taxonomies WHERE id = ?').get(node.parent_id);
      if (parent) {
        newPath = `${parent.path}/${node.slug}`;
        newDepth = parent.depth + 1;
      }
    }
    db.prepare('UPDATE taxonomies SET path = ?, depth = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
      .run(newPath, newDepth, node.id);

    const children = db.prepare('SELECT id FROM taxonomies WHERE parent_id = ?').all(node.id);
    for (const child of children) {
      recomputeSubtreePaths(child.id);
    }
  }

  function createNode(data) {
    const scope = data.scope || 'product';
    const parentId = data.parent_id ? Number(data.parent_id) : null;
    const slug = slugify(data.slug || data.name);
    let path = `/${slug}`;
    let depth = 0;

    if (parentId) {
      const parent = db.prepare('SELECT * FROM taxonomies WHERE id = ?').get(parentId);
      if (!parent) throw new Error('Danh mục cha không tồn tại.');
      if (parent.scope !== scope) throw new Error('Danh mục cha phải cùng nhóm phạm vi (scope).');
      path = `${parent.path}/${slug}`;
      depth = parent.depth + 1;
    }

    const exists = db.prepare('SELECT id FROM taxonomies WHERE scope = ? AND path = ?').get(scope, path);
    if (exists) throw new Error(`Đường dẫn tag "${path}" đã tồn tại.`);

    const specJson = JSON.stringify(Array.isArray(data.spec_template) ? data.spec_template : []);
    const info = db.prepare(`
      INSERT INTO taxonomies (scope, parent_id, name, slug, path, depth, description, icon, image_url, spec_template_json, seo_title, seo_description, sort_order, is_active)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      scope,
      parentId,
      String(data.name || '').trim(),
      slug,
      path,
      depth,
      data.description || '',
      data.icon || '',
      data.image_url || '',
      specJson,
      data.seo_title || '',
      data.seo_description || '',
      Number(data.sort_order || 0),
      data.is_active === 0 ? 0 : 1
    );
    return getById(info.lastInsertRowid);
  }

  function updateNode(id, data) {
    const existing = getById(id);
    if (!existing) throw new Error('Tag/Danh mục không tồn tại.');

    const nextParentId = data.parent_id !== undefined
      ? (data.parent_id ? Number(data.parent_id) : null)
      : existing.parent_id;

    // Prevent circular hierarchy
    if (nextParentId) {
      if (nextParentId === existing.id) throw new Error('Không thể chọn chính nó làm danh mục cha.');
      const descIds = getDescendantIds(existing.id);
      if (descIds.includes(nextParentId)) {
        throw new Error('Không thể di chuyển danh mục cha vào bên trong danh mục con của chính nó.');
      }
    }

    const nextSlug = data.slug !== undefined ? slugify(data.slug || data.name || existing.name) : existing.slug;
    const specJson = data.spec_template !== undefined
      ? JSON.stringify(Array.isArray(data.spec_template) ? data.spec_template : [])
      : existing.spec_template_json;

    db.prepare(`
      UPDATE taxonomies
      SET parent_id = ?, name = ?, slug = ?, description = ?, icon = ?, image_url = ?,
          spec_template_json = ?, seo_title = ?, seo_description = ?, sort_order = ?, is_active = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(
      nextParentId,
      data.name !== undefined ? String(data.name).trim() : existing.name,
      nextSlug,
      data.description !== undefined ? data.description : existing.description,
      data.icon !== undefined ? data.icon : existing.icon,
      data.image_url !== undefined ? data.image_url : existing.image_url,
      specJson,
      data.seo_title !== undefined ? data.seo_title : existing.seo_title,
      data.seo_description !== undefined ? data.seo_description : existing.seo_description,
      data.sort_order !== undefined ? Number(data.sort_order) : existing.sort_order,
      data.is_active !== undefined ? (data.is_active ? 1 : 0) : existing.is_active,
      existing.id
    );

    if (nextParentId !== existing.parent_id || nextSlug !== existing.slug) {
      recomputeSubtreePaths(existing.id);
    }
    return getById(existing.id);
  }

  function deleteNode(id) {
    const existing = getById(id);
    if (!existing) throw new Error('Tag/Danh mục không tồn tại.');
    db.prepare('DELETE FROM taxonomies WHERE id = ?').run(existing.id);
    return existing;
  }

  // Attach taxonomy tags to an entity (replaces previous tags for that entity)
  function setEntityTags(entityType, entityId, taxonomyIds) {
    const ids = [...new Set((taxonomyIds || []).map(Number).filter(n => Number.isFinite(n) && n > 0))];
    db.prepare('DELETE FROM entity_tags WHERE entity_type = ? AND entity_id = ?')
      .run(entityType, String(entityId));
    const stmt = db.prepare(`
      INSERT OR IGNORE INTO entity_tags (entity_type, entity_id, taxonomy_id, is_primary)
      VALUES (?, ?, ?, ?)
    `);
    ids.forEach((tid, idx) => {
      stmt.run(entityType, String(entityId), tid, idx === 0 ? 1 : 0);
    });
  }

  function getEntityTags(entityType, entityId) {
    const rows = db.prepare(`
      SELECT t.*, et.is_primary
      FROM entity_tags et
      JOIN taxonomies t ON t.id = et.taxonomy_id
      WHERE et.entity_type = ? AND et.entity_id = ?
      ORDER BY et.is_primary DESC, t.depth DESC, t.name ASC
    `).all(entityType, String(entityId));
    return rows.map(r => ({
      ...r,
      spec_template: safeParseJson(r.spec_template_json, []),
      ancestors: getAncestors(r.id)
    }));
  }

  // Batch fetch tags for multiple entities
  function getTagsMap(entityType, entityIds) {
    const map = {};
    if (!entityIds || !entityIds.length) return map;
    const strIds = entityIds.map(String);
    const placeholders = strIds.map(() => '?').join(',');
    const rows = db.prepare(`
      SELECT et.entity_id, et.is_primary, t.id, t.scope, t.name, t.slug, t.path, t.depth
      FROM entity_tags et
      JOIN taxonomies t ON t.id = et.taxonomy_id
      WHERE et.entity_type = ? AND et.entity_id IN (${placeholders})
      ORDER BY et.is_primary DESC, t.depth DESC
    `).all(entityType, ...strIds);

    for (const r of rows) {
      if (!map[r.entity_id]) map[r.entity_id] = [];
      map[r.entity_id].push(r);
    }
    return map;
  }

  // Resolve inherited spec template from a node and its ancestors
  function getInheritedSpecTemplate(taxonomyId) {
    const ancestors = getAncestors(taxonomyId);
    const seen = new Set();
    const specs = [];
    for (const a of ancestors) {
      const full = getById(a.id);
      if (full && Array.isArray(full.spec_template)) {
        for (const field of full.spec_template) {
          const key = typeof field === 'string' ? field : field.label;
          if (key && !seen.has(key)) {
            seen.add(key);
            specs.push(typeof field === 'string' ? { group: full.name, label: field, value: '' } : { group: field.group || full.name, label: field.label, value: field.value || '' });
          }
        }
      }
    }
    return specs;
  }

  return {
    slugify,
    buildTaxonomyTree,
    getAll,
    getById,
    getByPath,
    getBySlug,
    getDescendantIds,
    getAncestors,
    createNode,
    updateNode,
    deleteNode,
    setEntityTags,
    getEntityTags,
    getTagsMap,
    getInheritedSpecTemplate
  };
}

module.exports = { slugify, buildTaxonomyTree, createTaxonomyService, safeParseJson };
