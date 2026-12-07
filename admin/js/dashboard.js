window.AdminDashboard = {
  async render() {
    const host = document.getElementById('viewContainer');
    host.innerHTML = '<div class="card">Đang tải dữ liệu tổng quan...</div>';
    try {
      const { stats, recentLeads, topLandingPages, recentAudit } = await CMS.api('/api/admin/dashboard');
      host.innerHTML = `
        <div class="kpi-grid">
          <div class="kpi-card">
            <div class="kpi-label">Sản phẩm / Tour / Khóa học</div>
            <div class="kpi-val">${stats.products}</div>
            <div class="kpi-sub">${stats.productsPublished} đang xuất bản</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Cây Danh mục &amp; Tag</div>
            <div class="kpi-val">${stats.taxonomies}</div>
            <div class="kpi-sub">Phân cấp N-cấp tự động định tuyến</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Landing Pages (SSR SEO/GEO)</div>
            <div class="kpi-val">${stats.landingPages}</div>
            <div class="kpi-sub">${stats.landingPagesPublished} đang chạy quảng cáo</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Lead Tư vấn &amp; Đơn hàng</div>
            <div class="kpi-val">${stats.leadsTotal}</div>
            <div class="kpi-sub" style="color:#C92127;font-weight:700">${stats.leadsNew} mới chờ xử lý</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Giá trị Pipeline ước tính</div>
            <div class="kpi-val" style="font-size:21px;color:#059669">${CMS.vnd(stats.totalRevenue)}</div>
            <div class="kpi-sub">${stats.posts} bài Blog • ${stats.staffCount} nhân sự</div>
          </div>
        </div>

        <div class="grid-2">
          ${CMS.can('leads:read') ? `
          <div class="card">
            <div class="card-head">
              <h3>📥 Lead &amp; Đơn hàng mới nhất</h3>
              <button class="btn btn-sm btn-outline" onclick="navigateAdmin('leads')">Xem tất cả</button>
            </div>
            <div class="table-wrap">
              <table class="tbl">
                <thead><tr><th>Mã</th><th>Khách hàng</th><th>Sản phẩm / LP</th><th>Trạng thái</th></tr></thead>
                <tbody>
                  ${recentLeads.map(l => `
                    <tr>
                      <td><strong>${CMS.esc(l.code)}</strong></td>
                      <td>${CMS.esc(l.customer_name)}<div style="font-size:11.5px;color:#6B7280">${CMS.esc(l.customer_phone)}</div></td>
                      <td style="max-width:210px">${CMS.esc(l.product_name || l.landing_page_slug || '—')}</td>
                      <td>${CMS.statusBadge(l.status)}</td>
                    </tr>
                  `).join('') || '<tr><td colspan="4">Chưa có dữ liệu.</td></tr>'}
                </tbody>
              </table>
            </div>
          </div>` : ''}

          <div class="card">
            <div class="card-head">
              <h3>🚀 Landing Pages hiệu quả nhất</h3>
              ${CMS.can('landing:read') ? '<button class="btn btn-sm btn-primary" onclick="navigateAdmin(\'landing\')">Mở Builder</button>' : ''}
            </div>
            <div class="table-wrap">
              <table class="tbl">
                <thead><tr><th>Landing Page</th><th>Lượt xem</th><th>Lead</th><th>Xem trực tiếp</th></tr></thead>
                <tbody>
                  ${topLandingPages.map(lp => `
                    <tr>
                      <td><strong>${CMS.esc(lp.title)}</strong><div style="font-size:11px;color:#6B7280">/lp/${CMS.esc(lp.slug)}</div></td>
                      <td>${lp.view_count}</td>
                      <td><strong>${lp.lead_count}</strong></td>
                      <td><a href="/lp/${CMS.esc(lp.slug)}" target="_blank" class="btn btn-sm btn-outline">Mở ↗</a></td>
                    </tr>
                  `).join('') || '<tr><td colspan="4">Chưa có Landing Page.</td></tr>'}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        ${CMS.can('audit:read') ? `
        <div class="card">
          <div class="card-head"><h3>🕒 Nhật ký thao tác gần đây</h3></div>
          <div class="table-wrap">
            <table class="tbl">
              <thead><tr><th>Thời gian</th><th>Nhân viên</th><th>Thao tác</th><th>Chi tiết</th></tr></thead>
              <tbody>
                ${recentAudit.map(a => `
                  <tr>
                    <td style="white-space:nowrap;color:#6B7280">${CMS.esc(a.created_at)}</td>
                    <td><strong>${CMS.esc(a.username)}</strong></td>
                    <td><span class="badge b-blue">${CMS.esc(a.action)}</span></td>
                    <td>${CMS.esc(a.summary)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>` : ''}
      `;
    } catch (err) {
      host.innerHTML = `<div class="error-box">${CMS.esc(err.message)}</div>`;
    }
  }
};
