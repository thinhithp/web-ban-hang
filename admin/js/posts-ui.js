window.AdminPosts = {
  filterType: '',
  filterTax: '',
  page: 1,
  blogTaxAll: [],
  allProducts: [],

  goPage(p) {
    this.page = Math.max(1, Number(p) || 1);
    this.render();
  },

  async render() {
    const host = document.getElementById('viewContainer');
    host.innerHTML = '<div class="card">Đang tải danh sách bài viết...</div>';
    try {
      const qs = new URLSearchParams();
      if (this.filterType) qs.set('post_type', this.filterType);
      if (this.filterTax) qs.set('taxonomy_id', this.filterTax);
      qs.set('page', String(this.page));
      qs.set('limit', '25');

      const [postsRes, blogTax, geoTax, prodRes] = await Promise.all([
        CMS.api('/api/posts?' + qs.toString()),
        CMS.api('/api/taxonomies?scope=blog'),
        CMS.api('/api/taxonomies?scope=geo'),
        CMS.api('/api/products')
      ]);
      this.blogTaxAll = [...blogTax.items, ...geoTax.items];
      this.allProducts = prodRes.items || [];
      const canWrite = CMS.can('posts:write');
      const canDel = CMS.can('posts:delete');

      host.innerHTML = `
        <div class="card">
          <div class="toolbar">
            <div class="toolbar-group">
              <select class="input-sm" id="postTypeFilter" onchange="AdminPosts.filterType=this.value;AdminPosts.page=1;AdminPosts.render()">
                <option value="">Tất cả loại bài</option>
                <option value="blog" ${this.filterType === 'blog' ? 'selected' : ''}>Blog SEO/GEO</option>
                <option value="news" ${this.filterType === 'news' ? 'selected' : ''}>Tin tức Ulife</option>
              </select>
              <select class="input-sm" id="postTaxFilter" onchange="AdminPosts.filterTax=this.value;AdminPosts.page=1;AdminPosts.render()">
                <option value="">Tất cả chuyên mục Blog (gồm cấp con)</option>
                ${blogTax.items.map(t => `<option value="${t.id}" ${String(this.filterTax) === String(t.id) ? 'selected' : ''}>${'— '.repeat(t.depth)}${CMS.esc(t.name)}</option>`).join('')}
              </select>
            </div>
            ${canWrite ? `<button class="btn btn-primary" onclick="AdminPosts.openEditor()">+ Viết bài Blog / Tin tức mới</button>` : ''}
          </div>

          <div class="table-wrap">
            <table class="tbl">
              <thead>
                <tr><th>Bài viết</th><th>Tag phân cấp</th><th>Khu vực GEO</th><th>Trạng thái</th><th>Thao tác</th></tr>
              </thead>
              <tbody>
                ${postsRes.items.map(p => `
                  <tr>
                    <td>
                      <div style="display:flex;gap:10px;align-items:center">
                        <img class="thumb" src="${CMS.esc(CMS.imgUrl(p.cover_img, 'assets/blog_kyoto.jpg'))}" alt="" />
                        <div>
                          <strong>${CMS.esc(p.title)}</strong>
                          <div style="font-size:11.5px;color:#6B7280">${p.post_type === 'news' ? 'Tin tức' : 'Blog'} • ${(p.faqs || []).length} FAQ • ${(p.related_product_ids || []).length} SP gắn kèm</div>
                        </div>
                      </div>
                    </td>
                    <td>${(p.tags || []).map(t => `<div style="margin:2px 0"><span class="tree-path">${CMS.esc(t.path)}</span></div>`).join('') || '—'}</td>
                    <td>${CMS.esc(p.geo_region || '—')}</td>
                    <td>${CMS.statusBadge(p.status)}</td>
                    <td>
                      <div class="toolbar-group">
                        <a href="/blog/bai-viet/${CMS.esc(p.slug)}" target="_blank" class="btn btn-sm btn-outline">SSR ↗</a>
                        ${canWrite ? `<button class="btn btn-sm btn-outline" onclick="AdminPosts.openEditor(${CMS.esc(JSON.stringify(p.id))})">Sửa</button>` : ''}
                        ${canDel ? `<button class="btn btn-sm btn-danger" onclick="AdminPosts.remove(${CMS.esc(JSON.stringify(p.id))}, ${CMS.esc(JSON.stringify(p.title))})">Xóa</button>` : ''}
                      </div>
                    </td>
                  </tr>
                `).join('') || '<tr><td colspan="5">Chưa có bài viết nào.</td></tr>'}
              </tbody>
            </table>
          </div>
          ${CMS.renderPaginationHtml(postsRes.pagination, 'AdminPosts.goPage')}
        </div>
      `;
    } catch (err) {
      host.innerHTML = `<div class="error-box">${CMS.esc(err.message)}</div>`;
    }
  },

  async openEditor(editId = null) {
    let item = null;
    if (editId) {
      const res = await CMS.api(`/api/posts/${encodeURIComponent(editId)}`);
      item = res.item;
    }
    const faqs = (item && item.faqs) || [];
    const relSet = new Set(item ? item.related_product_ids : []);
    const canPublish = CMS.can('posts:publish');

    const renderFaqRow = (f = { q: '', a: '' }) => `
      <div class="faq-row" style="border:1px solid #E5E7EB;border-radius:8px;padding:8px;margin-bottom:6px">
        <div style="display:flex;gap:6px;margin-bottom:6px">
          <input class="input-sm fq-q" placeholder="Câu hỏi FAQ..." value="${CMS.esc(f.q || '')}" style="flex:1" />
          <button type="button" class="btn btn-sm btn-danger" onclick="this.closest('.faq-row').remove()">✕</button>
        </div>
        <textarea class="input-sm fq-a" rows="2" placeholder="Câu trả lời..." style="width:100%">${CMS.esc(f.a || '')}</textarea>
      </div>
    `;

    CMS.openModal({
      title: item ? `Chỉnh sửa bài viết` : 'Viết bài Blog / Tin tức mới',
      bodyHtml: `
        <form id="postForm" class="form-stack">
          <div class="form-grid">
            <div class="field">
              <label>Tiêu đề bài viết *</label>
              <input name="title" required value="${CMS.esc(item ? item.title : '')}" />
            </div>
            <div class="field">
              <label>Slug URL</label>
              <input name="slug" value="${CMS.esc(item ? item.slug : '')}" placeholder="tu-dong-tao-tu-tieu-de" />
            </div>
          </div>
          <div class="form-grid-3">
            <div class="field">
              <label>Loại bài</label>
              <select name="post_type">
                <option value="blog" ${item?.post_type !== 'news' ? 'selected' : ''}>Blog SEO / GEO</option>
                <option value="news" ${item?.post_type === 'news' ? 'selected' : ''}>Tin tức Ulife</option>
              </select>
            </div>
            <div class="field">
              <label>Khu vực địa lý (GEO Region)</label>
              <input name="geo_region" value="${CMS.esc(item ? item.geo_region : '')}" placeholder="VD: Nhật Bản • Kyoto • Tokyo" />
            </div>
            <div class="field">
              <label>Trạng thái</label>
              <select name="status">
                <option value="draft" ${item?.status === 'draft' ? 'selected' : ''}>Bản nháp</option>
                <option value="pending_review" ${item?.status === 'pending_review' ? 'selected' : ''}>Chờ duyệt</option>
                ${canPublish ? `<option value="published" ${(!item || item.status === 'published') ? 'selected' : ''}>Xuất bản ngay</option>` : ''}
              </select>
            </div>
          </div>
          <div class="form-grid">
            <div class="field">
              <label>Ảnh đại diện</label>
              <div style="display:flex;gap:6px">
                <input name="cover_img" id="postCoverImg" value="${CMS.esc(item ? item.cover_img : 'assets/blog_kyoto.jpg')}" />
                <button type="button" class="btn btn-sm btn-outline" onclick="CMS.pickMedia(u => document.getElementById('postCoverImg').value = u)">Chọn ảnh</button>
              </div>
            </div>
            <div class="field">
              <label>Thời gian đọc</label>
              <input name="read_time" value="${CMS.esc(item ? item.read_time : '5 phút đọc')}" />
            </div>
          </div>
          <div class="field">
            <label>🌳 Gắn Tag Chuyên mục Blog phân cấp &amp; GEO</label>
            ${CMS.renderTagPickerHtml(this.blogTaxAll, item ? item.tag_ids : [], 'tag_ids')}
          </div>
          <div class="field">
            <label>Tóm tắt ngắn (Excerpt)</label>
            <textarea name="excerpt" rows="2">${CMS.esc(item ? item.excerpt : '')}</textarea>
          </div>
          <div class="field">
            <label>Nội dung bài viết</label>
            ${CMS.renderRichEditorHtml('postRte', item ? item.content_html : '<p></p>')}
          </div>
          <div class="field">
            <label>🛍️ Gắn Sản phẩm / Tour / Khóa học liên quan ngay trong bài</label>
            <div class="tag-picker-box" style="max-height:150px">
              ${this.allProducts.map(pr => `
                <label class="tag-pick-item">
                  <input type="checkbox" name="related_product_ids" value="${CMS.esc(pr.id)}" ${relSet.has(pr.id) ? 'checked' : ''} />
                  <span class="tag-pick-name">${CMS.esc(pr.name)}</span>
                  <span class="tag-pick-code">${CMS.vnd(pr.sale_price)}</span>
                </label>
              `).join('')}
            </div>
          </div>
          <div class="card" style="background:#FFFBEB;border-color:#FDE68A;margin-bottom:0">
            <div style="font-weight:800;margin-bottom:8px">✦ Cấu hình SEO &amp; GEO (AI Overviews)</div>
            <div class="field"><label>Tóm tắt chuẩn AI (Summary for GEO)</label><textarea name="ai_summary" rows="2">${CMS.esc(item ? item.ai_summary : '')}</textarea></div>
            <div class="form-grid" style="margin-top:8px">
              <div class="field"><label>SEO Title</label><input name="seo_title" value="${CMS.esc(item ? item.seo_title : '')}" /></div>
              <div class="field"><label>SEO Keywords</label><input name="seo_keywords" value="${CMS.esc(item ? item.seo_keywords : '')}" /></div>
            </div>
            <div style="margin-top:10px">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
                <label style="font-size:12px;font-weight:700">FAQ Schema bài viết</label>
                <button type="button" class="btn btn-sm btn-outline" id="addPostFaqBtn">+ Thêm FAQ</button>
              </div>
              <div id="postFaqsWrap">${faqs.map(renderFaqRow).join('')}</div>
            </div>
          </div>
        </form>
      `,
      footHtml: `
        <button class="btn btn-outline" onclick="CMS.closeModal()">Đóng</button>
        <button class="btn btn-primary" onclick="AdminPosts.save(${item ? CMS.esc(JSON.stringify(item.id)) : 'null'})">Lưu bài viết</button>
      `
    });
    document.getElementById('addPostFaqBtn').onclick = () => {
      document.getElementById('postFaqsWrap').insertAdjacentHTML('beforeend', renderFaqRow());
    };
  },

  async save(editId) {
    const form = document.getElementById('postForm');
    const fd = new FormData(form);
    const tag_ids = [...form.querySelectorAll('input[name="tag_ids"]:checked')].map(el => Number(el.value));
    const related_product_ids = [...form.querySelectorAll('input[name="related_product_ids"]:checked')].map(el => el.value);
    const faqs = [...form.querySelectorAll('.faq-row')].map(row => ({
      q: row.querySelector('.fq-q').value.trim(),
      a: row.querySelector('.fq-a').value.trim()
    })).filter(f => f.q && f.a);

    const payload = {
      title: fd.get('title'),
      slug: fd.get('slug'),
      post_type: fd.get('post_type'),
      geo_region: fd.get('geo_region'),
      status: fd.get('status'),
      cover_img: fd.get('cover_img'),
      read_time: fd.get('read_time'),
      excerpt: fd.get('excerpt'),
      content_html: CMS.getRichEditorValue('postRte'),
      ai_summary: fd.get('ai_summary'),
      seo_title: fd.get('seo_title'),
      seo_keywords: fd.get('seo_keywords'),
      tag_ids,
      related_product_ids,
      faqs
    };

    try {
      if (editId) await CMS.api(`/api/posts/${encodeURIComponent(editId)}`, { method: 'PUT', body: payload });
      else await CMS.api('/api/posts', { method: 'POST', body: payload });
      CMS.closeModal();
      CMS.toast('Đã lưu bài viết!');
      this.render();
    } catch (err) {
      CMS.toast('Lỗi: ' + err.message);
    }
  },

  async remove(id, title) {
    if (!confirm(`Xóa bài viết "${title}"?`)) return;
    try {
      await CMS.api(`/api/posts/${encodeURIComponent(id)}`, { method: 'DELETE' });
      CMS.toast('Đã xóa bài viết!');
      this.render();
    } catch (err) {
      CMS.toast('Lỗi: ' + err.message);
    }
  }
};
