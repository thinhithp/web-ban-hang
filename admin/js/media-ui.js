window.AdminMedia = {
  activeTab: 'library',
  page: 1,

  goPage(p) {
    this.page = Math.max(1, Number(p) || 1);
    this.render();
  },

  async render() {
    const host = document.getElementById('viewContainer');
    host.innerHTML = '<div class="card">Đang tải thư viện ảnh...</div>';
    try {
      const [mediaRes, galRes, galTax] = await Promise.all([
        CMS.api(`/api/media?page=${this.page}&limit=48`),
        CMS.api('/api/media/gallery/items'),
        CMS.api('/api/taxonomies?scope=gallery')
      ]);
      this.galTax = galTax.items || [];
      const canWrite = CMS.can('media:write');
      const canDel = CMS.can('media:delete');
      const st = mediaRes.storage || { enabled: false, driver: 'local' };

      host.innerHTML = `
        <div class="card">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:14px;padding:10px 14px;border-radius:8px;background:${st.enabled ? '#ECFDF5' : '#F9FAFB'};border:1px solid ${st.enabled ? '#A7F3D0' : '#E5E7EB'};font-size:12.5px;flex-wrap:wrap">
            <div>
              ${st.enabled
                ? `<strong>☁️ Google Drive Storage đang hoạt động</strong> — Ảnh mới upload sẽ đẩy thẳng lên thư mục Drive <code>Web/media</code> (không tốn ổ cứng server).`
                : `<strong>💾 Chế độ lưu cục bộ (Local)</strong> — Ảnh tải lên đang lưu tại <code>/uploads</code> trên server.`}
            </div>
            ${st.enabled && st.folderUrl ? `<a href="${CMS.esc(st.folderUrl)}" target="_blank" class="btn btn-sm btn-outline">Mở thư mục Drive ↗</a>` : ''}
          </div>
          <div class="toolbar">
            <div class="tabs-bar" style="border:none;padding:0;margin:0">
              <button class="tab-pill ${this.activeTab === 'library' ? 'active' : ''}" onclick="AdminMedia.activeTab='library';AdminMedia.render()">🖼️ Thư viện Media (${mediaRes.pagination ? mediaRes.pagination.total : mediaRes.items.length})</button>
              <button class="tab-pill ${this.activeTab === 'gallery' ? 'active' : ''}" onclick="AdminMedia.activeTab='gallery';AdminMedia.render()">📌 Ảnh đẹp &amp; Lookbook (${galRes.items.length})</button>
            </div>
            <div class="toolbar-group">
              ${this.activeTab === 'library' && canWrite ? `
                <label class="btn btn-primary" style="cursor:pointer">
                  ${st.enabled ? '☁️ Tải ảnh lên Google Drive' : '⬆ Tải ảnh lên Server'}
                  <input type="file" id="mediaUploadInput" accept="image/jpeg,image/png,image/webp,image/gif" style="display:none" />
                </label>
              ` : ''}
              ${this.activeTab === 'gallery' && CMS.can('gallery:write') ? `
                <button class="btn btn-primary" onclick="AdminMedia.openGalleryForm()">+ Thêm Ảnh Lookbook</button>
              ` : ''}
            </div>
          </div>

          ${this.activeTab === 'library' ? `
            <div class="media-grid">
              ${mediaRes.items.map(m => `
                <div class="media-tile" style="cursor:default">
                  <img src="${CMS.esc(CMS.imgUrl(m.url))}" alt="${CMS.esc(m.alt_text)}" loading="lazy" />
                  <div class="media-tile-meta">
                    <div class="media-tile-name" title="${CMS.esc(m.filename)}">${CMS.esc(m.filename)}</div>
                    <div style="font-size:11px;color:${m.source === 'gdrive' ? '#059669' : '#6B7280'};margin:3px 0">${m.source === 'gdrive' ? '☁️ Google Drive' : (m.source === 'upload' ? '💾 Server' : '📦 Assets gốc')}</div>
                    <div style="display:flex;gap:4px;margin-top:6px">
                      <button class="btn btn-sm btn-outline" style="flex:1" onclick="navigator.clipboard?.writeText(${CMS.esc(JSON.stringify(m.url))});CMS.toast('Đã copy đường dẫn ảnh!')">Copy URL</button>
                      ${canDel ? `<button class="btn btn-sm btn-danger" onclick="AdminMedia.deleteMedia(${m.id})">✕</button>` : ''}
                    </div>
                  </div>
                </div>
              `).join('')}
            </div>
            ${CMS.renderPaginationHtml(mediaRes.pagination, 'AdminMedia.goPage')}
          ` : `
            <div class="table-wrap">
              <table class="tbl">
                <thead><tr><th>Ảnh Lookbook</th><th>Địa điểm &amp; Mùa</th><th>Tag danh mục</th><th>Thao tác</th></tr></thead>
                <tbody>
                  ${galRes.items.map(g => `
                    <tr>
                      <td>
                        <div style="display:flex;gap:10px;align-items:center">
                          <img class="thumb" src="${CMS.esc(CMS.imgUrl(g.img))}" alt="" />
                          <div><strong>${CMS.esc(g.title)}</strong><div style="font-size:11.5px;color:#6B7280">${CMS.esc(g.caption || '')}</div></div>
                        </div>
                      </td>
                      <td>${CMS.esc(g.location || '—')}<div style="font-size:11px;color:#6B7280">${CMS.esc(g.season || '')}</div></td>
                      <td>${(g.tags || []).map(t => `<span class="tree-path">${CMS.esc(t.path)}</span>`).join(' ') || '—'}</td>
                      <td>
                        ${CMS.can('gallery:delete') ? `<button class="btn btn-sm btn-danger" onclick="AdminMedia.deleteGallery(${CMS.esc(JSON.stringify(g.id))})">Xóa</button>` : '—'}
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          `}
        </div>
      `;

      const up = document.getElementById('mediaUploadInput');
      if (up) {
        up.onchange = async (e) => {
          const file = e.target.files[0];
          if (!file) return;
          const fd = new FormData();
          fd.append('file', file);
          try {
            await CMS.api('/api/media/upload', { method: 'POST', body: fd });
            CMS.toast('Tải ảnh lên thành công!');
            this.render();
          } catch (err) {
            CMS.toast('Lỗi tải ảnh: ' + err.message);
          }
        };
      }
    } catch (err) {
      host.innerHTML = `<div class="error-box">${CMS.esc(err.message)}</div>`;
    }
  },

  async deleteMedia(id) {
    if (!confirm('Xóa ảnh này khỏi thư viện Media?')) return;
    await CMS.api(`/api/media/${id}`, { method: 'DELETE' });
    CMS.toast('Đã xóa ảnh!');
    this.render();
  },

  openGalleryForm() {
    CMS.openModal({
      title: 'Thêm ảnh vào Thư viện Lookbook',
      size: 'sm',
      bodyHtml: `
        <form id="galForm" class="form-stack">
          <div class="field"><label>Tiêu đề ảnh *</label><input name="title" required /></div>
          <div class="field">
            <label>Hình ảnh *</label>
            <div style="display:flex;gap:6px">
              <input name="img" id="galImgInput" required placeholder="assets/..." />
              <button type="button" class="btn btn-sm btn-outline" onclick="CMS.pickMedia(u => document.getElementById('galImgInput').value = u)">Chọn</button>
            </div>
          </div>
          <div class="form-grid">
            <div class="field"><label>Địa điểm</label><input name="location" placeholder="Đà Lạt, Kyoto..." /></div>
            <div class="field"><label>Mùa / Khoảnh khắc</label><input name="season" placeholder="Mùa Thu, Hoàng hôn..." /></div>
          </div>
          <div class="field"><label>Chú thích (Caption)</label><textarea name="caption" rows="2"></textarea></div>
          <div class="field"><label>Gắn Tag phân cấp</label>${CMS.renderTagPickerHtml(this.galTax || [], [], 'tag_ids')}</div>
        </form>
      `,
      footHtml: `
        <button class="btn btn-outline" onclick="CMS.closeModal()">Hủy</button>
        <button class="btn btn-primary" onclick="AdminMedia.saveGallery()">Lưu Lookbook</button>
      `
    });
  },

  async saveGallery() {
    const form = document.getElementById('galForm');
    const fd = new FormData(form);
    const tag_ids = [...form.querySelectorAll('input[name="tag_ids"]:checked')].map(el => Number(el.value));
    try {
      await CMS.api('/api/media/gallery/items', {
        method: 'POST',
        body: {
          title: fd.get('title'),
          img: fd.get('img'),
          location: fd.get('location'),
          season: fd.get('season'),
          caption: fd.get('caption'),
          tag_ids
        }
      });
      CMS.closeModal();
      CMS.toast('Đã thêm ảnh Lookbook!');
      this.render();
    } catch (err) {
      CMS.toast('Lỗi: ' + err.message);
    }
  },

  async deleteGallery(id) {
    if (!confirm('Xóa mục ảnh Lookbook này?')) return;
    await CMS.api(`/api/media/gallery/items/${encodeURIComponent(id)}`, { method: 'DELETE' });
    CMS.toast('Đã xóa!');
    this.render();
  }
};
