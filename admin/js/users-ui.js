window.AdminUsers = {
  users: [],
  roles: [],

  async render() {
    const host = document.getElementById('viewContainer');
    host.innerHTML = '<div class="card">Đang tải danh sách nhân viên &amp; phân quyền...</div>';
    try {
      const [uRes, auditRes] = await Promise.all([
        CMS.api('/api/admin/users'),
        CMS.api('/api/admin/audit-logs?limit=30')
      ]);
      this.users = uRes.users || [];
      this.roles = uRes.roles || [];

      host.innerHTML = `
        <div class="card">
          <div class="card-head">
            <div>
              <h3>Quản lý Nhân viên &amp; Phân quyền RBAC</h3>
              <p style="font-size:12px;color:#6B7280">Phân quyền chặt theo vai trò: Super Admin, Biên tập viên (xuất bản), Nhân viên đăng bài (tạo nháp/chờ duyệt), Tư vấn &amp; CSKH (xử lý CRM).</p>
            </div>
            <button class="btn btn-primary" onclick="AdminUsers.openUserForm()">+ Thêm nhân viên</button>
          </div>
          <div class="table-wrap">
            <table class="tbl">
              <thead><tr><th>Tài khoản</th><th>Họ tên &amp; Email</th><th>Vai trò (RBAC)</th><th>Trạng thái</th><th>Đăng nhập gần nhất</th><th>Thao tác</th></tr></thead>
              <tbody>
                ${this.users.map(u => `
                  <tr>
                    <td><strong>${CMS.esc(u.username)}</strong></td>
                    <td>${CMS.esc(u.full_name)}<div style="font-size:11.5px;color:#6B7280">${CMS.esc(u.email)}</div></td>
                    <td><span class="badge b-purple">${CMS.esc(u.role_label)}</span></td>
                    <td>${u.is_active ? '<span class="badge b-green">Hoạt động</span>' : '<span class="badge b-gray">Đã khóa</span>'}</td>
                    <td style="font-size:12px;color:#6B7280">${CMS.esc(u.last_login_at || 'Chưa đăng nhập')}</td>
                    <td>
                      <div class="toolbar-group">
                        <button class="btn btn-sm btn-outline" onclick="AdminUsers.openUserForm(${u.id})">Sửa / Phân quyền</button>
                        ${u.id !== window.CMS_USER.id ? `<button class="btn btn-sm btn-danger" onclick="AdminUsers.remove(${u.id}, ${CMS.esc(JSON.stringify(u.username))})">Xóa</button>` : ''}
                      </div>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <div class="card">
          <div class="card-head"><h3>Ma trận phân quyền hệ thống</h3></div>
          <div class="grid-2">
            ${this.roles.map(r => `
              <div style="border:1px solid #E5E7EB;border-radius:9px;padding:12px">
                <strong>${CMS.esc(r.label)}</strong>
                <div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:4px">
                  ${r.permissions.map(p => `<span class="badge b-gray">${CMS.esc(p)}</span>`).join('')}
                </div>
              </div>
            `).join('')}
          </div>
        </div>

        <div class="card">
          <div class="card-head"><h3>Nhật ký hoạt động (Audit Log)</h3></div>
          <div class="table-wrap">
            <table class="tbl">
              <thead><tr><th>Thời gian</th><th>Nhân viên</th><th>Hành động</th><th>Đối tượng</th><th>Mô tả</th></tr></thead>
              <tbody>
                ${auditRes.logs.map(l => `
                  <tr>
                    <td style="white-space:nowrap;color:#6B7280">${CMS.esc(l.created_at)}</td>
                    <td><strong>${CMS.esc(l.username)}</strong></td>
                    <td><span class="badge b-blue">${CMS.esc(l.action)}</span></td>
                    <td>${CMS.esc(l.entity_type)} #${CMS.esc(l.entity_id)}</td>
                    <td>${CMS.esc(l.summary)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
    } catch (err) {
      host.innerHTML = `<div class="error-box">${CMS.esc(err.message)}</div>`;
    }
  },

  openUserForm(editId = null) {
    const u = editId ? this.users.find(x => x.id === editId) : null;
    CMS.openModal({
      title: u ? `Sửa nhân viên: ${u.username}` : 'Tạo tài khoản nhân viên mới',
      size: 'sm',
      bodyHtml: `
        <form id="userForm" class="form-stack">
          <div class="form-grid">
            <div class="field"><label>Tên đăng nhập *</label><input name="username" required ${u ? 'disabled' : ''} value="${CMS.esc(u ? u.username : '')}" /></div>
            <div class="field"><label>Họ và tên *</label><input name="full_name" required value="${CMS.esc(u ? u.full_name : '')}" /></div>
          </div>
          <div class="field"><label>Email *</label><input type="email" name="email" required value="${CMS.esc(u ? u.email : '')}" /></div>
          <div class="form-grid">
            <div class="field">
              <label>Vai trò phân quyền (RBAC)</label>
              <select name="role">
                ${this.roles.map(r => `<option value="${r.key}" ${u?.role === r.key ? 'selected' : ''}>${CMS.esc(r.label)}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label>Trạng thái</label>
              <select name="is_active">
                <option value="1" ${!u || u.is_active ? 'selected' : ''}>Đang hoạt động</option>
                <option value="0" ${u && !u.is_active ? 'selected' : ''}>Khóa tài khoản</option>
              </select>
            </div>
          </div>
          <div class="field">
            <label>${u ? 'Đặt mật khẩu mới (để trống nếu giữ nguyên)' : 'Mật khẩu khởi tạo *'}</label>
            <input type="password" name="password" ${u ? '' : 'required'} minlength="6" placeholder="Tối thiểu 6 ký tự" />
          </div>
        </form>
      `,
      footHtml: `
        <button class="btn btn-outline" onclick="CMS.closeModal()">Hủy</button>
        <button class="btn btn-primary" onclick="AdminUsers.saveUser(${u ? u.id : 'null'})">Lưu nhân viên</button>
      `
    });
  },

  async saveUser(editId) {
    const fd = new FormData(document.getElementById('userForm'));
    const payload = {
      username: fd.get('username'),
      full_name: fd.get('full_name'),
      email: fd.get('email'),
      role: fd.get('role'),
      is_active: Number(fd.get('is_active'))
    };
    const pw = String(fd.get('password') || '');
    if (pw) payload.password = pw;

    try {
      if (editId) await CMS.api(`/api/admin/users/${editId}`, { method: 'PUT', body: payload });
      else await CMS.api('/api/admin/users', { method: 'POST', body: payload });
      CMS.closeModal();
      CMS.toast('Đã lưu tài khoản nhân viên!');
      this.render();
    } catch (err) {
      CMS.toast('Lỗi: ' + err.message);
    }
  },

  async remove(id, username) {
    if (!confirm(`Xóa vĩnh viễn tài khoản "${username}"?`)) return;
    await CMS.api(`/api/admin/users/${id}`, { method: 'DELETE' });
    CMS.toast('Đã xóa nhân viên!');
    this.render();
  },

  async renderSettings() {
    const host = document.getElementById('viewContainer');
    host.innerHTML = '<div class="card">Đang tải cài đặt...</div>';
    try {
      const [{ settings }, storageRes] = await Promise.all([
        CMS.api('/api/auth/settings'),
        CMS.api('/api/admin/storage').catch(() => ({ storage: { enabled: false, driver: 'local' }, backups: [] }))
      ]);
      const canWrite = CMS.can('settings:write');
      const st = storageRes.storage || { enabled: false, driver: 'local' };
      const backups = storageRes.backups || [];

      host.innerHTML = `
        <div class="grid-2">
          <div class="card">
            <div class="card-head"><h3>Cài đặt thương hiệu &amp; Kênh liên hệ mặc định</h3></div>
            <form id="settingsForm" class="form-stack">
              <div class="field"><label>Tên thương hiệu</label><input name="brandName" value="${CMS.esc(settings.brandName || '')}" /></div>
              <div class="field"><label>Tagline</label><input name="tagline" value="${CMS.esc(settings.tagline || '')}" /></div>
              <div class="field"><label>Domain Production (dùng cho Canonical &amp; Sitemap)</label><input name="siteUrl" value="${CMS.esc(settings.siteUrl || '')}" placeholder="https://ulife.vn" /></div>
              <div class="form-grid">
                <div class="field"><label>Hotline</label><input name="hotline" value="${CMS.esc(settings.hotline || '')}" /></div>
                <div class="field"><label>Email CSKH</label><input name="email" value="${CMS.esc(settings.email || '')}" /></div>
              </div>
              <div class="form-grid">
                <div class="field"><label>Link Zalo OA mặc định</label><input name="zaloUrl" value="${CMS.esc(settings.zaloUrl || '')}" /></div>
                <div class="field"><label>Link Messenger mặc định</label><input name="messengerUrl" value="${CMS.esc(settings.messengerUrl || '')}" /></div>
              </div>
              <div class="field"><label>Địa chỉ trụ sở (LocalBusiness GEO)</label><input name="address" value="${CMS.esc(settings.address || '')}" /></div>
              ${canWrite ? `<button type="submit" class="btn btn-primary">Lưu cài đặt</button>` : ''}
            </form>
          </div>
          <div class="card">
            <div class="card-head"><h3>Điểm cuối SEO &amp; GEO tự động (Real SSR)</h3></div>
            <div class="form-stack">
              <div class="toggle-card"><span>🗺️ XML Sitemap cho Google / Bing</span><a href="/sitemap.xml" target="_blank" class="btn btn-sm btn-outline">Mở /sitemap.xml ↗</a></div>
              <div class="toggle-card"><span>🤖 Robots.txt chuẩn Crawl</span><a href="/robots.txt" target="_blank" class="btn btn-sm btn-outline">Mở /robots.txt ↗</a></div>
              <div class="toggle-card"><span>✦ LLMs.txt cho AI Search / GEO</span><a href="/llms.txt" target="_blank" class="btn btn-sm btn-outline">Mở /llms.txt ↗</a></div>
              <div class="toggle-card"><span>🌳 Demo SSR Tag 5 cấp (Áo dài tay nam)</span><a href="/san-pham/quan-ao/ao/ao-dai-tay/ao-dai-tay-nam" target="_blank" class="btn btn-sm btn-outline">Mở SSR ↗</a></div>
              <div class="toggle-card"><span>🚀 Demo Landing Page SpaAsia Style</span><a href="/lp/tour-nhat-ban-mua-la-do" target="_blank" class="btn btn-sm btn-ok">Mở LP ↗</a></div>
              <div class="toggle-card"><span>🎓 Demo Landing Page Giáo dục</span><a href="/lp/khoa-hoc-tieng-nhat-du-hoc" target="_blank" class="btn btn-sm btn-ok">Mở LP ↗</a></div>
            </div>
          </div>
        </div>

        <div class="card" style="margin-top:16px">
          <div class="card-head">
            <div>
              <h3>☁️ Lưu trữ Google Drive &amp; Sao lưu Database (SQLite)</h3>
              <p style="font-size:12px;color:#6B7280">Đưa ảnh Media, Static Export và bản sao lưu SQLite ra Google Drive để không tốn dung lượng đĩa server.</p>
            </div>
            <div class="toolbar-group">
              ${st.enabled && st.folderUrl ? `<a href="${CMS.esc(st.folderUrl)}" target="_blank" class="btn btn-sm btn-outline">Mở thư mục Drive ↗</a>` : ''}
              ${st.enabled && canWrite ? `<button type="button" class="btn btn-primary" id="backupDbBtn" onclick="AdminUsers.backupDatabase()">☁️ Backup Database lên Drive ngay</button>` : ''}
            </div>
          </div>
          <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px;font-size:12.5px">
            <span class="badge ${st.enabled ? 'b-green' : 'b-gray'}">Trạng thái: ${st.enabled ? 'Đang bật Google Drive' : 'Lưu cục bộ (Local)'}</span>
            ${st.enabled ? `<span class="badge b-blue">Xác thực: ${CMS.esc(st.authMode)}</span>` : ''}
            ${st.folderId ? `<span class="badge b-gray">Folder ID: ${CMS.esc(st.folderId)}</span>` : ''}
          </div>
          ${storageRes.backupError ? `<div class="error-box">${CMS.esc(storageRes.backupError)}</div>` : ''}
          ${st.enabled ? `
            <div class="table-wrap">
              <table class="tbl">
                <thead><tr><th>Bản sao lưu trên Drive (Web/backups)</th><th>Dung lượng</th><th>Thời gian</th><th>Liên kết</th></tr></thead>
                <tbody>
                  ${backups.map(b => `
                    <tr>
                      <td><strong>${CMS.esc(b.name)}</strong></td>
                      <td>${b.size ? (Number(b.size) / 1024).toFixed(1) + ' KB' : '—'}</td>
                      <td style="color:#6B7280">${CMS.esc((b.createdTime || '').replace('T', ' ').slice(0, 19))}</td>
                      <td>${b.webViewLink ? `<a href="${CMS.esc(b.webViewLink)}" target="_blank" class="btn btn-sm btn-outline">Xem trên Drive ↗</a>` : '—'}</td>
                    </tr>
                  `).join('') || '<tr><td colspan="4" style="color:#6B7280">Chưa có bản sao lưu nào trên Google Drive. Bấm nút "Backup Database lên Drive ngay" để tạo bản đầu tiên.</td></tr>'}
                </tbody>
              </table>
            </div>
          ` : '<div style="font-size:12.5px;color:#6B7280">Để kích hoạt, đặt <code>STORAGE_DRIVER=gdrive</code> cùng thông tin OAuth2 trong file <code>.env</code>.</div>'}
        </div>
      `;

      const form = document.getElementById('settingsForm');
      if (form && canWrite) {
        form.onsubmit = async (e) => {
          e.preventDefault();
          const fd = new FormData(form);
          const payload = Object.fromEntries(fd.entries());
          await CMS.api('/api/auth/settings', { method: 'PUT', body: payload });
          CMS.toast('Đã lưu cài đặt hệ thống!');
        };
      }
    } catch (err) {
      host.innerHTML = `<div class="error-box">${CMS.esc(err.message)}</div>`;
    }
  },

  async backupDatabase() {
    const btn = document.getElementById('backupDbBtn');
    if (btn) { btn.disabled = true; btn.textContent = 'Đang sao lưu lên Drive...'; }
    try {
      const res = await CMS.api('/api/admin/backup-db', { method: 'POST' });
      CMS.toast(`Đã sao lưu thành công: ${res.backup?.name || 'SQLite backup'}!`);
      this.renderSettings();
    } catch (err) {
      CMS.toast('Lỗi sao lưu: ' + err.message);
      if (btn) { btn.disabled = false; btn.textContent = '☁️ Backup Database lên Drive ngay'; }
    }
  }
};
