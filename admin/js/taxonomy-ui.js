window.AdminTaxonomy = {
  currentScope: 'product',
  flatItems: [],

  async render() {
    const host = document.getElementById('viewContainer');
    host.innerHTML = '<div class="card">Đang tải cây danh mục &amp; tag...</div>';
    try {
      const { items, tree } = await CMS.api(`/api/taxonomies?scope=${this.currentScope}`);
      this.flatItems = items;
      const canWrite = CMS.can('taxonomy:write');
      const canDel = CMS.can('taxonomy:delete');

      const scopes = [
        { key: 'product', label: '🛍️ Sản phẩm / Tour / Giáo dục' },
        { key: 'blog', label: '📝 Blog & Cẩm nang' },
        { key: 'gallery', label: '🖼️ Thư viện Ảnh' },
        { key: 'geo', label: '📍 Khu vực Địa lý (GEO)' }
      ];

      const renderNodes = (nodes) => {
        if (!nodes || !nodes.length) return '';
        return `<ul class="tree-list">${nodes.map(n => `
          <li class="tree-node">
            <div class="tree-row">
              <div>
                <strong>${CMS.esc(n.name)}</strong>
                <span class="tree-path">${CMS.esc(n.path)}</span>
                <span class="badge b-gray" style="margin-left:6px">Cấp ${n.depth + 1}</span>
                ${n.direct_count ? `<span class="badge b-blue" style="margin-left:4px">${n.direct_count} mục trực tiếp</span>` : ''}
                ${n.spec_template && n.spec_template.length ? `<span class="badge b-purple" style="margin-left:4px">${n.spec_template.length} thông số mẫu</span>` : ''}
              </div>
              <div class="toolbar-group">
                ${this.currentScope === 'product' || this.currentScope === 'blog' ? `<a href="${CMS.esc(n.path)}" target="_blank" class="btn btn-sm btn-outline">Xem SSR ↗</a>` : ''}
                ${canWrite ? `<button class="btn btn-sm btn-ok" onclick="AdminTaxonomy.openForm(null, ${n.id})">+ Con</button>` : ''}
                ${canWrite ? `<button class="btn btn-sm btn-outline" onclick="AdminTaxonomy.openForm(${n.id})">Sửa</button>` : ''}
                ${canDel ? `<button class="btn btn-sm btn-danger" onclick="AdminTaxonomy.remove(${n.id}, ${CMS.esc(JSON.stringify(n.name))})">Xóa</button>` : ''}
              </div>
            </div>
            ${n.children && n.children.length ? `<div class="tree-children">${renderNodes(n.children)}</div>` : ''}
          </li>
        `).join('')}</ul>`;
      };

      host.innerHTML = `
        <div class="card">
          <div class="card-head">
            <div>
              <h3>Cây Danh mục &amp; Tag phân cấp (Materialized Path N-cấp)</h3>
              <p style="font-size:12px;color:#6B7280;margin-top:2px">Gắn tag lá (VD: <code>/san-pham/quan-ao/ao/ao-dai-tay/ao-dai-tay-nam</code>) sẽ tự động hiển thị ở mọi cấp cha.</p>
            </div>
            ${canWrite ? `<button class="btn btn-primary" onclick="AdminTaxonomy.openForm()">+ Thêm danh mục gốc</button>` : ''}
          </div>
          <div class="tabs-bar">
            ${scopes.map(s => `
              <button class="tab-pill ${this.currentScope === s.key ? 'active' : ''}" onclick="AdminTaxonomy.setScope('${s.key}')">${s.label}</button>
            `).join('')}
          </div>
          ${tree.length ? renderNodes(tree) : '<p style="color:#6B7280">Chưa có danh mục nào trong nhóm này.</p>'}
        </div>
      `;
    } catch (err) {
      host.innerHTML = `<div class="error-box">${CMS.esc(err.message)}</div>`;
    }
  },

  setScope(scope) {
    this.currentScope = scope;
    this.render();
  },

  openForm(editId = null, defaultParentId = null) {
    const item = editId ? this.flatItems.find(x => x.id === editId) : null;
    const parentId = item ? item.parent_id : defaultParentId;
    const specText = (item && Array.isArray(item.spec_template)) ? item.spec_template.join(', ') : '';

    const parentOptions = [
      `<option value="">— Danh mục gốc (Cấp 1) —</option>`,
      ...this.flatItems
        .filter(x => !item || x.id !== item.id)
        .map(x => `<option value="${x.id}" ${parentId === x.id ? 'selected' : ''}>${'— '.repeat(x.depth)}${CMS.esc(x.name)} (${CMS.esc(x.path)})</option>`)
    ].join('');

    CMS.openModal({
      title: item ? `Sửa Tag: ${item.name}` : 'Thêm Danh mục / Tag mới',
      size: 'sm',
      bodyHtml: `
        <form id="taxForm" class="form-stack">
          <div class="field">
            <label>Danh mục cha</label>
            <select name="parent_id">${parentOptions}</select>
          </div>
          <div class="form-grid">
            <div class="field">
              <label>Tên hiển thị *</label>
              <input name="name" required value="${CMS.esc(item ? item.name : '')}" placeholder="VD: Áo dài tay nam" />
            </div>
            <div class="field">
              <label>Slug URL (tự sinh nếu để trống)</label>
              <input name="slug" value="${CMS.esc(item ? item.slug : '')}" placeholder="ao-dai-tay-nam" />
            </div>
          </div>
          <div class="field">
            <label>Mô tả danh mục</label>
            <textarea name="description" rows="2">${CMS.esc(item ? item.description : '')}</textarea>
          </div>
          ${this.currentScope === 'product' ? `
            <div class="field">
              <label>Bộ thông số kỹ thuật mẫu (ngăn cách bằng dấu phẩy — kế thừa xuống cấp con)</label>
              <input name="spec_template" value="${CMS.esc(specText)}" placeholder="Chất liệu, Form dáng, Xuất xứ, Bảo hành..." />
            </div>
          ` : ''}
          <div class="form-grid">
            <div class="field">
              <label>SEO Title</label>
              <input name="seo_title" value="${CMS.esc(item ? item.seo_title : '')}" />
            </div>
            <div class="field">
              <label>Thứ tự hiển thị</label>
              <input type="number" name="sort_order" value="${item ? item.sort_order : 0}" />
            </div>
          </div>
          <div class="field">
            <label>SEO Description</label>
            <textarea name="seo_description" rows="2">${CMS.esc(item ? item.seo_description : '')}</textarea>
          </div>
        </form>
      `,
      footHtml: `
        <button class="btn btn-outline" onclick="CMS.closeModal()">Hủy</button>
        <button class="btn btn-primary" onclick="AdminTaxonomy.save(${item ? item.id : 'null'})">Lưu danh mục</button>
      `
    });
  },

  async save(editId) {
    const fd = new FormData(document.getElementById('taxForm'));
    const rawSpecs = String(fd.get('spec_template') || '').split(',').map(s => s.trim()).filter(Boolean);
    const payload = {
      scope: this.currentScope,
      parent_id: fd.get('parent_id') ? Number(fd.get('parent_id')) : null,
      name: fd.get('name'),
      slug: fd.get('slug'),
      description: fd.get('description'),
      spec_template: rawSpecs,
      seo_title: fd.get('seo_title'),
      seo_description: fd.get('seo_description'),
      sort_order: Number(fd.get('sort_order') || 0)
    };
    try {
      if (editId) await CMS.api(`/api/taxonomies/${editId}`, { method: 'PUT', body: payload });
      else await CMS.api('/api/taxonomies', { method: 'POST', body: payload });
      CMS.closeModal();
      CMS.toast('Đã lưu cây danh mục & tag!');
      this.render();
    } catch (err) {
      CMS.toast('Lỗi: ' + err.message);
    }
  },

  async remove(id, name) {
    if (!confirm(`Xóa "${name}"? Mọi danh mục con trực thuộc cũng sẽ bị xóa.`)) return;
    try {
      await CMS.api(`/api/taxonomies/${id}`, { method: 'DELETE' });
      CMS.toast('Đã xóa danh mục!');
      this.render();
    } catch (err) {
      CMS.toast('Lỗi: ' + err.message);
    }
  }
};
