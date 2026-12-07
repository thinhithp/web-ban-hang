window.AdminLanding = {
  templates: [],
  products: [],
  editing: null,
  builderTab: 'setup',
  previewMode: 'desktop',

  async render() {
    this.editing = null;
    const host = document.getElementById('viewContainer');
    host.innerHTML = '<div class="card">Đang tải danh sách Landing Pages...</div>';
    try {
      const [lpRes, tplRes, prodRes] = await Promise.all([
        CMS.api('/api/landing-pages'),
        CMS.api('/api/landing-pages/templates'),
        CMS.api('/api/products')
      ]);
      this.templates = tplRes.templates || [];
      this.products = prodRes.items || [];
      const canWrite = CMS.can('landing:write');
      const canDel = CMS.can('landing:delete');

      host.innerHTML = `
        <div class="card">
          <div class="card-head">
            <div>
              <h3>Danh sách Landing Pages riêng cho từng Sản phẩm / Tour / Khóa học</h3>
              <p style="font-size:12px;color:#6B7280">Mỗi Landing Page được render HTML phía server (SSR) chuẩn SEO/GEO, có thể ẩn/hiện độc lập Giỏ hàng, Form tư vấn, Zalo, Messenger, Hotline, Email.</p>
            </div>
            ${canWrite ? `<button class="btn btn-primary" onclick="AdminLanding.openNew()">+ Tạo Landing Page mới</button>` : ''}
          </div>

          <div class="grid-2" style="margin-bottom:18px">
            ${this.templates.map(t => `
              <div style="border:1px solid #E5E7EB;border-radius:10px;padding:12px 14px;background:#FAFAFA;display:flex;justify-content:space-between;gap:10px;align-items:center">
                <div>
                  <strong style="font-size:13.5px">${CMS.esc(t.name)}</strong>
                  <div style="font-size:11.5px;color:#6B7280;margin-top:2px">Phù hợp: ${CMS.esc(t.bestFor)}</div>
                </div>
                ${canWrite ? `<button class="btn btn-sm btn-outline" onclick="AdminLanding.openNew('${t.id}')">Dùng mẫu này</button>` : ''}
              </div>
            `).join('')}
          </div>

          <div class="table-wrap">
            <table class="tbl">
              <thead>
                <tr>
                  <th>Landing Page &amp; URL</th>
                  <th>Mẫu giao diện</th>
                  <th>Kênh chuyển đổi đang bật</th>
                  <th>Xem / Lead</th>
                  <th>Trạng thái</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                ${lpRes.items.map(lp => {
                  const c = lp.conversion || {};
                  const chBadges = [
                    c.showCart ? '<span class="badge b-red">Giỏ hàng</span>' : '',
                    c.showLeadForm ? '<span class="badge b-green">Form Tư vấn</span>' : '',
                    c.showZalo ? '<span class="badge b-blue">Zalo</span>' : '',
                    c.showMessenger ? '<span class="badge b-purple">Messenger</span>' : '',
                    c.showPhone ? '<span class="badge b-gray">Hotline</span>' : '',
                    c.showEmail ? '<span class="badge b-yellow">Email</span>' : ''
                  ].filter(Boolean).join(' ');
                  return `
                    <tr>
                      <td>
                        <strong>${CMS.esc(lp.title)}</strong>
                        <div style="font-size:11.5px;color:#C92127;font-family:monospace">/lp/${CMS.esc(lp.slug)}</div>
                      </td>
                      <td><span class="badge b-gray">${CMS.esc(lp.template_id)}</span></td>
                      <td><div style="display:flex;flex-wrap:wrap;gap:4px">${chBadges || '—'}</div></td>
                      <td><strong>${lp.view_count}</strong> xem / <strong style="color:#059669">${lp.lead_count}</strong> lead</td>
                      <td>${CMS.statusBadge(lp.status)}</td>
                      <td>
                        <div class="toolbar-group">
                          <a href="/lp/${CMS.esc(lp.slug)}" target="_blank" class="btn btn-sm btn-ok">Mở SSR ↗</a>
                          ${canWrite ? `<button class="btn btn-sm btn-primary" onclick="AdminLanding.openEdit(${lp.id})">Thiết kế</button>` : ''}
                          <button class="btn btn-sm btn-outline" onclick="AdminLanding.exportStatic(${lp.id})">Xuất HTML</button>
                          ${canDel ? `<button class="btn btn-sm btn-danger" onclick="AdminLanding.remove(${lp.id}, ${CMS.esc(JSON.stringify(lp.title))})">Xóa</button>` : ''}
                        </div>
                      </td>
                    </tr>
                  `;
                }).join('') || '<tr><td colspan="6">Chưa có Landing Page nào.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      `;
    } catch (err) {
      host.innerHTML = `<div class="error-box">${CMS.esc(err.message)}</div>`;
    }
  },

  async createFromProduct(productId) {
    if (!this.templates.length) {
      const [tplRes, prodRes] = await Promise.all([
        CMS.api('/api/landing-pages/templates'),
        CMS.api('/api/products')
      ]);
      this.templates = tplRes.templates || [];
      this.products = prodRes.items || [];
    }
    const prod = this.products.find(p => p.id === productId);
    const defaultTpl = prod?.product_type === 'course' ? 'edu-travel-consult' : prod?.product_type === 'tour' ? 'spa-storytelling' : 'ads-flashsale';
    window.navigateAdmin('landing');
    setTimeout(() => this.openNew(defaultTpl, productId), 60);
  },

  async openNew(templateId = 'spa-storytelling', productId = '') {
    try {
      const { blueprint, product } = await CMS.api('/api/landing-pages/blueprint', {
        method: 'POST',
        body: { template_id: templateId, product_id: productId || null }
      });
      this.editing = {
        id: null,
        title: product ? `${product.name} — Ưu đãi đặc biệt` : 'Landing Page Sản Phẩm Mới',
        slug: product ? product.slug : '',
        product_id: productId || '',
        template_id: blueprint.template_id,
        status: CMS.can('landing:publish') ? 'published' : 'pending_review',
        theme: blueprint.theme,
        sections: blueprint.sections,
        conversion: blueprint.conversion,
        seo: blueprint.seo
      };
      this.builderTab = 'setup';
      this.renderBuilder();
    } catch (err) {
      CMS.toast('Lỗi khởi tạo mẫu: ' + err.message);
    }
  },

  async openEdit(id) {
    try {
      const { item } = await CMS.api(`/api/landing-pages/${id}`);
      this.editing = item;
      this.builderTab = 'setup';
      this.renderBuilder();
    } catch (err) {
      CMS.toast('Lỗi tải Landing Page: ' + err.message);
    }
  },

  renderBuilder() {
    const host = document.getElementById('viewContainer');
    const lp = this.editing;
    const canPublish = CMS.can('landing:publish');

    host.innerHTML = `
      <div class="toolbar" style="background:#fff;padding:12px 16px;border-radius:10px;border:1px solid #E5E7EB">
        <div class="toolbar-group">
          <button class="btn btn-sm btn-outline" onclick="AdminLanding.render()">← Danh sách</button>
          <strong>${lp.id ? `Đang thiết kế: /lp/${CMS.esc(lp.slug)}` : 'Tạo Landing Page mới'}</strong>
        </div>
        <div class="toolbar-group">
          <button class="btn btn-sm btn-outline" onclick="AdminLanding.refreshPreview()">🔄 Cập nhật Xem trước</button>
          ${lp.id ? `<button class="btn btn-sm btn-outline" onclick="AdminLanding.exportStatic(${lp.id})">⬇ Xuất HTML tĩnh</button>` : ''}
          ${lp.id ? `<a href="/lp/${CMS.esc(lp.slug)}" target="_blank" class="btn btn-sm btn-ok">Mở URL thật ↗</a>` : ''}
          <button class="btn btn-sm btn-primary" onclick="AdminLanding.save()">💾 Lưu &amp; Xuất bản</button>
        </div>
      </div>

      <div class="builder-layout ${this.widePreview ? 'wide-preview' : ''}" id="builderLayout">
        <div class="builder-editor">
          <div class="tabs-bar">
            <button class="tab-pill ${this.builderTab === 'setup' ? 'active' : ''}" onclick="AdminLanding.switchTab('setup')">1. Mẫu &amp; Chung</button>
            <button class="tab-pill ${this.builderTab === 'sections' ? 'active' : ''}" onclick="AdminLanding.switchTab('sections')">2. Các khối (${lp.sections.length})</button>
            <button class="tab-pill ${this.builderTab === 'conversion' ? 'active' : ''}" onclick="AdminLanding.switchTab('conversion')">3. CTA &amp; Liên hệ</button>
            <button class="tab-pill ${this.builderTab === 'seo' ? 'active' : ''}" onclick="AdminLanding.switchTab('seo')">4. SEO &amp; GEO</button>
          </div>
          <div id="builderTabBody"></div>
        </div>

        <div class="builder-preview-wrap">
          <div class="preview-toolbar">
            <span>👁️ Xem trước trực tiếp SSR (HTML thật)</span>
            <div class="toolbar-group">
              <button class="btn btn-sm ${this.previewMode === 'desktop' ? 'btn-primary' : 'btn-dark'}" onclick="AdminLanding.setPreviewMode('desktop')">🖥 Desktop</button>
              <button class="btn btn-sm ${this.previewMode === 'mobile' ? 'btn-primary' : 'btn-dark'}" onclick="AdminLanding.setPreviewMode('mobile')">📱 Mobile</button>
              <button class="btn btn-sm btn-dark" onclick="AdminLanding.toggleWidePreview()">${this.widePreview ? '⊟ Chia 2 cột' : '⛶ Phóng to'}</button>
            </div>
          </div>
          <div class="preview-frame-holder">
            <iframe id="lpPreviewFrame" class="preview-frame ${this.previewMode === 'mobile' ? 'mobile' : ''}" title="Landing Page Preview"></iframe>
          </div>
        </div>
      </div>
    `;

    this.renderBuilderTabContent(canPublish);
    this.refreshPreview();
  },

  switchTab(tab) {
    this.builderTab = tab;
    this.renderBuilder();
  },

  setPreviewMode(mode) {
    this.previewMode = mode;
    const f = document.getElementById('lpPreviewFrame');
    if (f) f.classList.toggle('mobile', mode === 'mobile');
  },

  toggleWidePreview() {
    this.widePreview = !this.widePreview;
    this.renderBuilder();
  },

  renderBuilderTabContent(canPublish) {
    const body = document.getElementById('builderTabBody');
    const lp = this.editing;

    if (this.builderTab === 'setup') {
      const th = lp.theme || {};
      body.innerHTML = `
        <div class="form-stack">
          <div class="field">
            <label>Tiêu đề Landing Page *</label>
            <input value="${CMS.esc(lp.title)}" oninput="AdminLanding.editing.title=this.value" />
          </div>
          <div class="form-grid">
            <div class="field">
              <label>Đường dẫn URL (/lp/...)</label>
              <input value="${CMS.esc(lp.slug)}" placeholder="tu-dong-tao" oninput="AdminLanding.editing.slug=this.value" />
            </div>
            <div class="field">
              <label>Trạng thái</label>
              <select onchange="AdminLanding.editing.status=this.value">
                <option value="draft" ${lp.status === 'draft' ? 'selected' : ''}>Bản nháp</option>
                <option value="pending_review" ${lp.status === 'pending_review' ? 'selected' : ''}>Chờ duyệt</option>
                ${canPublish ? `<option value="published" ${lp.status === 'published' ? 'selected' : ''}>Đã xuất bản (Public SSR)</option>` : ''}
              </select>
            </div>
          </div>
          <div class="field">
            <label>Gắn với Sản phẩm / Tour / Khóa học</label>
            <select id="lpProdSel" onchange="AdminLanding.editing.product_id=this.value">
              <option value="">— Độc lập (không gắn sản phẩm) —</option>
              ${this.products.map(p => `<option value="${CMS.esc(p.id)}" ${lp.product_id === p.id ? 'selected' : ''}>${CMS.esc(p.name)} (${CMS.vnd(p.sale_price)})</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>Mẫu giao diện (Template)</label>
            <select id="lpTplSel" onchange="AdminLanding.editing.template_id=this.value">
              ${this.templates.map(t => `<option value="${t.id}" ${lp.template_id === t.id ? 'selected' : ''}>${CMS.esc(t.name)}</option>`).join('')}
            </select>
            <button type="button" class="btn btn-sm btn-outline" style="margin-top:6px" onclick="AdminLanding.applyTemplatePreset()">✨ Nạp lại khung nội dung từ Mẫu &amp; Sản phẩm đã chọn</button>
          </div>
          <div class="field">
            <label>Bảng màu thương hiệu Landing Page</label>
            <div class="form-grid">
              <label class="toggle-card"><span>Màu chính (Header/CTA)</span><input type="color" value="${CMS.esc(th.primary || '#8B4527')}" onchange="AdminLanding.editing.theme.primary=this.value;AdminLanding.refreshPreview()" /></label>
              <label class="toggle-card"><span>Màu nhấn (Badge/Giá)</span><input type="color" value="${CMS.esc(th.accent || '#C92127')}" onchange="AdminLanding.editing.theme.accent=this.value;AdminLanding.refreshPreview()" /></label>
              <label class="toggle-card"><span>Nền kem nhẹ</span><input type="color" value="${CMS.esc(th.bgCream || '#F7F0E4')}" onchange="AdminLanding.editing.theme.bgCream=this.value;AdminLanding.refreshPreview()" /></label>
              <label class="toggle-card"><span>Màu chữ đậm / Footer</span><input type="color" value="${CMS.esc(th.dark || '#2C1B12')}" onchange="AdminLanding.editing.theme.dark=this.value;AdminLanding.refreshPreview()" /></label>
            </div>
          </div>
        </div>
      `;
      return;
    }

    if (this.builderTab === 'sections') {
      body.innerHTML = lp.sections.map((sec, idx) => {
        const d = sec.data || {};
        return `
          <div class="sec-accordion">
            <div class="sec-acc-head">
              <label class="check-row" style="font-weight:700">
                <input type="checkbox" ${sec.enabled !== false ? 'checked' : ''} onchange="AdminLanding.editing.sections[${idx}].enabled=this.checked;AdminLanding.refreshPreview()" />
                <span>${idx + 1}. ${CMS.esc(sec.title || sec.type)}</span>
              </label>
              <div class="toolbar-group">
                <button type="button" class="btn btn-sm btn-ghost" onclick="AdminLanding.moveSection(${idx}, -1)">↑</button>
                <button type="button" class="btn btn-sm btn-ghost" onclick="AdminLanding.moveSection(${idx}, 1)">↓</button>
                <button type="button" class="btn btn-sm btn-outline" onclick="const b=this.closest('.sec-accordion').querySelector('.sec-acc-body');b.style.display=b.style.display==='none'?'flex':'none'">Sửa</button>
              </div>
            </div>
            <div class="sec-acc-body" style="display:${idx === 0 ? 'flex' : 'none'}">
              ${this.renderSectionFields(sec, idx)}
            </div>
          </div>
        `;
      }).join('');
      return;
    }

    if (this.builderTab === 'conversion') {
      const c = lp.conversion || {};
      const fc = c.formConfig || (c.formConfig = {});
      body.innerHTML = `
        <div class="form-stack">
          <div style="font-size:12.5px;color:#4B5563;background:#EFF6FF;padding:10px 12px;border-radius:8px">
            <strong>💡 Bật / Ẩn linh hoạt theo ngành hàng:</strong> Giáo dục &amp; Tour du lịch nên bật <em>Form tư vấn + Zalo + Messenger + Hotline + Email</em> và ẩn <em>Giỏ hàng</em>; sản phẩm bán lẻ có thể bật cả <em>Giỏ hàng + Đặt nhanh</em>.
          </div>

          <div class="toggle-grid">
            <label class="toggle-card"><span>🛒 Nút Thêm giỏ hàng</span><input type="checkbox" ${c.showCart ? 'checked' : ''} onchange="AdminLanding.editing.conversion.showCart=this.checked;AdminLanding.refreshPreview()" /></label>
            <label class="toggle-card"><span>📋 Form Đăng ký tư vấn</span><input type="checkbox" ${c.showLeadForm ? 'checked' : ''} onchange="AdminLanding.editing.conversion.showLeadForm=this.checked;AdminLanding.refreshPreview()" /></label>
            <label class="toggle-card"><span>💬 Nút Chat Zalo</span><input type="checkbox" ${c.showZalo ? 'checked' : ''} onchange="AdminLanding.editing.conversion.showZalo=this.checked;AdminLanding.refreshPreview()" /></label>
            <label class="toggle-card"><span>⚡ Nút Chat Messenger</span><input type="checkbox" ${c.showMessenger ? 'checked' : ''} onchange="AdminLanding.editing.conversion.showMessenger=this.checked;AdminLanding.refreshPreview()" /></label>
            <label class="toggle-card"><span>📞 Nút Gọi điện Hotline</span><input type="checkbox" ${c.showPhone ? 'checked' : ''} onchange="AdminLanding.editing.conversion.showPhone=this.checked;AdminLanding.refreshPreview()" /></label>
            <label class="toggle-card"><span>✉️ Nút Gửi Email tư vấn</span><input type="checkbox" ${c.showEmail ? 'checked' : ''} onchange="AdminLanding.editing.conversion.showEmail=this.checked;AdminLanding.refreshPreview()" /></label>
          </div>
          <label class="toggle-card"><span>📌 Thanh nút liên hệ nổi góc phải (Floating Contact Bar)</span><input type="checkbox" ${c.showFloatingBar ? 'checked' : ''} onchange="AdminLanding.editing.conversion.showFloatingBar=this.checked;AdminLanding.refreshPreview()" /></label>

          <div class="form-grid">
            <div class="field"><label>Link Chat Zalo</label><input value="${CMS.esc(c.zaloUrl || '')}" onchange="AdminLanding.editing.conversion.zaloUrl=this.value" placeholder="https://zalo.me/..." /></div>
            <div class="field"><label>Link Messenger</label><input value="${CMS.esc(c.messengerUrl || '')}" onchange="AdminLanding.editing.conversion.messengerUrl=this.value" placeholder="https://m.me/..." /></div>
            <div class="field"><label>Số Hotline gọi trực tiếp</label><input value="${CMS.esc(c.phoneNumber || '')}" onchange="AdminLanding.editing.conversion.phoneNumber=this.value" /></div>
            <div class="field"><label>Email nhận tư vấn</label><input value="${CMS.esc(c.emailAddress || '')}" onchange="AdminLanding.editing.conversion.emailAddress=this.value" /></div>
          </div>

          <hr style="border:none;border-top:1px dashed #E5E7EB" />
          <div style="font-weight:800">Tùy chỉnh Form Đăng ký tư vấn / Đặt lịch</div>
          <div class="field"><label>Chữ trên nút gửi Form</label><input value="${CMS.esc(fc.submitText || 'ĐĂNG KÝ TƯ VẤN NGAY')}" onchange="AdminLanding.editing.conversion.formConfig.submitText=this.value" /></div>
          <div class="toggle-grid">
            <label class="check-row"><input type="checkbox" ${fc.showEmailField ? 'checked' : ''} onchange="AdminLanding.editing.conversion.formConfig.showEmailField=this.checked;AdminLanding.refreshPreview()" /> Hiện ô Email</label>
            <label class="check-row"><input type="checkbox" ${fc.showBranchField ? 'checked' : ''} onchange="AdminLanding.editing.conversion.formConfig.showBranchField=this.checked;AdminLanding.refreshPreview()" /> Hiện chọn Chi nhánh</label>
            <label class="check-row"><input type="checkbox" ${fc.showPackageField ? 'checked' : ''} onchange="AdminLanding.editing.conversion.formConfig.showPackageField=this.checked;AdminLanding.refreshPreview()" /> Hiện chọn Gói / Khóa</label>
            <label class="check-row"><input type="checkbox" ${fc.showDateField ? 'checked' : ''} onchange="AdminLanding.editing.conversion.formConfig.showDateField=this.checked;AdminLanding.refreshPreview()" /> Hiện chọn Ngày hẹn</label>
          </div>
          <div class="field">
            <label>Danh sách chi nhánh / cơ sở (ngăn cách bằng dấu phẩy)</label>
            <input value="${CMS.esc((fc.branches || []).join(', '))}" onchange="AdminLanding.editing.conversion.formConfig.branches=this.value.split(',').map(s=>s.trim()).filter(Boolean)" />
          </div>
          <div class="field">
            <label>Danh sách gói / sản phẩm trong dropdown Form (ngăn cách bằng dấu phẩy)</label>
            <input value="${CMS.esc((fc.packages || []).join(', '))}" onchange="AdminLanding.editing.conversion.formConfig.packages=this.value.split(',').map(s=>s.trim()).filter(Boolean)" />
          </div>
        </div>
      `;
      return;
    }

    if (this.builderTab === 'seo') {
      const s = lp.seo || {};
      body.innerHTML = `
        <div class="form-stack">
          <div class="field"><label>Meta Title (SEO)</label><input value="${CMS.esc(s.metaTitle || '')}" onchange="AdminLanding.editing.seo.metaTitle=this.value" /></div>
          <div class="field"><label>Meta Description (SEO)</label><textarea rows="2" onchange="AdminLanding.editing.seo.metaDescription=this.value">${CMS.esc(s.metaDescription || '')}</textarea></div>
          <div class="field"><label>Từ khóa mục tiêu (Keywords)</label><input value="${CMS.esc(s.keywords || '')}" onchange="AdminLanding.editing.seo.keywords=this.value" /></div>
          <div class="field">
            <label>Ảnh đại diện chia sẻ Facebook / Zalo (OG Image)</label>
            <div style="display:flex;gap:6px">
              <input id="lpOgImg" value="${CMS.esc(s.ogImage || '')}" onchange="AdminLanding.editing.seo.ogImage=this.value" />
              <button type="button" class="btn btn-sm btn-outline" onclick="CMS.pickMedia(u => { document.getElementById('lpOgImg').value=u; AdminLanding.editing.seo.ogImage=u; })">Chọn</button>
            </div>
          </div>
          <div class="form-grid">
            <div class="field"><label>Khu vực địa lý (GEO Region)</label><input value="${CMS.esc(s.geoRegion || '')}" onchange="AdminLanding.editing.seo.geoRegion=this.value" placeholder="Hà Nội, TP.HCM, Nhật Bản..." /></div>
            <div class="field"><label>Địa chỉ LocalBusiness (GEO)</label><input value="${CMS.esc(s.geoAddress || '')}" onchange="AdminLanding.editing.seo.geoAddress=this.value" /></div>
          </div>
          <div class="field"><label>Tóm tắt chuẩn AI / GEO (hiện trong LLMs.txt &amp; Schema)</label><textarea rows="3" onchange="AdminLanding.editing.seo.aiSummary=this.value">${CMS.esc(s.aiSummary || '')}</textarea></div>
          <div class="form-grid-3">
            <div class="field"><label>Facebook Pixel ID</label><input value="${CMS.esc(s.fbPixelId || '')}" onchange="AdminLanding.editing.seo.fbPixelId=this.value" placeholder="1234567890" /></div>
            <div class="field"><label>Google Analytics 4 ID</label><input value="${CMS.esc(s.ga4Id || '')}" onchange="AdminLanding.editing.seo.ga4Id=this.value" placeholder="G-XXXXXXXX" /></div>
            <div class="field"><label>TikTok Pixel ID</label><input value="${CMS.esc(s.tiktokPixelId || '')}" onchange="AdminLanding.editing.seo.tiktokPixelId=this.value" /></div>
          </div>
        </div>
      `;
    }
  },

  renderSectionFields(sec, idx) {
    const d = sec.data || (sec.data = {});
    if (sec.type === 'hero') {
      return `
        <div class="field"><label>Nhãn ưu đãi (Badge)</label><input value="${CMS.esc(d.badge || '')}" onchange="AdminLanding.editing.sections[${idx}].data.badge=this.value" /></div>
        <div class="field"><label>Tiêu đề chính (H1)</label><input value="${CMS.esc(d.heading || '')}" onchange="AdminLanding.editing.sections[${idx}].data.heading=this.value" /></div>
        <div class="field"><label>Mô tả phụ</label><textarea rows="2" onchange="AdminLanding.editing.sections[${idx}].data.subtitle=this.value">${CMS.esc(d.subtitle || '')}</textarea></div>
        <div class="field">
          <label>Ảnh Hero</label>
          <div style="display:flex;gap:6px">
            <input id="secImg_${idx}" value="${CMS.esc(d.image || '')}" onchange="AdminLanding.editing.sections[${idx}].data.image=this.value" />
            <button type="button" class="btn btn-sm btn-outline" onclick="CMS.pickMedia(u=>{document.getElementById('secImg_${idx}').value=u;AdminLanding.editing.sections[${idx}].data.image=u;AdminLanding.refreshPreview();})">Chọn ảnh</button>
          </div>
        </div>
        <div class="form-grid">
          <div class="field"><label>Nút CTA chính</label><input value="${CMS.esc(d.ctaPrimary || '')}" onchange="AdminLanding.editing.sections[${idx}].data.ctaPrimary=this.value" /></div>
          <div class="field"><label>Nút CTA phụ</label><input value="${CMS.esc(d.ctaSecondary || '')}" onchange="AdminLanding.editing.sections[${idx}].data.ctaSecondary=this.value" /></div>
        </div>
      `;
    }
    if (sec.type === 'story_video') {
      return `
        <div class="field"><label>Nhãn phụ (Eyebrow)</label><input value="${CMS.esc(d.eyebrow || '')}" onchange="AdminLanding.editing.sections[${idx}].data.eyebrow=this.value" /></div>
        <div class="field"><label>Tiêu đề giới thiệu</label><input value="${CMS.esc(d.heading || '')}" onchange="AdminLanding.editing.sections[${idx}].data.heading=this.value" /></div>
        <div class="field"><label>Nội dung kể chuyện</label><textarea rows="3" onchange="AdminLanding.editing.sections[${idx}].data.description=this.value">${CMS.esc(d.description || '')}</textarea></div>
        <div class="field"><label>Link nhúng YouTube Embed (tùy chọn)</label><input value="${CMS.esc(d.videoUrl || '')}" placeholder="https://www.youtube.com/embed/..." onchange="AdminLanding.editing.sections[${idx}].data.videoUrl=this.value" /></div>
      `;
    }
    if (sec.type === 'ai_geo_summary') {
      return `
        <div class="field"><label>Tiêu đề hộp Quick Facts</label><input value="${CMS.esc(d.heading || '')}" onchange="AdminLanding.editing.sections[${idx}].data.heading=this.value" /></div>
        <div class="field"><label>Đoạn tóm tắt chuẩn AI / GEO</label><textarea rows="3" onchange="AdminLanding.editing.sections[${idx}].data.summary=this.value">${CMS.esc(d.summary || '')}</textarea></div>
      `;
    }
    if (sec.type === 'lead_form') {
      return `
        <div class="field"><label>Tiêu đề Form</label><input value="${CMS.esc(d.heading || '')}" onchange="AdminLanding.editing.sections[${idx}].data.heading=this.value" /></div>
        <div class="field"><label>Ghi chú dưới tiêu đề</label><textarea rows="2" onchange="AdminLanding.editing.sections[${idx}].data.subtitle=this.value">${CMS.esc(d.subtitle || '')}</textarea></div>
      `;
    }
    // Generic JSON editor for complex list sections (pricing_tabs, specs_table, experts_team, reviews, faq)
    return `
      <div class="field"><label>Tiêu đề khối</label><input value="${CMS.esc(d.heading || '')}" onchange="AdminLanding.editing.sections[${idx}].data.heading=this.value" /></div>
      <div class="field">
        <label>Dữ liệu chi tiết khối (JSON — chỉnh trực tiếp gói giá, thông số, FAQ, đánh giá)</label>
        <textarea rows="6" style="font-family:monospace;font-size:12px" onchange="AdminLanding.updateSectionJson(${idx}, this.value)">${CMS.esc(JSON.stringify(d, null, 2))}</textarea>
      </div>
    `;
  },

  updateSectionJson(idx, raw) {
    try {
      this.editing.sections[idx].data = JSON.parse(raw);
      this.refreshPreview();
    } catch {
      CMS.toast('JSON chưa đúng cú pháp — vui lòng kiểm tra lại dấu phẩy/ngoặc.');
    }
  },

  moveSection(idx, delta) {
    const target = idx + delta;
    const arr = this.editing.sections;
    if (target < 0 || target >= arr.length) return;
    [arr[idx], arr[target]] = [arr[target], arr[idx]];
    this.renderBuilder();
  },

  async applyTemplatePreset() {
    const tplId = document.getElementById('lpTplSel').value;
    const prodId = document.getElementById('lpProdSel').value;
    const { blueprint } = await CMS.api('/api/landing-pages/blueprint', {
      method: 'POST',
      body: { template_id: tplId, product_id: prodId || null }
    });
    this.editing.template_id = blueprint.template_id;
    this.editing.theme = blueprint.theme;
    this.editing.sections = blueprint.sections;
    this.editing.conversion = blueprint.conversion;
    this.editing.seo = { ...this.editing.seo, ...blueprint.seo };
    CMS.toast('Đã nạp lại khung mẫu mới!');
    this.renderBuilder();
  },

  async refreshPreview() {
    const frame = document.getElementById('lpPreviewFrame');
    if (!frame || !this.editing) return;
    try {
      const html = await CMS.api('/api/landing-pages/preview', {
        method: 'POST',
        body: this.editing
      });
      frame.srcdoc = html;
    } catch (err) {
      CMS.toast('Lỗi xem trước: ' + err.message);
    }
  },

  async save() {
    const lp = this.editing;
    try {
      let res;
      if (lp.id) res = await CMS.api(`/api/landing-pages/${lp.id}`, { method: 'PUT', body: lp });
      else res = await CMS.api('/api/landing-pages', { method: 'POST', body: lp });
      this.editing = res.item;
      CMS.toast(`Đã lưu Landing Page /lp/${res.item.slug}!`);
      this.renderBuilder();
    } catch (err) {
      CMS.toast('Lỗi lưu Landing Page: ' + err.message);
    }
  },

  async exportStatic(id) {
    try {
      const res = await CMS.api(`/api/landing-pages/${id}/export`, { method: 'POST' });
      CMS.toast(`Đã xuất file tĩnh: ${res.file}`);
      window.open(res.downloadUrl, '_blank');
    } catch (err) {
      CMS.toast('Lỗi xuất HTML: ' + err.message);
    }
  },

  async remove(id, title) {
    if (!confirm(`Xóa Landing Page "${title}"?`)) return;
    await CMS.api(`/api/landing-pages/${id}`, { method: 'DELETE' });
    CMS.toast('Đã xóa Landing Page!');
    this.render();
  }
};
