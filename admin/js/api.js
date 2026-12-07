window.CMS = {
  async api(url, opts = {}) {
    const config = {
      method: opts.method || 'GET',
      credentials: 'same-origin',
      headers: { ...(opts.headers || {}) }
    };
    if (opts.body && !(opts.body instanceof FormData)) {
      config.headers['Content-Type'] = 'application/json';
      config.body = JSON.stringify(opts.body);
    } else if (opts.body instanceof FormData) {
      config.body = opts.body;
    }
    const res = await fetch(url, config);
    const contentType = res.headers.get('content-type') || '';
    const data = contentType.includes('application/json') ? await res.json() : await res.text();
    if (!res.ok) {
      throw new Error((data && data.error) || `Lỗi HTTP ${res.status}`);
    }
    return data;
  },

  can(perm) {
    const u = window.CMS_USER;
    if (!u) return false;
    const list = u.permissions || [];
    return list.includes('*') || list.includes(perm);
  },

  esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  },

  vnd(n) {
    return Number(n || 0).toLocaleString('vi-VN') + 'đ';
  },

  imgUrl(url, fallback = 'assets/hero_ulife_1.jpg') {
    const raw = String(url || fallback || '').trim();
    if (!raw) return '/' + fallback;
    if (/^(https?:\/\/|data:)/i.test(raw) || raw.startsWith('/')) return raw;
    return '/' + raw;
  },

  renderPaginationHtml(pagination, goExpr) {
    if (!pagination || pagination.totalPages <= 1) {
      return pagination ? `<div style="margin-top:12px;font-size:12px;color:#6B7280">Tổng cộng ${pagination.total} mục</div>` : '';
    }
    const { page, totalPages, total } = pagination;
    return `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:14px;padding-top:12px;border-top:1px solid #E5E7EB;flex-wrap:wrap">
        <span style="font-size:12.5px;color:#6B7280">Trang <strong>${page}</strong> / ${totalPages} (Tổng ${total} mục)</span>
        <div class="toolbar-group">
          <button type="button" class="btn btn-sm btn-outline" ${page <= 1 ? 'disabled' : ''} onclick="${goExpr}(${page - 1})">← Trước</button>
          <button type="button" class="btn btn-sm btn-outline" ${page >= totalPages ? 'disabled' : ''} onclick="${goExpr}(${page + 1})">Sau →</button>
        </div>
      </div>
    `;
  },

  statusBadge(status) {
    const map = {
      published: ['Đã xuất bản', 'b-green'],
      pending_review: ['Chờ duyệt', 'b-yellow'],
      draft: ['Bản nháp', 'b-gray'],
      archived: ['Lưu trữ', 'b-gray'],
      new: ['Mới nhận', 'b-red'],
      contacted: ['Đã liên hệ', 'b-blue'],
      qualified: ['Tiềm năng', 'b-purple'],
      won: ['Đã chốt', 'b-green'],
      cancelled: ['Hủy', 'b-gray']
    };
    const [label, cls] = map[status] || [status || '—', 'b-gray'];
    return `<span class="badge ${cls}">${this.esc(label)}</span>`;
  },

  toast(msg) {
    const el = document.getElementById('toastRoot');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(window._cmsToast);
    window._cmsToast = setTimeout(() => el.classList.remove('show'), 2800);
  },

  openModal({ title, bodyHtml, footHtml = '', size = '' }) {
    const root = document.getElementById('modalRoot');
    root.innerHTML = `
      <div class="modal-box ${size}">
        <div class="modal-head">
          <h3>${this.esc(title)}</h3>
          <button type="button" class="btn btn-sm btn-ghost" onclick="CMS.closeModal()">✕</button>
        </div>
        <div class="modal-body">${bodyHtml}</div>
        ${footHtml ? `<div class="modal-foot">${footHtml}</div>` : ''}
      </div>
    `;
    root.style.display = 'flex';
  },

  closeModal() {
    const root = document.getElementById('modalRoot');
    root.style.display = 'none';
    root.innerHTML = '';
  },

  // Reusable Hierarchical Tag Picker HTML (indented cleanly with CSS tree branch!)
  renderTagPickerHtml(taxItems, selectedIds = [], inputName = 'tag_ids') {
    const sel = new Set((selectedIds || []).map(Number));
    const ordered = [];
    const byParent = new Map();
    for (const item of taxItems) {
      const pid = item.parent_id || 0;
      if (!byParent.has(pid)) byParent.set(pid, []);
      byParent.get(pid).push(item);
    }
    function walk(pid) {
      for (const n of (byParent.get(pid) || [])) {
        ordered.push(n);
        walk(n.id);
      }
    }
    walk(0);
    if (!ordered.length) return '<div style="color:#6B7280;font-size:12px">Chưa có danh mục/tag.</div>';
    return `<div class="tag-picker-box">${ordered.map(n => `
      <label class="tag-pick-item" style="padding-left:${8 + n.depth * 18}px">
        ${n.depth > 0 ? '<span class="tag-tree-branch" aria-hidden="true"></span>' : ''}
        <input type="checkbox" name="${inputName}" value="${n.id}" ${sel.has(n.id) ? 'checked' : ''} />
        <span class="tag-pick-name">${this.esc(n.name)}</span>
        <span class="tag-pick-code" title="${this.esc(n.path)}">${this.esc(n.path)}</span>
      </label>
    `).join('')}</div>`;
  },

  // Reusable Lightweight Rich-Text Editor (WYSIWYG + HTML source toggle)
  renderRichEditorHtml(id, initialHtml = '') {
    return `
      <div class="rte-wrap" data-rte="${id}">
        <div class="rte-bar">
          <button type="button" class="rte-btn" onclick="CMS.rteCmd('${id}','bold')" title="In đậm"><strong>B</strong></button>
          <button type="button" class="rte-btn" onclick="CMS.rteCmd('${id}','italic')" title="In nghiêng"><em>I</em></button>
          <button type="button" class="rte-btn" onclick="CMS.rteCmd('${id}','formatBlock','H2')">H2</button>
          <button type="button" class="rte-btn" onclick="CMS.rteCmd('${id}','formatBlock','H3')">H3</button>
          <button type="button" class="rte-btn" onclick="CMS.rteCmd('${id}','insertUnorderedList')">• Danh sách</button>
          <button type="button" class="rte-btn" onclick="CMS.rteInsertImage('${id}')">🖼️ Chèn ảnh</button>
          <button type="button" class="rte-btn" id="${id}_srcBtn" onclick="CMS.rteToggleSource('${id}')" style="margin-left:auto">&lt;/&gt; HTML</button>
        </div>
        <div class="rte-editable" id="${id}_edit" contenteditable="true">${initialHtml || '<p></p>'}</div>
        <textarea class="rte-source" id="${id}_src">${this.esc(initialHtml || '')}</textarea>
      </div>
    `;
  },

  rteCmd(id, cmd, val = null) {
    const ed = document.getElementById(`${id}_edit`);
    if (!ed) return;
    ed.focus();
    document.execCommand(cmd, false, val);
  },

  rteInsertImage(id) {
    this.pickMedia((url) => {
      const ed = document.getElementById(`${id}_edit`);
      if (!ed) return;
      ed.focus();
      const src = this.imgUrl(url);
      document.execCommand('insertHTML', false, `<p><img src="${src}" alt="Ulife image" /></p>`);
    });
  },

  rteToggleSource(id) {
    const ed = document.getElementById(`${id}_edit`);
    const ta = document.getElementById(`${id}_src`);
    const btn = document.getElementById(`${id}_srcBtn`);
    if (!ed || !ta) return;
    const showingSrc = ta.style.display === 'block';
    if (showingSrc) {
      ed.innerHTML = ta.value;
      ta.style.display = 'none';
      ed.style.display = 'block';
      btn.classList.remove('active');
    } else {
      ta.value = ed.innerHTML;
      ed.style.display = 'none';
      ta.style.display = 'block';
      btn.classList.add('active');
    }
  },

  getRichEditorValue(id) {
    const ed = document.getElementById(`${id}_edit`);
    const ta = document.getElementById(`${id}_src`);
    if (ta && ta.style.display === 'block') return ta.value;
    return ed ? ed.innerHTML : '';
  },

  // Reusable Media Library Picker popup
  async pickMedia(onSelect) {
    try {
      const { items } = await this.api('/api/media');
      const prevHtml = document.getElementById('modalRoot').innerHTML;
      const overlay = document.createElement('div');
      overlay.className = 'modal-backdrop';
      overlay.style.zIndex = '250';
      overlay.innerHTML = `
        <div class="modal-box">
          <div class="modal-head">
            <h3>Chọn ảnh từ Thư viện Media</h3>
            <button type="button" class="btn btn-sm btn-ghost" id="closePickerBtn">✕</button>
          </div>
          <div class="modal-body">
            <div class="toolbar">
              <input type="text" id="pickerSearch" class="input-sm" placeholder="Tìm tên ảnh..." style="width:240px" />
              <label class="btn btn-sm btn-primary" style="cursor:pointer">
                ⬆ Tải ảnh mới
                <input type="file" id="pickerUpload" accept="image/jpeg,image/png,image/webp,image/gif" style="display:none" />
              </label>
            </div>
            <div class="media-grid" id="pickerGrid"></div>
          </div>
        </div>
      `;
      document.body.appendChild(overlay);
      const close = () => overlay.remove();
      overlay.querySelector('#closePickerBtn').onclick = close;

      let currentItems = items;
      const paint = (list) => {
        overlay.querySelector('#pickerGrid').innerHTML = list.map(m => `
          <div class="media-tile" data-url="${this.esc(m.url)}">
            <img src="${this.esc(this.imgUrl(m.url))}" alt="${this.esc(m.alt_text)}" loading="lazy" />
            <div class="media-tile-meta"><div class="media-tile-name">${this.esc(m.filename)}</div></div>
          </div>
        `).join('');
        overlay.querySelectorAll('.media-tile').forEach(tile => {
          tile.onclick = () => {
            onSelect(tile.dataset.url);
            close();
          };
        });
      };
      paint(currentItems);

      overlay.querySelector('#pickerSearch').oninput = (e) => {
        const q = e.target.value.toLowerCase();
        paint(currentItems.filter(i => i.filename.toLowerCase().includes(q) || (i.alt_text || '').toLowerCase().includes(q)));
      };
      overlay.querySelector('#pickerUpload').onchange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const fd = new FormData();
        fd.append('file', file);
        const res = await this.api('/api/media/upload', { method: 'POST', body: fd });
        currentItems = [res.item, ...currentItems];
        paint(currentItems);
        this.toast('Đã tải ảnh lên thư viện!');
      };
    } catch (err) {
      this.toast('Lỗi tải thư viện ảnh: ' + err.message);
    }
  }
};
