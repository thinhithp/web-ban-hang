window.AdminLeads = {
  filterType: '',
  filterStatus: '',
  filterQ: '',
  page: 1,
  staffList: [],

  goPage(p) {
    this.page = Math.max(1, Number(p) || 1);
    this.render();
  },

  async render() {
    const host = document.getElementById('viewContainer');
    host.innerHTML = '<div class="card">Đang tải danh sách Đơn hàng &amp; Lead tư vấn...</div>';
    try {
      const qs = new URLSearchParams();
      if (this.filterType) qs.set('record_type', this.filterType);
      if (this.filterStatus) qs.set('status', this.filterStatus);
      if (this.filterQ) qs.set('q', this.filterQ);
      qs.set('page', String(this.page));
      qs.set('limit', '25');

      const [leadsRes, usersRes] = await Promise.all([
        CMS.api('/api/leads?' + qs.toString()),
        CMS.api('/api/admin/users')
      ]);
      this.staffList = usersRes.users || [];
      const sum = leadsRes.summary || {};

      host.innerHTML = `
        <div class="kpi-grid">
          <div class="kpi-card"><div class="kpi-label">Tổng Lead &amp; Đơn</div><div class="kpi-val">${sum.total || 0}</div></div>
          <div class="kpi-card"><div class="kpi-label">Mới nhận (Chờ gọi)</div><div class="kpi-val" style="color:#C92127">${sum.newCount || 0}</div></div>
          <div class="kpi-card"><div class="kpi-label">Đã liên hệ</div><div class="kpi-val" style="color:#2563EB">${sum.contactedCount || 0}</div></div>
          <div class="kpi-card"><div class="kpi-label">Tiềm năng</div><div class="kpi-val" style="color:#7C3AED">${sum.qualifiedCount || 0}</div></div>
          <div class="kpi-card"><div class="kpi-label">Đã chốt thành công</div><div class="kpi-val" style="color:#059669">${sum.wonCount || 0}</div></div>
        </div>

        <div class="card">
          <div class="toolbar">
            <div class="toolbar-group">
              <input class="input-sm" id="leadSearch" placeholder="Tìm mã, tên, SĐT, sản phẩm..." value="${CMS.esc(this.filterQ)}" style="width:220px" />
              <select class="input-sm" onchange="AdminLeads.filterType=this.value;AdminLeads.page=1;AdminLeads.render()">
                <option value="">Tất cả loại</option>
                <option value="lead" ${this.filterType === 'lead' ? 'selected' : ''}>Lead Tư vấn</option>
                <option value="order" ${this.filterType === 'order' ? 'selected' : ''}>Đơn Đặt hàng</option>
              </select>
              <select class="input-sm" onchange="AdminLeads.filterStatus=this.value;AdminLeads.page=1;AdminLeads.render()">
                <option value="">Tất cả trạng thái</option>
                <option value="new" ${this.filterStatus === 'new' ? 'selected' : ''}>Mới nhận</option>
                <option value="contacted" ${this.filterStatus === 'contacted' ? 'selected' : ''}>Đã liên hệ</option>
                <option value="qualified" ${this.filterStatus === 'qualified' ? 'selected' : ''}>Tiềm năng</option>
                <option value="won" ${this.filterStatus === 'won' ? 'selected' : ''}>Đã chốt</option>
                <option value="cancelled" ${this.filterStatus === 'cancelled' ? 'selected' : ''}>Hủy</option>
              </select>
              <button class="btn btn-sm btn-outline" onclick="AdminLeads.filterQ=document.getElementById('leadSearch').value.trim();AdminLeads.page=1;AdminLeads.render()">Lọc</button>
            </div>
            ${CMS.can('leads:export') ? '<a href="/api/leads/export.csv" class="btn btn-sm btn-dark">⬇ Xuất file CSV (Excel)</a>' : ''}
          </div>

          <div class="table-wrap">
            <table class="tbl">
              <thead>
                <tr>
                  <th>Mã &amp; Loại</th>
                  <th>Khách hàng</th>
                  <th>Nguồn LP / UTM</th>
                  <th>Sản phẩm / Gói quan tâm</th>
                  <th>Giá trị</th>
                  <th>Trạng thái &amp; Phụ trách</th>
                  <th>Xử lý</th>
                </tr>
              </thead>
              <tbody>
                ${leadsRes.items.map(l => `
                  <tr>
                    <td style="white-space:nowrap">
                      <strong>${CMS.esc(l.code)}</strong>
                      <div style="margin-top:2px"><span class="badge ${l.record_type === 'order' ? 'b-red' : 'b-blue'}">${l.record_type === 'order' ? 'Đơn hàng' : 'Lead'}</span></div>
                    </td>
                    <td>
                      <strong>${CMS.esc(l.customer_name)}</strong>
                      <div style="font-size:12px;color:#059669;font-weight:700">${CMS.esc(l.customer_phone)}</div>
                      ${l.customer_email ? `<div style="font-size:11px;color:#6B7280;word-break:break-all">${CMS.esc(l.customer_email)}</div>` : ''}
                    </td>
                    <td style="max-width:165px">
                      ${l.landing_page_slug ? `<a href="/lp/${CMS.esc(l.landing_page_slug)}" target="_blank" style="font-family:monospace;font-size:11px;word-break:break-all">/lp/${CMS.esc(l.landing_page_slug)}</a>` : CMS.esc(l.channel)}
                      ${l.utm_source ? `<div style="font-size:11px;color:#6B7280">UTM: ${CMS.esc(l.utm_source)}${l.utm_campaign ? ' / ' + CMS.esc(l.utm_campaign) : ''}</div>` : ''}
                    </td>
                    <td style="max-width:210px">
                      <strong>${CMS.esc(l.product_name || '—')}</strong>
                      ${l.selected_package ? `<div style="font-size:11.5px;color:#4B5563">${CMS.esc(l.selected_package)}</div>` : ''}
                      ${l.branch ? `<div style="font-size:11px;color:#6B7280">📍 ${CMS.esc(l.branch)} ${l.preferred_date ? `• 📅 ${CMS.esc(l.preferred_date)}` : ''}</div>` : ''}
                      ${l.note ? `<div style="font-size:11px;color:#92400E;background:#FFFBEB;padding:3px 6px;border-radius:4px;margin-top:4px">"${CMS.esc(l.note)}"</div>` : ''}
                    </td>
                    <td style="white-space:nowrap"><strong>${CMS.vnd(l.total_amount)}</strong></td>
                    <td style="white-space:nowrap">
                      <div>${CMS.statusBadge(l.status)}</div>
                      <div style="font-size:11px;color:#6B7280;margin-top:3px">👤 ${CMS.esc(l.assignee_name || 'Chưa phân')}</div>
                    </td>
                    <td style="white-space:nowrap">
                      ${CMS.can('leads:write') ? `<button class="btn btn-sm btn-outline" onclick='AdminLeads.openProcess(${JSON.stringify(l).replace(/'/g, "&#39;")})'>Cập nhật</button>` : '—'}
                    </td>
                  </tr>
                `).join('') || '<tr><td colspan="7">Chưa có đơn hàng / lead nào.</td></tr>'}
              </tbody>
            </table>
          </div>
          ${CMS.renderPaginationHtml(leadsRes.pagination, 'AdminLeads.goPage')}
        </div>
      `;
    } catch (err) {
      host.innerHTML = `<div class="error-box">${CMS.esc(err.message)}</div>`;
    }
  },

  openProcess(lead) {
    CMS.openModal({
      title: `Xử lý ${lead.code} — ${lead.customer_name}`,
      size: 'sm',
      bodyHtml: `
        <form id="leadEditForm" class="form-stack">
          <div style="background:#F9FAFB;padding:10px 12px;border-radius:8px;font-size:12.5px">
            <div><strong>SĐT:</strong> ${CMS.esc(lead.customer_phone)} ${lead.customer_email ? `• <strong>Email:</strong> ${CMS.esc(lead.customer_email)}` : ''}</div>
            <div><strong>Quan tâm:</strong> ${CMS.esc(lead.product_name)} ${lead.selected_package ? `(${CMS.esc(lead.selected_package)})` : ''}</div>
            ${lead.note ? `<div><strong>Ghi chú khách:</strong> ${CMS.esc(lead.note)}</div>` : ''}
          </div>
          <div class="form-grid">
            <div class="field">
              <label>Trạng thái xử lý</label>
              <select name="status">
                <option value="new" ${lead.status === 'new' ? 'selected' : ''}>Mới nhận</option>
                <option value="contacted" ${lead.status === 'contacted' ? 'selected' : ''}>Đã liên hệ tư vấn</option>
                <option value="qualified" ${lead.status === 'qualified' ? 'selected' : ''}>Khách tiềm năng</option>
                <option value="won" ${lead.status === 'won' ? 'selected' : ''}>Đã chốt đơn / Đăng ký</option>
                <option value="cancelled" ${lead.status === 'cancelled' ? 'selected' : ''}>Hủy / Không nhu cầu</option>
              </select>
            </div>
            <div class="field">
              <label>Nhân viên phụ trách</label>
              <select name="assigned_to">
                <option value="">— Chưa phân công —</option>
                ${this.staffList.map(u => `<option value="${u.id}" ${lead.assigned_to === u.id ? 'selected' : ''}>${CMS.esc(u.full_name)} (${CMS.esc(u.role)})</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="field">
            <label>Giá trị ước tính / Thực thu (VNĐ)</label>
            <input type="number" name="total_amount" value="${lead.total_amount || 0}" />
          </div>
          <div class="field">
            <label>Ghi chú chăm sóc nội bộ</label>
            <textarea name="internal_notes" rows="3" placeholder="VD: Đã gọi Zalo lúc 15h, khách hẹn cuối tuần ghé văn phòng...">${CMS.esc(lead.internal_notes || '')}</textarea>
          </div>
        </form>
      `,
      footHtml: `
        <button class="btn btn-outline" onclick="CMS.closeModal()">Đóng</button>
        <button class="btn btn-primary" onclick="AdminLeads.saveProcess(${lead.id})">Lưu cập nhật</button>
      `
    });
  },

  async saveProcess(id) {
    const fd = new FormData(document.getElementById('leadEditForm'));
    try {
      await CMS.api(`/api/leads/${id}`, {
        method: 'PUT',
        body: {
          status: fd.get('status'),
          assigned_to: fd.get('assigned_to') ? Number(fd.get('assigned_to')) : null,
          total_amount: Number(fd.get('total_amount') || 0),
          internal_notes: fd.get('internal_notes')
        }
      });
      CMS.closeModal();
      CMS.toast('Đã cập nhật trạng thái đơn/lead!');
      this.render();
    } catch (err) {
      CMS.toast('Lỗi: ' + err.message);
    }
  }
};
