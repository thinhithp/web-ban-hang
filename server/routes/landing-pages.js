const express = require('express');
const fs = require('node:fs');
const path = require('node:path');
const { slugify, safeParseJson } = require('../taxonomy');
const { hasPermission } = require('../auth');
const { EXPORTS_DIR } = require('../db');

const LANDING_TEMPLATES = [
  {
    id: 'spa-storytelling',
    name: 'Storytelling & Tư vấn Cao cấp (Chuẩn SpaAsia)',
    description: 'Bố cục kể chuyện sang trọng giống spaasia.giaodien.asia: Hero Banner, Video & 3 thẻ giá trị, Bảng gói dịch vụ theo Tab, Đội ngũ chuyên gia, Đánh giá thực tế, AI GEO Summary, FAQ & Form đặt lịch/tư vấn.',
    bestFor: 'Tour du lịch, Dịch vụ làm đẹp/Spa, Mỹ phẩm cao cấp, Tư vấn chuyên sâu',
    defaultTheme: { primary: '#8B4527', accent: '#C92127', bgCream: '#F7F0E4', dark: '#2C1B12' },
    defaultConversion: {
      showCart: false, showLeadForm: true, showZalo: true, showMessenger: true,
      showPhone: true, showEmail: true, showFloatingBar: true
    }
  },
  {
    id: 'ads-flashsale',
    name: 'Chạy Ads & Chốt Đơn Nhanh (E-commerce)',
    description: 'Tập trung chuyển đổi mạnh cho Facebook/TikTok/Google Ads: Hero ưu đãi nổi bật, Bảng thông số kỹ thuật, Combo tiết kiệm, Đánh giá ảnh thật, nút Thêm giỏ hàng + Form đặt nhanh.',
    bestFor: 'Quần áo thời trang, Mỹ phẩm bán lẻ, Đồ gia dụng, Chiến dịch Flash Sale',
    defaultTheme: { primary: '#C92127', accent: '#FE4500', bgCream: '#F7F0E4', dark: '#1A1A1A' },
    defaultConversion: {
      showCart: true, showLeadForm: true, showZalo: true, showMessenger: true,
      showPhone: true, showEmail: false, showFloatingBar: true
    }
  },
  {
    id: 'edu-travel-consult',
    name: 'Giáo Dục / Khóa Học / Tư Vấn 1-1',
    description: 'Tối ưu đăng ký tư vấn & học thử: Hero giá trị đầu ra, Lộ trình học/Lịch trình chi tiết, Bảng học phí & học bổng, Giảng viên/Chuyên gia, AI Quick Facts, FAQ & Đa kênh Zalo/Messenger/Hotline/Email.',
    bestFor: 'Khóa học, Trung tâm giáo dục, Tư vấn du học, Tư vấn Tour nhóm/doanh nghiệp',
    defaultTheme: { primary: '#1E3A5F', accent: '#C92127', bgCream: '#F4F7FB', dark: '#0F172A' },
    defaultConversion: {
      showCart: false, showLeadForm: true, showZalo: true, showMessenger: true,
      showPhone: true, showEmail: true, showFloatingBar: true
    }
  },
  {
    id: 'seo-geo-deep',
    name: 'Chuyên Sâu SEO / GEO & So Sánh Sản Phẩm',
    description: 'Thiết kế tối ưu thứ hạng Google SEO & AI Overviews (ChatGPT/Gemini): AI Quick Facts ngay đầu trang, Thông số kỹ thuật chi tiết, Bảng so sánh, Câu hỏi thường gặp JSON-LD & CTA linh hoạt.',
    bestFor: 'Sản phẩm giá trị cao, Bài đích SEO từ khóa dài, So sánh kỹ thuật',
    defaultTheme: { primary: '#166534', accent: '#C92127', bgCream: '#F6FBF7', dark: '#14261C' },
    defaultConversion: {
      showCart: true, showLeadForm: true, showZalo: true, showMessenger: false,
      showPhone: true, showEmail: true, showFloatingBar: true
    }
  }
];

function serializeLandingPage(row, product = null, tags = []) {
  return {
    ...row,
    theme: safeParseJson(row.theme_json, {}),
    sections: safeParseJson(row.sections_json, []),
    conversion: safeParseJson(row.conversion_json, {}),
    seo: safeParseJson(row.seo_json, {}),
    product,
    tags,
    tag_ids: tags.map(t => t.id)
  };
}

function buildDefaultBlueprint(templateId, product, settings = {}) {
  const tpl = LANDING_TEMPLATES.find(t => t.id === templateId) || LANDING_TEMPLATES[0];
  const pName = product ? product.name : 'Sản phẩm / Chương trình nổi bật Ulife';
  const pImg = (product && product.main_img) || 'assets/hero_ulife_1.jpg';
  const pPrice = product && product.sale_price ? `${Number(product.sale_price).toLocaleString('vi-VN')}đ` : 'Liên hệ báo giá';
  const pOld = product && product.compare_price ? `${Number(product.compare_price).toLocaleString('vi-VN')}đ` : '';
  const pSpecs = product && Array.isArray(product.specs) && product.specs.length
    ? product.specs
    : [
        { group: 'Thông tin chính', label: 'Thương hiệu', value: 'Ulife.vn Chính Hãng' },
        { group: 'Thông tin chính', label: 'Bảo hành / Cam kết', value: 'Đổi trả linh hoạt 15 ngày • Tư vấn 1-1' }
      ];

  const sections = [
    {
      id: 'hero', type: 'hero', enabled: true, title: 'Hero Banner',
      data: {
        badge: product && product.discount_pct ? `ƯU ĐÃI ĐỘC QUYỀN GIẢM ${product.discount_pct}%` : 'ƯU ĐÃI ĐẶC BIỆT THÁNG NÀY',
        heading: pName,
        subtitle: (product && (product.tagline || product.short_description)) || 'Thiết kế tinh tế, chất lượng kiểm định cùng chính sách tư vấn tận tâm từ Ulife.vn.',
        image: pImg,
        ctaPrimary: tpl.defaultConversion.showCart ? 'Đặt mua ngay' : 'Đăng ký tư vấn ngay',
        ctaSecondary: 'Xem chi tiết & bảng giá'
      }
    },
    {
      id: 'story_video', type: 'story_video', enabled: templateId === 'spa-storytelling' || templateId === 'edu-travel-consult', title: 'Giới thiệu & Video Trải nghiệm',
      data: {
        eyebrow: 'ULIFE SIGNATURE EXPERIENCE',
        heading: `Vì sao khách hàng chọn ${pName}?`,
        description: (product && product.short_description) || 'Trải nghiệm thực tế, chất lượng chuẩn mực và hỗ trợ đồng hành trọn vẹn trước – trong – sau khi sử dụng.',
        videoUrl: '',
        posterImg: pImg,
        highlights: [
          { title: 'Chất lượng kiểm định', desc: 'Minh bạch nguồn gốc, thông số rõ ràng và cam kết đúng mô tả.', img: pImg },
          { title: 'Tư vấn chuyên sâu 1-1', desc: 'Hỗ trợ nhanh qua Zalo, Messenger, Hotline và Email mọi ngày trong tuần.', img: 'assets/hero_ulife_1.jpg' },
          { title: 'Ưu đãi độc quyền Online', desc: 'Chính sách giá tốt nhất kèm quà tặng thiết thực cho khách đăng ký sớm.', img: 'assets/blog_kyoto.jpg' }
        ]
      }
    },
    {
      id: 'specs_table', type: 'specs_table', enabled: templateId !== 'spa-storytelling', title: 'Thông số kỹ thuật / Lộ trình chi tiết',
      data: {
        heading: templateId === 'edu-travel-consult' ? 'Lộ trình & Nội dung chi tiết' : 'Thông số kỹ thuật chi tiết',
        specs: pSpecs
      }
    },
    {
      id: 'pricing_tabs', type: 'pricing_tabs', enabled: true, title: 'Bảng giá / Gói dịch vụ & Combo',
      data: {
        heading: 'Lựa chọn Gói ưu đãi phù hợp nhu cầu',
        subtitle: 'Minh bạch chi phí — Không phát sinh ẩn — Hỗ trợ tư vấn chọn gói miễn phí',
        packages: [
          {
            tab: 'Gói Tiêu Chuẩn',
            name: pName,
            price: pPrice,
            oldPrice: pOld,
            duration: 'Ưu đãi Online',
            features: ['Đầy đủ quyền lợi chính hãng Ulife', 'Tư vấn 1-1 trước & sau mua', 'Hỗ trợ giao hàng / triển khai toàn quốc'],
            badge: 'Phổ biến'
          }
        ]
      }
    },
    {
      id: 'experts_team', type: 'experts_team', enabled: templateId === 'spa-storytelling' || templateId === 'edu-travel-consult', title: 'Đội ngũ Chuyên gia / Giảng viên',
      data: {
        eyebrow: 'ĐỘI NGŨ CHUYÊN NGHIỆP',
        heading: 'Đồng hành cùng chuyên gia giàu kinh nghiệm',
        members: [
          { name: 'Chuyên gia tư vấn Ulife', role: 'Cố vấn chuyên môn (8+ năm kinh nghiệm)', img: 'assets/fav_2.jpg', quote: 'Luôn lắng nghe và đề xuất đúng phương án tiết kiệm, hiệu quả nhất cho khách hàng.' }
        ]
      }
    },
    {
      id: 'reviews', type: 'reviews', enabled: true, title: 'Đánh giá & Cảm nhận khách hàng',
      data: {
        heading: 'Khách hàng nói gì sau khi trải nghiệm?',
        subtitle: 'Đánh giá 4.9/5 từ khách hàng đã tin chọn Ulife.vn',
        items: [
          { author: 'Khách hàng tại Hà Nội', rating: 5, text: 'Tư vấn cực kỳ rõ ràng, sản phẩm đúng như mô tả và giao rất nhanh!', img: pImg }
        ]
      }
    },
    {
      id: 'ai_geo_summary', type: 'ai_geo_summary', enabled: true, title: 'Tóm tắt nhanh chuẩn GEO & AI Overviews',
      data: {
        heading: `Tóm tắt nhanh về ${pName} (Quick Facts)`,
        summary: (product && product.ai_summary) || `${pName} được phân phối chính hãng bởi Ulife.vn với mức giá ưu đãi ${pPrice}. Hỗ trợ tư vấn qua Zalo, Messenger, Hotline và đặt hàng toàn quốc.`,
        facts: [
          { label: 'Mức giá tham khảo', value: pPrice },
          { label: 'Khu vực phục vụ (GEO)', value: (product && (product.geo_tags || []).join(', ')) || 'Hà Nội, TP.HCM & Toàn quốc' },
          { label: 'Kênh hỗ trợ nhanh', value: `Hotline ${settings.hotline || '024 7308 2882'} • Zalo • Messenger • Email` }
        ]
      }
    },
    {
      id: 'faq', type: 'faq', enabled: true, title: 'Câu hỏi thường gặp (FAQ Schema)',
      data: {
        heading: 'Câu hỏi thường gặp',
        items: (product && Array.isArray(product.faqs) && product.faqs.length)
          ? product.faqs
          : [
              { q: `${pName} có chính sách hỗ trợ và bảo hành như thế nào?`, a: 'Toàn bộ sản phẩm/dịch vụ tại Ulife đều có chính sách cam kết chất lượng minh bạch và hỗ trợ 1-1.' }
            ]
      }
    },
    {
      id: 'lead_form', type: 'lead_form', enabled: true, title: 'Form Đăng ký tư vấn / Đặt hàng',
      data: {
        heading: tpl.defaultConversion.showCart ? 'ĐẶT HÀNG NHANH HOẶC NHẬN TƯ VẤN' : 'ĐĂNG KÝ TƯ VẤN CHI TIẾT MIỄN PHÍ',
        subtitle: 'Để lại thông tin bên dưới, chuyên viên Ulife sẽ liên hệ hỗ trợ trong 15 phút.'
      }
    }
  ];

  const conversion = {
    ...tpl.defaultConversion,
    zaloUrl: settings.zaloUrl || 'https://zalo.me/02473082882',
    messengerUrl: settings.messengerUrl || 'https://m.me/ulife.vn',
    phoneNumber: (settings.hotline || '02473082882').replace(/\s+/g, ''),
    emailAddress: settings.email || 'cskh@ulife.vn',
    formConfig: {
      submitText: tpl.defaultConversion.showCart ? 'GỬI YÊU CẦU ĐẶT HÀNG' : 'ĐĂNG KÝ TƯ VẤN NGAY',
      showEmailField: tpl.defaultConversion.showEmail,
      showBranchField: templateId === 'spa-storytelling' || templateId === 'edu-travel-consult',
      showDateField: templateId === 'spa-storytelling' || templateId === 'edu-travel-consult',
      showPackageField: true,
      showNoteField: true,
      branches: ['Hà Nội (96 Thái Hà)', 'TP.HCM (312 Nguyễn Trãi)', 'Tư vấn Online toàn quốc'],
      packages: [pName]
    }
  };

  const seo = {
    metaTitle: (product && product.seo_title) || `${pName} | Ulife.vn`,
    metaDescription: (product && product.seo_description) || (product && product.short_description) || `Tìm hiểu chi tiết và đăng ký ưu đãi ${pName} tại Ulife.vn.`,
    keywords: (product && product.seo_keywords) || `${pName}, ulife`,
    ogImage: pImg,
    canonicalUrl: '',
    geoRegion: (product && (product.geo_tags || []).join(', ')) || 'Hà Nội, TP. Hồ Chí Minh, Toàn quốc',
    geoAddress: settings.address || 'Số 96 Thái Hà, Đống Đa, Hà Nội',
    aiSummary: (product && product.ai_summary) || `${pName} giá ${pPrice} tại Ulife.vn.`,
    fbPixelId: '',
    ga4Id: '',
    tiktokPixelId: ''
  };

  return {
    template_id: tpl.id,
    theme: tpl.defaultTheme,
    sections,
    conversion,
    seo
  };
}

function createLandingPagesRouter(db, auth, tax, renderLandingPageHtml, cache, drive) {
  const router = express.Router();

  router.get('/templates', auth.requireAuth, (req, res) => {
    res.json({ templates: LANDING_TEMPLATES });
  });

  router.post('/blueprint', auth.requireAuth, auth.requirePermission('landing:write'), (req, res) => {
    const { template_id, product_id } = req.body || {};
    let product = null;
    if (product_id) {
      const row = db.prepare('SELECT * FROM products WHERE id = ?').get(String(product_id));
      if (row) {
        product = {
          ...row,
          specs: safeParseJson(row.specs_json, []),
          geo_tags: safeParseJson(row.geo_tags_json, []),
          faqs: safeParseJson(row.faqs_json, [])
        };
      }
    }
    const settingsRow = db.prepare("SELECT value_json FROM site_settings WHERE key = 'general'").get();
    const settings = safeParseJson(settingsRow && settingsRow.value_json, {});
    const blueprint = buildDefaultBlueprint(template_id || 'spa-storytelling', product, settings);
    res.json({ blueprint, product });
  });

  router.get('/', auth.requireAuth, auth.requirePermission('landing:read'), (req, res) => {
    const { q, status, template_id } = req.query;
    const where = [];
    const params = [];
    if (q) {
      where.push('(lp.title LIKE ? OR lp.slug LIKE ?)');
      params.push(`%${q}%`, `%${q}%`);
    }
    if (status) {
      where.push('lp.status = ?');
      params.push(status);
    }
    if (template_id) {
      where.push('lp.template_id = ?');
      params.push(template_id);
    }
    const rows = db.prepare(`
      SELECT lp.*, p.name as product_name, p.sale_price as product_price, u.full_name as author_name
      FROM landing_pages lp
      LEFT JOIN products p ON p.id = lp.product_id
      LEFT JOIN users u ON u.id = lp.author_id
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY lp.updated_at DESC
    `).all(...params);
    const tagsMap = tax.getTagsMap('landing_page', rows.map(r => String(r.id)));
    res.json({
      items: rows.map(r => serializeLandingPage(r, r.product_id ? { id: r.product_id, name: r.product_name, sale_price: r.product_price } : null, tagsMap[String(r.id)] || []))
    });
  });

  router.get('/:id', auth.requireAuth, auth.requirePermission('landing:read'), (req, res) => {
    const row = db.prepare('SELECT * FROM landing_pages WHERE id = ? OR slug = ?').get(Number(req.params.id) || -1, req.params.id);
    if (!row) return res.status(404).json({ error: 'Không tìm thấy Landing Page.' });
    const product = row.product_id ? db.prepare('SELECT id, name, slug, sale_price, compare_price, main_img FROM products WHERE id = ?').get(row.product_id) : null;
    res.json({ item: serializeLandingPage(row, product, tax.getEntityTags('landing_page', String(row.id))) });
  });

  router.post('/', auth.requireAuth, auth.requirePermission('landing:write'), (req, res) => {
    const d = req.body || {};
    if (!d.title) return res.status(400).json({ error: 'Vui lòng nhập tiêu đề Landing Page.' });
    let slug = slugify(d.slug || d.title);
    if (db.prepare('SELECT id FROM landing_pages WHERE slug = ?').get(slug)) {
      slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
    }
    let status = d.status || 'draft';
    if (status === 'published' && !hasPermission(req.user.role, 'landing:publish')) {
      status = 'pending_review';
    }

    try {
      const info = db.prepare(`
        INSERT INTO landing_pages (
          title, slug, product_id, template_id, status, theme_json, sections_json, conversion_json, seo_json, author_id, published_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CASE WHEN ? = 'published' THEN CURRENT_TIMESTAMP ELSE NULL END)
      `).run(
        String(d.title).trim(), slug, d.product_id || null, d.template_id || 'spa-storytelling', status,
        JSON.stringify(d.theme || {}), JSON.stringify(d.sections || []),
        JSON.stringify(d.conversion || {}), JSON.stringify(d.seo || {}),
        req.user.id, status
      );
      const id = info.lastInsertRowid;
      if (Array.isArray(d.tag_ids)) tax.setEntityTags('landing_page', String(id), d.tag_ids);
      auth.logAudit(req, 'create', 'landing_page', id, `Tạo Landing Page /lp/${slug} (${status})`);
      if (cache) cache.invalidate();
      const created = db.prepare('SELECT * FROM landing_pages WHERE id = ?').get(id);
      res.status(201).json({ item: serializeLandingPage(created, null, tax.getEntityTags('landing_page', String(id))) });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.put('/:id', auth.requireAuth, auth.requirePermission('landing:write'), (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM landing_pages WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy Landing Page.' });
    if (req.user.role === 'author' && existing.author_id !== req.user.id) {
      return res.status(403).json({ error: 'Nhân viên đăng bài chỉ được sửa Landing Page do mình tạo.' });
    }

    const d = req.body || {};
    let status = d.status !== undefined ? d.status : existing.status;
    if (status === 'published' && !hasPermission(req.user.role, 'landing:publish')) {
      status = 'pending_review';
    }
    const nextSlug = d.slug !== undefined ? slugify(d.slug || d.title || existing.title) : existing.slug;

    try {
      db.prepare(`
        UPDATE landing_pages SET
          title = ?, slug = ?, product_id = ?, template_id = ?, status = ?,
          theme_json = ?, sections_json = ?, conversion_json = ?, seo_json = ?,
          published_at = COALESCE(published_at, CASE WHEN ? = 'published' THEN CURRENT_TIMESTAMP ELSE NULL END),
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(
        d.title !== undefined ? String(d.title).trim() : existing.title,
        nextSlug,
        d.product_id !== undefined ? (d.product_id || null) : existing.product_id,
        d.template_id || existing.template_id,
        status,
        d.theme !== undefined ? JSON.stringify(d.theme) : existing.theme_json,
        d.sections !== undefined ? JSON.stringify(d.sections) : existing.sections_json,
        d.conversion !== undefined ? JSON.stringify(d.conversion) : existing.conversion_json,
        d.seo !== undefined ? JSON.stringify(d.seo) : existing.seo_json,
        status,
        id
      );
      if (Array.isArray(d.tag_ids)) tax.setEntityTags('landing_page', String(id), d.tag_ids);
      auth.logAudit(req, 'update', 'landing_page', id, `Cập nhật Landing Page /lp/${nextSlug} (${status})`);
      if (cache) cache.invalidate();
      const updated = db.prepare('SELECT * FROM landing_pages WHERE id = ?').get(id);
      res.json({ item: serializeLandingPage(updated, null, tax.getEntityTags('landing_page', String(id))) });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.delete('/:id', auth.requireAuth, auth.requirePermission('landing:delete'), (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT id, slug FROM landing_pages WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy Landing Page.' });
    db.prepare("DELETE FROM entity_tags WHERE entity_type = 'landing_page' AND entity_id = ?").run(String(id));
    db.prepare('DELETE FROM landing_pages WHERE id = ?').run(id);
    auth.logAudit(req, 'delete', 'landing_page', id, `Xóa Landing Page /lp/${existing.slug}`);
    if (cache) cache.invalidate();
    res.json({ ok: true });
  });

  // Live SSR Preview (from unsaved builder draft!)
  router.post('/preview', auth.requireAuth, auth.requirePermission('landing:read'), (req, res) => {
    const draft = req.body || {};
    const product = draft.product_id
      ? db.prepare('SELECT * FROM products WHERE id = ?').get(String(draft.product_id))
      : null;
    const html = renderLandingPageHtml(db, draft, product, { isPreview: true });
    res.type('html').send(html);
  });

  // Export standalone Static HTML file (Google Drive offload when enabled, else local exports/)
  router.post('/:id/export', auth.requireAuth, auth.requirePermission('landing:read'), async (req, res) => {
    const id = Number(req.params.id);
    const row = db.prepare('SELECT * FROM landing_pages WHERE id = ?').get(id);
    if (!row) return res.status(404).json({ error: 'Không tìm thấy Landing Page.' });
    const lp = serializeLandingPage(row);
    const product = row.product_id ? db.prepare('SELECT * FROM products WHERE id = ?').get(row.product_id) : null;
    const html = renderLandingPageHtml(db, lp, product, { isStaticExport: true });
    const fileName = `${lp.slug}.html`;

    if (drive && drive.isEnabled()) {
      try {
        const uploaded = await drive.uploadBuffer({
          buffer: Buffer.from(html, 'utf8'),
          filename: fileName,
          mimeType: 'text/html; charset=utf-8',
          subfolder: 'exports'
        });
        auth.logAudit(req, 'export', 'landing_page', id, `Xuất HTML tĩnh lên Google Drive: exports/${fileName}`);
        return res.json({
          ok: true,
          storage: 'gdrive',
          file: `gdrive://exports/${fileName}`,
          downloadUrl: `/media/drive/${uploaded.id}`,
          driveFileId: uploaded.id,
          driveWebViewLink: uploaded.webViewLink || ''
        });
      } catch (err) {
        return res.status(500).json({ error: err.message });
      }
    }

    if (!fs.existsSync(EXPORTS_DIR)) fs.mkdirSync(EXPORTS_DIR, { recursive: true });
    const filePath = path.join(EXPORTS_DIR, fileName);
    fs.writeFileSync(filePath, html, 'utf8');
    auth.logAudit(req, 'export', 'landing_page', id, `Xuất HTML tĩnh exports/${fileName}`);
    res.json({ ok: true, storage: 'local', file: `exports/${fileName}`, downloadUrl: `/exports/${fileName}` });
  });

  return router;
}

module.exports = { createLandingPagesRouter, LANDING_TEMPLATES, serializeLandingPage };
