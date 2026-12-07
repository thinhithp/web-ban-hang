window.AdminProducts = {
  filterQ: '',
  filterTax: '',
  filterStatus: '',
  page: 1,
  taxAll: [],

  goPage(p) {
    this.page = Math.max(1, Number(p) || 1);
    this.render();
  },

  async render() {
    const host = document.getElementById('viewContainer');
    host.innerHTML = '<div class="card">Đang tải danh sách sản phẩm...</div>';
    try {
      const qs = new URLSearchParams();
      if (this.filterQ) qs.set('q', this.filterQ);
      if (this.filterTax) qs.set('taxonomy_id', this.filterTax);
      if (this.filterStatus) qs.set('status', this.filterStatus);
      qs.set('page', String(this.page));
      qs.set('limit', '25');

      const [prodRes, taxRes, geoRes] = await Promise.all([
        CMS.api('/api/products?' + qs.toString()),
        CMS.api('/api/taxonomies?scope=product'),
        CMS.api('/api/taxonomies?scope=geo')
      ]);
      this.taxAll = [...taxRes.items, ...geoRes.items];
      const canWrite = CMS.can('products:write');
      const canDel = CMS.can('products:delete');

      host.innerHTML = `
        <div class="card">
          <div class="toolbar">
            <div class="toolbar-group">
              <input class="input-sm" id="prodSearch" placeholder="Tìm tên, SKU..." value="${CMS.esc(this.filterQ)}" style="width:210px" />
              <select class="input-sm" id="prodTaxFilter">
                <option value="">Tất cả danh mục (gồm cấp con)</option>
                ${taxRes.items.map(t => `<option value="${t.id}" ${String(this.filterTax) === String(t.id) ? 'selected' : ''}>${'— '.repeat(t.depth)}${CMS.esc(t.name)}</option>`).join('')}
              </select>
              <select class="input-sm" id="prodStatusFilter">
                <option value="">Tất cả trạng thái</option>
                <option value="published" ${this.filterStatus === 'published' ? 'selected' : ''}>Đã xuất bản</option>
                <option value="pending_review" ${this.filterStatus === 'pending_review' ? 'selected' : ''}>Chờ duyệt</option>
                <option value="draft" ${this.filterStatus === 'draft' ? 'selected' : ''}>Bản nháp</option>
              </select>
              <button class="btn btn-sm btn-outline" onclick="AdminProducts.applyFilter()">Lọc</button>
            </div>
            ${canWrite ? `<button class="btn btn-primary" onclick="AdminProducts.openEditor()">+ Thêm Sản phẩm / Tour / Khóa học</button>` : ''}
          </div>

          <div class="table-wrap">
            <table class="tbl">
              <thead>
                <tr>
                  <th>Sản phẩm</th>
                  <th>Tag phân cấp</th>
                  <th>Giá bán</th>
                  <th>Thông số</th>
                  <th>Landing Page</th>
                  <th>Trạng thái</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                ${prodRes.items.map(p => `
                  <tr>
                    <td>
                      <div style="display:flex;gap:10px;align-items:center">
                        <img class="thumb" src="${CMS.esc(CMS.imgUrl(p.main_img, 'assets/hero_ulife_1.jpg'))}" alt="" />
                        <div>
                          <strong>${CMS.esc(p.name)}</strong>
                          <div style="font-size:11.5px;color:#6B7280">SKU: ${CMS.esc(p.sku)} • Loại: ${CMS.esc(p.product_type)}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div style="display:flex;flex-direction:column;gap:3px">
                        ${(p.tags || []).map(t => `<span class="tree-path">${CMS.esc(t.path)}</span>`).join('') || '<span style="color:#9CA3AF">Chưa gắn tag</span>'}
                      </div>
                    </td>
                    <td>
                      <strong style="color:#C92127">${CMS.vnd(p.sale_price)}</strong>
                      ${p.compare_price > p.sale_price ? `<div style="font-size:11px;color:#9CA3AF;text-decoration:line-through">${CMS.vnd(p.compare_price)}</div>` : ''}
                    </td>
                    <td><span class="badge b-gray">${(p.specs || []).length} thông số</span></td>
                    <td>
                      ${p.landing_page
                        ? `<a href="/lp/${CMS.esc(p.landing_page.slug)}" target="_blank" class="btn btn-sm btn-ok">Mở LP ↗</a>`
                        : (CMS.can('landing:write') ? `<button class="btn btn-sm btn-outline" onclick="AdminLanding.createFromProduct(${CMS.esc(JSON.stringify(p.id))})">+ Tạo LP</button>` : '—')}
                    </td>
                    <td>${CMS.statusBadge(p.status)}</td>
                    <td>
                      <div class="toolbar-group">
                        <a href="/san-pham/chi-tiet/${CMS.esc(p.slug)}" target="_blank" class="btn btn-sm btn-outline" title="Xem SSR">SSR ↗</a>
                        ${canWrite ? `<button class="btn btn-sm btn-outline" onclick="AdminProducts.openEditor(${CMS.esc(JSON.stringify(p.id))})">Sửa</button>` : ''}
                        ${canDel ? `<button class="btn btn-sm btn-danger" onclick="AdminProducts.remove(${CMS.esc(JSON.stringify(p.id))}, ${CMS.esc(JSON.stringify(p.name))})">Xóa</button>` : ''}
                      </div>
                    </td>
                  </tr>
                `).join('') || '<tr><td colspan="7">Không tìm thấy sản phẩm nào.</td></tr>'}
              </tbody>
            </table>
          </div>
          ${CMS.renderPaginationHtml(prodRes.pagination, 'AdminProducts.goPage')}
        </div>
      `;

      document.getElementById('prodSearch').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') this.applyFilter();
      });
    } catch (err) {
      host.innerHTML = `<div class="error-box">${CMS.esc(err.message)}</div>`;
    }
  },

  applyFilter() {
    this.filterQ = document.getElementById('prodSearch').value.trim();
    this.filterTax = document.getElementById('prodTaxFilter').value;
    this.filterStatus = document.getElementById('prodStatusFilter').value;
    this.page = 1;
    this.render();
  },

  async openEditor(editId = null) {
    let item = null;
    if (editId) {
      const res = await CMS.api(`/api/products/${encodeURIComponent(editId)}`);
      item = res.item;
    }
    const specs = (item && item.specs) || [{ group: 'Thông số chính', label: 'Chất liệu / Nội dung', value: '' }];
    const faqs = (item && item.faqs) || [];
    const canPublish = CMS.can('products:publish');

    const renderSpecRow = (sp = { group: '', label: '', value: '' }) => `
      <div class="form-grid-3 spec-row" style="margin-bottom:6px;align-items:center">
        <input class="input-sm sp-group" placeholder="Nhóm (VD: Chất liệu)" value="${CMS.esc(sp.group || '')}" />
        <input class="input-sm sp-label" placeholder="Tên thông số" value="${CMS.esc(sp.label || '')}" />
        <div style="display:flex;gap:6px">
          <input class="input-sm sp-value" placeholder="Giá trị" value="${CMS.esc(sp.value || '')}" style="flex:1" />
          <button type="button" class="btn btn-sm btn-danger" onclick="this.closest('.spec-row').remove()">✕</button>
        </div>
      </div>
    `;

    const renderFaqRow = (f = { q: '', a: '' }) => `
      <div class="faq-row" style="border:1px solid #E5E7EB;border-radius:8px;padding:8px;margin-bottom:6px">
        <div style="display:flex;gap:6px;margin-bottom:6px">
          <input class="input-sm fq-q" placeholder="Câu hỏi FAQ..." value="${CMS.esc(f.q || '')}" style="flex:1" />
          <button type="button" class="btn btn-sm btn-danger" onclick="this.closest('.faq-row').remove()">✕</button>
        </div>
        <textarea class="input-sm fq-a" rows="2" placeholder="Câu trả lời chuẩn SEO/GEO..." style="width:100%">${CMS.esc(f.a || '')}</textarea>
      </div>
    `;

    CMS.openModal({
      title: item ? `Chỉnh sửa: ${item.name}` : 'Thêm Sản phẩm / Tour / Khóa học mới',
      bodyHtml: `
        <form id="prodForm" class="form-stack">
          <div class="form-grid">
            <div class="field">
              <label>Tên sản phẩm / Khóa học / Tour *</label>
              <input name="name" required value="${CMS.esc(item ? item.name : '')}" />
            </div>
            <div class="field">
              <label>Mã SKU &amp; Slug URL</label>
              <div style="display:flex;gap:6px">
                <input name="sku" placeholder="SKU" value="${CMS.esc(item ? item.sku : '')}" style="width:40%" />
                <input name="slug" placeholder="slug-url-tu-dong" value="${CMS.esc(item ? item.slug : '')}" style="width:60%" />
              </div>
            </div>
          </div>

          <div class="form-grid-3">
            <div class="field">
              <label>Loại hình</label>
              <select name="product_type">
                <option value="physical" ${item?.product_type === 'physical' ? 'selected' : ''}>Sản phẩm vật lý</option>
                <option value="tour" ${item?.product_type === 'tour' ? 'selected' : ''}>Tour du lịch</option>
                <option value="course" ${item?.product_type === 'course' ? 'selected' : ''}>Giáo dục / Khóa học</option>
                <option value="service" ${item?.product_type === 'service' ? 'selected' : ''}>Dịch vụ tư vấn</option>
              </select>
            </div>
            <div class="field">
              <label>Giá bán ưu đãi (VNĐ)</label>
              <input type="number" name="sale_price" value="${item ? item.sale_price : 0}" />
            </div>
            <div class="field">
              <label>Giá niêm yết gốc (VNĐ)</label>
              <input type="number" name="compare_price" value="${item ? item.compare_price : 0}" />
            </div>
          </div>

          <div class="form-grid">
            <div class="field">
              <label>Ảnh đại diện chính</label>
              <div style="display:flex;gap:6px">
                <input name="main_img" id="prodMainImg" value="${CMS.esc(item ? item.main_img : 'assets/hero_ulife_1.jpg')}" />
                <button type="button" class="btn btn-sm btn-outline" onclick="CMS.pickMedia(u => document.getElementById('prodMainImg').value = u)">Chọn ảnh</button>
              </div>
            </div>
            <div class="field">
              <label>Trạng thái duyệt bài</label>
              <select name="status">
                <option value="draft" ${item?.status === 'draft' ? 'selected' : ''}>Bản nháp</option>
                <option value="pending_review" ${item?.status === 'pending_review' ? 'selected' : ''}>Chờ duyệt xuất bản</option>
                ${canPublish ? `<option value="published" ${(!item || item.status === 'published') ? 'selected' : ''}>Xuất bản ngay (Public + SSR)</option>` : ''}
              </select>
            </div>
          </div>

          <div class="field">
            <label>🌳 Gắn Tag Danh mục phân cấp &amp; GEO (chọn tag lá sẽ tự hiện ở toàn bộ cấp cha)</label>
            ${CMS.renderTagPickerHtml(this.taxAll, item ? item.tag_ids : [], 'tag_ids')}
            <div style="margin-top:6px">
              <button type="button" class="btn btn-sm btn-outline" onclick="AdminProducts.loadSpecTemplateFromTag()">✨ Nạp mẫu thông số kỹ thuật từ Tag đang chọn</button>
            </div>
          </div>

          <div class="form-grid">
            <div class="field">
              <label>Tagline / Điểm nhấn ngắn</label>
              <input name="tagline" value="${CMS.esc(item ? item.tagline : '')}" />
            </div>
            <div class="field">
              <label>Phiên bản / Size / Gói (ngăn cách bằng dấu phẩy)</label>
              <input name="sizes_csv" value="${CMS.esc((item?.sizes || []).join(', '))}" placeholder="Size M, Size L, Size XL" />
            </div>
          </div>

          <div class="field">
            <label>Mô tả ngắn</label>
            <textarea name="short_description" rows="2">${CMS.esc(item ? item.short_description : '')}</textarea>
          </div>

          <div class="field">
            <label>Bài viết chi tiết sản phẩm</label>
            ${CMS.renderRichEditorHtml('prodRte', item ? item.detail_html : '<p></p>')}
          </div>

          <div class="field">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <label>📋 Bảng Thông số kỹ thuật</label>
              <button type="button" class="btn btn-sm btn-outline" id="addSpecRowBtn">+ Thêm dòng thông số</button>
            </div>
            <div id="specsRowsWrap">${specs.map(renderSpecRow).join('')}</div>
          </div>

          <div class="card" style="background:#FFFBEB;border-color:#FDE68A;margin-bottom:0">
            <div style="font-weight:800;margin-bottom:8px">🔍 Tối ưu SEO &amp; GEO (AI Overviews)</div>
            <div class="form-grid">
              <div class="field"><label>SEO Title</label><input name="seo_title" value="${CMS.esc(item ? item.seo_title : '')}" /></div>
              <div class="field"><label>Từ khóa SEO</label><input name="seo_keywords" value="${CMS.esc(item ? item.seo_keywords : '')}" /></div>
            </div>
            <div class="field" style="margin-top:8px"><label>SEO Meta Description</label><textarea name="seo_description" rows="2">${CMS.esc(item ? item.seo_description : '')}</textarea></div>
            <div class="field" style="margin-top:8px"><label>Tóm tắt chuẩn AI / GEO (Quick Facts)</label><textarea name="ai_summary" rows="2">${CMS.esc(item ? item.ai_summary : '')}</textarea></div>
            <div style="margin-top:10px">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
                <label style="font-size:12px;font-weight:700">Câu hỏi thường gặp (FAQ Schema)</label>
                <button type="button" class="btn btn-sm btn-outline" id="addProdFaqBtn">+ Thêm FAQ</button>
              </div>
              <div id="prodFaqsWrap">${faqs.map(renderFaqRow).join('')}</div>
            </div>
          </div>
        </form>
      `,
      footHtml: `
        <button class="btn btn-outline" onclick="CMS.closeModal()">Đóng</button>
        <button class="btn btn-primary" onclick="AdminProducts.save(${item ? CMS.esc(JSON.stringify(item.id)) : 'null'})">Lưu sản phẩm</button>
      `
    });

    document.getElementById('addSpecRowBtn').onclick = () => {
      document.getElementById('specsRowsWrap').insertAdjacentHTML('beforeend', renderSpecRow());
    };
    document.getElementById('addProdFaqBtn').onclick = () => {
      document.getElementById('prodFaqsWrap').insertAdjacentHTML('beforeend', renderFaqRow());
    };
  },

  async loadSpecTemplateFromTag() {
    const checked = [...document.querySelectorAll('#prodForm input[name="tag_ids"]:checked')].map(el => Number(el.value));
    if (!checked.length) return CMS.toast('Hãy tick chọn ít nhất 1 danh mục sản phẩm trước.');
    try {
      const { specs } = await CMS.api(`/api/taxonomies/${checked[0]}/spec-template`);
      if (!specs.length) return CMS.toast('Danh mục này chưa cấu hình bộ thông số mẫu.');
      const wrap = document.getElementById('specsRowsWrap');
      for (const sp of specs) {
        wrap.insertAdjacentHTML('beforeend', `
          <div class="form-grid-3 spec-row" style="margin-bottom:6px;align-items:center">
            <input class="input-sm sp-group" value="${CMS.esc(sp.group || '')}" />
            <input class="input-sm sp-label" value="${CMS.esc(sp.label || '')}" />
            <div style="display:flex;gap:6px">
              <input class="input-sm sp-value" placeholder="Nhập giá trị..." value="" style="flex:1" />
              <button type="button" class="btn btn-sm btn-danger" onclick="this.closest('.spec-row').remove()">✕</button>
            </div>
          </div>
        `);
      }
      CMS.toast(`Đã nạp ${specs.length} trường thông số mẫu!`);
    } catch (err) {
      CMS.toast('Lỗi: ' + err.message);
    }
  },

  async save(editId) {
    const form = document.getElementById('prodForm');
    const fd = new FormData(form);
    const tag_ids = [...form.querySelectorAll('input[name="tag_ids"]:checked')].map(el => Number(el.value));
    const specs = [...form.querySelectorAll('.spec-row')].map(row => ({
      group: row.querySelector('.sp-group').value.trim(),
      label: row.querySelector('.sp-label').value.trim(),
      value: row.querySelector('.sp-value').value.trim()
    })).filter(s => s.label);
    const faqs = [...form.querySelectorAll('.faq-row')].map(row => ({
      q: row.querySelector('.fq-q').value.trim(),
      a: row.querySelector('.fq-a').value.trim()
    })).filter(f => f.q && f.a);

    const mainImg = fd.get('main_img') || '';
    const payload = {
      name: fd.get('name'),
      sku: fd.get('sku'),
      slug: fd.get('slug'),
      product_type: fd.get('product_type'),
      sale_price: Number(fd.get('sale_price') || 0),
      compare_price: Number(fd.get('compare_price') || 0),
      main_img: mainImg,
      gallery: mainImg ? [mainImg] : [],
      status: fd.get('status'),
      tagline: fd.get('tagline'),
      sizes: String(fd.get('sizes_csv') || '').split(',').map(s => s.trim()).filter(Boolean),
      short_description: fd.get('short_description'),
      detail_html: CMS.getRichEditorValue('prodRte'),
      specs,
      faqs,
      seo_title: fd.get('seo_title'),
      seo_description: fd.get('seo_description'),
      seo_keywords: fd.get('seo_keywords'),
      ai_summary: fd.get('ai_summary'),
      tag_ids
    };

    try {
      if (editId) await CMS.api(`/api/products/${encodeURIComponent(editId)}`, { method: 'PUT', body: payload });
      else await CMS.api('/api/products', { method: 'POST', body: payload });
      CMS.closeModal();
      CMS.toast('Đã lưu sản phẩm thành công!');
      this.render();
    } catch (err) {
      CMS.toast('Lỗi: ' + err.message);
    }
  },

  async remove(id, name) {
    if (!confirm(`Xóa sản phẩm "${name}"?`)) return;
    try {
      await CMS.api(`/api/products/${encodeURIComponent(id)}`, { method: 'DELETE' });
      CMS.toast('Đã xóa sản phẩm!');
      this.render();
    } catch (err) {
      CMS.toast('Lỗi: ' + err.message);
    }
  }
};
