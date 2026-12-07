const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { safeParseJson } = require('../taxonomy');
const { escapeHtml, resolveImgUrl, getSiteSettings, buildSeoHead, buildBreadcrumbSchema, buildFaqSchema } = require('./seo');
const { sanitizeHtml } = require('../security');

const SSR_ASSET_VER = (() => {
  const h = crypto.createHash('md5');
  for (const rel of ['styles/tokens.css', 'styles/global.css']) {
    const p = path.resolve(__dirname, '..', '..', rel);
    if (fs.existsSync(p)) h.update(fs.readFileSync(p));
  }
  return h.digest('hex').slice(0, 8);
})();

function formatVnd(num) {
  return Number(num || 0).toLocaleString('vi-VN') + 'đ';
}

function renderShell({ db, headHtml, breadcrumbs = [], bodyHtml, activePath = '' }) {
  const settings = getSiteSettings(db);
  const bcHtml = breadcrumbs.length
    ? `<nav class="tl-breadcrumb" aria-label="Breadcrumb">${breadcrumbs.map((b, i) => i === breadcrumbs.length - 1 ? `<span class="current">${escapeHtml(b.name)}</span>` : `<a href="${escapeHtml(b.url)}">${escapeHtml(b.name)}</a>`).join('<span class="sep">|</span>')}</nav>`
    : '';

  const navItems = [
    { label: 'TRANG CHỦ', href: '/' },
    { label: 'TẤT CẢ SẢN PHẨM', href: '/san-pham' },
    { label: 'THỜI TRANG', href: '/san-pham/quan-ao' },
    { label: 'MỸ PHẨM', href: '/san-pham/my-pham' },
    { label: 'ĐỒ GIA DỤNG', href: '/san-pham/gia-dung' },
    { label: 'TOUR DU LỊCH', href: '/san-pham/tour-du-lich' },
    { label: 'GIÁO DỤC', href: '/san-pham/giao-duc' },
    { label: 'BLOG SEO/GEO', href: '/blog' },
    { label: 'LOOKBOOK', href: '/anh-dep' }
  ];

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  ${headHtml}
  <link rel="stylesheet" href="/styles/tokens.css?v=${SSR_ASSET_VER}" />
  <link rel="stylesheet" href="/styles/global.css?v=${SSR_ASSET_VER}" />
  <style>
    body { background: #fff; color: #1A1A1A; font-family: 'Be Vietnam Pro', sans-serif; }
    .ssr-main { max-width: 1205px; margin: 0 auto; padding: 18px 20px 60px; }
    .ssr-h1 { font-size: 26px; font-weight: 800; margin-bottom: 8px; }
    .ssr-sub { color: #545454; font-size: 14px; margin-bottom: 20px; }
    .ssr-subcats { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 24px; }
    .ssr-chip { display: inline-block; padding: 7px 14px; border-radius: 999px; border: 1px solid #E5E7EB; background: #F9FAFB; font-size: 13px; font-weight: 600; }
    .ssr-chip:hover { border-color: #C92127; color: #C92127; background: #FFF5F5; }
    .ssr-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 20px; }
    .ssr-card { border: 1px solid #ECECEC; border-radius: 10px; overflow: hidden; display: flex; flex-direction: column; background: #fff; transition: transform .15s, box-shadow .15s; }
    .ssr-card:hover { transform: translateY(-2px); box-shadow: 0 8px 22px rgba(0,0,0,0.06); }
    .ssr-card img { width: 100%; aspect-ratio: 4/3; object-fit: cover; background: #f5f5f5; }
    .ssr-card-body { padding: 14px; display: flex; flex-direction: column; gap: 6px; flex: 1; }
    .ssr-card-title { font-size: 14.5px; font-weight: 700; line-height: 1.4; color: #1A1A1A; }
    .ssr-card-price { font-size: 16px; font-weight: 800; color: #C92127; }
    .ssr-card-old { font-size: 12px; color: #8C8C8C; text-decoration: line-through; margin-left: 6px; }
    .ssr-lp-badge { display: inline-block; margin-top: auto; padding: 6px 10px; border-radius: 6px; background: #FEF2F2; color: #C92127; font-size: 12px; font-weight: 700; text-align: center; }
    .ssr-detail-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 36px; margin-bottom: 36px; }
    .ssr-detail-img { border-radius: 12px; overflow: hidden; border: 1px solid #eee; }
    .ssr-detail-img img { width: 100%; aspect-ratio: 4/3; object-fit: cover; }
    .ssr-specs { width: 100%; border-collapse: collapse; margin: 18px 0 28px; font-size: 14px; }
    .ssr-specs th, .ssr-specs td { padding: 11px 14px; border: 1px solid #E5E7EB; text-align: left; }
    .ssr-specs th { background: #F9FAFB; width: 34%; }
    .ssr-geo { background: #FFFBEB; border: 1px solid #FDE68A; border-left: 4px solid #C92127; padding: 18px 20px; border-radius: 10px; margin: 22px 0; }
    .ssr-article { max-width: 860px; }
    .ssr-article-body p { margin-bottom: 14px; line-height: 1.75; color: #374151; }
    .ssr-article-body h2, .ssr-article-body h3 { margin: 20px 0 10px; }
    .ssr-article-body img { max-width: 100%; height: auto; border-radius: 8px; }
    .ssr-btn { display: inline-flex; align-items: center; gap: 8px; padding: 11px 20px; border-radius: 8px; font-weight: 700; font-size: 14px; border: none; cursor: pointer; }
    .ssr-btn-red { background: #C92127; color: #fff; }
    .ssr-btn-dark { background: #1A1A1A; color: #fff; }
    @media (max-width: 768px) {
      .ssr-main { padding: 14px 14px 44px; }
      .ssr-h1 { font-size: 21px; }
      .ssr-detail-grid { grid-template-columns: 1fr; gap: 20px; }
      .ssr-specs th, .ssr-specs td { padding: 8px 10px; font-size: 13px; }
      .ssr-btn { width: 100%; justify-content: center; }
    }
    @media (max-width: 560px) {
      .ssr-grid { grid-template-columns: repeat(2, 1fr); gap: 12px; }
      .ssr-card-body { padding: 10px; }
      .ssr-card-title { font-size: 13px; }
      .ssr-card-price { font-size: 14px; }
    }
  </style>
</head>
<body>
  <div class="tl-announcement">
    <a href="/uu-dai-online">
      <span>${escapeHtml((settings.brandName || 'ULIFE.VN').toUpperCase())} — ${escapeHtml(settings.tagline || 'THỜI TRANG • MỸ PHẨM • ĐỒ GIA DỤNG • TOUR DU LỊCH & GIÁO DỤC')}</span>
      <span>&lt;&lt; KHÁM PHÁ NGAY &gt;&gt;</span>
    </a>
  </div>
  <header class="tl-sticky-header">
    <div class="tl-header-top">
      <div class="tl-container tl-header-top-inner">
        <a class="tl-logo" href="/" title="${escapeHtml(settings.brandName || 'Ulife.vn')}">
          <img src="/assets/ulife-logo.svg" alt="${escapeHtml(settings.brandName || 'Ulife.vn')}" />
        </a>
        <form class="tl-search-form" id="ssr-search-form" action="/tim-kiem" method="GET">
          <input type="text" name="q" placeholder="Tìm thời trang, mỹ phẩm, đồ gia dụng, tour du lịch..." autocomplete="off" />
          <button class="tl-search-btn" type="submit" aria-label="Tìm kiếm">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <circle cx="7.2" cy="7.2" r="5.6" stroke="white" stroke-width="1.6"/>
              <path d="M11.5 11.5L14.8 14.8" stroke="white" stroke-width="1.6" stroke-linecap="round"/>
            </svg>
          </button>
        </form>
        <div class="tl-header-actions">
          <a class="tl-action-link" href="/gio-hang" title="Giỏ hàng Ulife">
            <svg width="23" height="22" viewBox="0 0 24 24" fill="none">
              <path d="M3 9H21L19.2 20H4.8L3 9Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
              <path d="M8 9L10.5 3.5M16 9L13.5 3.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
            </svg>
            <span class="tl-cart-badge" id="tl-cart-count">0</span>
          </a>
          <a class="tl-action-link" href="/blog" title="Blog Du lịch & Cẩm nang">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
              <circle cx="12" cy="12" r="9.5" stroke="currentColor" stroke-width="1.6"/>
              <path d="M2.5 12H21.5M12 2.5C14.8 5.2 16 8.5 16 12C16 15.5 14.8 18.8 12 21.5C9.2 18.8 8 15.5 8 12C8 8.5 9.2 5.2 12 2.5Z" stroke="currentColor" stroke-width="1.4"/>
            </svg>
          </a>
        </div>
      </div>
    </div>
    <nav class="tl-nav-bar" aria-label="Danh mục chính Ulife">
      <div class="tl-container">
        <ul class="tl-nav-list">
          ${navItems.map(item => {
            const isActive = activePath && (activePath === item.href || (item.href !== '/' && activePath.startsWith(item.href + '/')));
            return `<li class="tl-nav-item"><a class="tl-nav-link ${isActive ? 'active' : ''}" href="${item.href}">${escapeHtml(item.label)}</a></li>`;
          }).join('')}
        </ul>
      </div>
    </nav>
  </header>
  <main class="ssr-main">
    ${bcHtml}
    ${bodyHtml}
  </main>
  <footer class="tl-footer">
    <div class="tl-container tl-footer-main">
      <div class="tl-footer-grid">
        <div class="tl-footer-col">
          <h3>U LIFE</h3>
          <ul>
            <li><a href="/san-pham/tour-du-lich">Tour du lịch trọn gói Ulife</a></li>
            <li><a href="/san-pham/giao-duc">Khóa học &amp; Tư vấn Giáo dục</a></li>
            <li><a href="/blog">Blog Cẩm nang SEO/GEO</a></li>
            <li><a href="/anh-dep">Bộ sưu tập Lookbook</a></li>
          </ul>
        </div>
        <div class="tl-footer-col">
          <h3>SẢN PHẨM</h3>
          <ul>
            <li><a href="/san-pham/quan-ao">Thời trang &amp; Quần áo</a></li>
            <li><a href="/san-pham/quan-ao/ao/ao-dai-tay/ao-dai-tay-nam">Áo dài tay nam</a></li>
            <li><a href="/san-pham/my-pham">Mỹ phẩm &amp; Chăm sóc da</a></li>
            <li><a href="/san-pham/gia-dung">Đồ gia dụng thông minh</a></li>
          </ul>
        </div>
        <div class="tl-footer-col">
          <h3>LIÊN HỆ ULIFE</h3>
          <ul>
            <li>Hotline: <strong>${escapeHtml(settings.hotline || '024 7308 2882')}</strong></li>
            <li>Email: ${escapeHtml(settings.email || 'cskh@ulife.vn')}</li>
            <li><a href="/cua-hang">Hệ thống cửa hàng</a></li>
          </ul>
        </div>
        <div class="tl-footer-col">
          <h3>SEO &amp; HỆ THỐNG</h3>
          <ul>
            <li><a href="/gio-hang">Giỏ hàng &amp; Thanh toán</a></li>
            <li><a href="/tra-cuu-don-hang">Tra cứu đơn hàng</a></li>
            <li><a href="/sitemap.xml">XML Sitemap</a></li>
            <li><a href="/llms.txt">LLMs.txt (GEO)</a></li>
            <li><a href="/admin">Cổng quản trị CMS</a></li>
          </ul>
        </div>
      </div>
    </div>
    <div class="tl-footer-bottom">
      <div class="tl-container tl-footer-bottom-inner">
        <img src="/assets/ulife-logo-white.svg" alt="${escapeHtml(settings.brandName || 'Ulife.vn')}" />
        <span>© ${new Date().getFullYear()} ${escapeHtml(settings.brandName || 'Ulife.vn')} All Rights Reserved. &nbsp;|&nbsp; <a href="/sitemap.xml" style="color:#fff">Sitemap</a> &nbsp;|&nbsp; <a href="/llms.txt" style="color:#fff">LLMs.txt</a> &nbsp;|&nbsp; <a href="/admin" style="color:#FDE68A;font-weight:600">Quản trị CMS</a></span>
      </div>
    </div>
  </footer>
  <script>
    (function(){
      try {
        var cart = JSON.parse(localStorage.getItem('ulife_cart') || localStorage.getItem('tl_cart') || '[]');
        var total = Array.isArray(cart) ? cart.reduce(function(s, x){ return s + (Number(x.qty) || 1); }, 0) : 0;
        var el = document.getElementById('tl-cart-count');
        if (el) el.textContent = String(total);
      } catch (e) {}
    })();
  </script>
</body>
</html>`;
}

function renderProductCategoryPage(db, tax, rawSubPath) {
  const settings = getSiteSettings(db);
  const siteUrl = settings.siteUrl || 'http://localhost:3080';
  const clean = String(rawSubPath || '').replace(/^\/+|\/+$/g, '');
  const fullPath = clean ? (clean.startsWith('san-pham') ? `/${clean}` : `/san-pham/${clean}`) : '/san-pham';

  const node = tax.getByPath('product', fullPath) || tax.getByPath('product', '/san-pham');
  const ancestors = node ? tax.getAncestors(node.id) : [];
  const childNodes = node
    ? db.prepare('SELECT * FROM taxonomies WHERE parent_id = ? AND is_active = 1 ORDER BY sort_order ASC, name ASC').all(node.id)
    : [];

  let products = [];
  if (node) {
    const descIds = tax.getDescendantIds(node.id);
    if (descIds.length) {
      const ph = descIds.map(() => '?').join(',');
      products = db.prepare(`
        SELECT DISTINCT p.*
        FROM products p
        JOIN entity_tags et ON et.entity_type = 'product' AND et.entity_id = p.id
        WHERE p.status = 'published' AND et.taxonomy_id IN (${ph})
        ORDER BY p.updated_at DESC
      `).all(...descIds);
    }
  } else {
    products = db.prepare("SELECT * FROM products WHERE status = 'published' ORDER BY updated_at DESC").all();
  }

  const lpRows = db.prepare("SELECT product_id, slug FROM landing_pages WHERE status = 'published' AND product_id IS NOT NULL").all();
  const lpMap = {};
  for (const r of lpRows) lpMap[r.product_id] = r.slug;

  const breadcrumbs = [
    { name: 'Trang chủ', url: '/' },
    ...ancestors.map(a => ({ name: a.name, url: a.path }))
  ];

  const pageTitle = (node && node.seo_title) || `${node ? node.name : 'Sản phẩm'} | ${settings.brandName || 'Ulife.vn'}`;
  const pageDesc = (node && (node.seo_description || node.description)) || `Danh sách ${node ? node.name : 'sản phẩm'} chính hãng tại Ulife.vn.`;

  const headHtml = buildSeoHead({
    title: pageTitle,
    description: pageDesc,
    canonicalUrl: `${siteUrl.replace(/\/+$/, '')}${node ? node.path : '/san-pham'}`,
    jsonLdList: [buildBreadcrumbSchema(breadcrumbs, siteUrl)]
  });

  const bodyHtml = `
    <h1 class="ssr-h1">${escapeHtml(node ? node.name : 'Tất cả Sản phẩm')}</h1>
    <p class="ssr-sub">${escapeHtml(pageDesc)} (${products.length} mục)</p>
    ${childNodes.length ? `
      <div class="ssr-subcats">
        ${childNodes.map(c => `<a class="ssr-chip" href="${escapeHtml(c.path)}">${escapeHtml(c.name)}</a>`).join('')}
      </div>
    ` : ''}
    ${products.length ? `
      <div class="ssr-grid">
        ${products.map(p => `
          <article class="ssr-card">
            <a href="/san-pham/chi-tiet/${escapeHtml(p.slug)}">
              <img src="${escapeHtml(resolveImgUrl(p.main_img))}" alt="${escapeHtml(p.name)}" loading="lazy" />
            </a>
            <div class="ssr-card-body">
              <a class="ssr-card-title" href="/san-pham/chi-tiet/${escapeHtml(p.slug)}">${escapeHtml(p.name)}</a>
              <div>
                <span class="ssr-card-price">${formatVnd(p.sale_price)}</span>
                ${p.compare_price > p.sale_price ? `<span class="ssr-card-old">${formatVnd(p.compare_price)}</span>` : ''}
              </div>
              ${lpMap[p.id] ? `<a class="ssr-lp-badge" href="/lp/${escapeHtml(lpMap[p.id])}">✦ Xem Landing Page chi tiết</a>` : ''}
            </div>
          </article>
        `).join('')}
      </div>
    ` : `<p>Chưa có sản phẩm nào trong mục <strong>${escapeHtml(node ? node.name : '')}</strong>.</p>`}
  `;

  return renderShell({ db, headHtml, breadcrumbs, bodyHtml, activePath: node ? node.path : '/san-pham' });
}

function renderProductDetailPage(db, tax, slug) {
  const settings = getSiteSettings(db);
  const siteUrl = settings.siteUrl || 'http://localhost:3080';
  const product = db.prepare("SELECT * FROM products WHERE (slug = ? OR id = ?) AND status = 'published'").get(slug, slug);
  if (!product) return null;

  const tags = tax.getEntityTags('product', product.id);
  const primaryTag = tags.find(t => t.scope === 'product') || tags[0];
  const ancestors = primaryTag ? primaryTag.ancestors : [];
  const specs = safeParseJson(product.specs_json, []);
  const faqs = safeParseJson(product.faqs_json, []);
  const lp = db.prepare("SELECT slug, title FROM landing_pages WHERE product_id = ? AND status = 'published' LIMIT 1").get(product.id);

  const breadcrumbs = [
    { name: 'Trang chủ', url: '/' },
    ...ancestors.map(a => ({ name: a.name, url: a.path })),
    { name: product.name, url: `/san-pham/chi-tiet/${product.slug}` }
  ];

  const headHtml = buildSeoHead({
    title: product.seo_title || `${product.name} | Ulife.vn`,
    description: product.seo_description || product.short_description,
    keywords: product.seo_keywords,
    canonicalUrl: `${siteUrl.replace(/\/+$/, '')}/san-pham/chi-tiet/${product.slug}`,
    ogImage: resolveImgUrl(product.main_img, siteUrl),
    ogType: 'product',
    jsonLdList: [
      buildBreadcrumbSchema(breadcrumbs, siteUrl),
      {
        '@context': 'https://schema.org',
        '@type': product.product_type === 'course' ? 'Course' : 'Product',
        name: product.name,
        sku: product.sku || product.id,
        description: product.short_description,
        image: resolveImgUrl(product.main_img, siteUrl),
        offers: {
          '@type': 'Offer',
          priceCurrency: 'VND',
          price: Number(product.sale_price || 0),
          availability: 'https://schema.org/InStock'
        }
      },
      buildFaqSchema(faqs)
    ]
  });

  const bodyHtml = `
    <div class="ssr-detail-grid">
      <div class="ssr-detail-img">
        <img src="${escapeHtml(resolveImgUrl(product.main_img))}" alt="${escapeHtml(product.name)}" />
      </div>
      <div>
        <h1 class="ssr-h1">${escapeHtml(product.name)}</h1>
        <p style="font-size:13px;color:#6B7280;margin-bottom:8px">SKU: ${escapeHtml(product.sku || product.id)}</p>
        ${product.tagline ? `<p style="color:#C92127;font-style:italic;margin-bottom:12px">${escapeHtml(product.tagline)}</p>` : ''}
        <div style="margin-bottom:16px">
          <span style="font-size:28px;font-weight:800;color:#C92127">${formatVnd(product.sale_price)}</span>
          ${product.compare_price > product.sale_price ? `<span style="margin-left:10px;text-decoration:line-through;color:#8C8C8C">${formatVnd(product.compare_price)}</span>` : ''}
        </div>
        <p style="margin-bottom:18px;color:#374151">${escapeHtml(product.short_description || '')}</p>
        ${(() => {
          const swatches = safeParseJson(product.swatches_json, []);
          const sizes = safeParseJson(product.sizes_json, []);
          const defaultColor = (swatches[0] && swatches[0].name) || 'Tiêu chuẩn';
          const defaultSize = sizes[0] || 'Mặc định';
          return `
            ${swatches.length ? `
              <div style="margin-bottom:12px">
                <div style="font-size:12.5px;font-weight:700;margin-bottom:6px">Phiên bản / Màu sắc:</div>
                <div style="display:flex;flex-wrap:wrap;gap:8px" id="ssr-swatches">
                  ${swatches.map((sw, idx) => `<button type="button" class="ssr-chip ssr-opt-color" data-val="${escapeHtml(sw.name || 'Mặc định')}" data-img="${escapeHtml(resolveImgUrl(sw.img || product.main_img))}" style="${idx === 0 ? 'border-color:#C92127;color:#C92127;background:#FFF5F5' : ''}">${escapeHtml(sw.name || `Màu ${idx + 1}`)}</button>`).join('')}
                </div>
              </div>
            ` : ''}
            ${sizes.length ? `
              <div style="margin-bottom:16px">
                <div style="font-size:12.5px;font-weight:700;margin-bottom:6px">Kích cỡ / Gói chọn:</div>
                <div style="display:flex;flex-wrap:wrap;gap:8px" id="ssr-sizes">
                  ${sizes.map((sz, idx) => `<button type="button" class="ssr-chip ssr-opt-size" data-val="${escapeHtml(sz)}" style="${idx === 0 ? 'border-color:#C92127;color:#C92127;background:#FFF5F5' : ''}">${escapeHtml(sz)}</button>`).join('')}
                </div>
              </div>
            ` : ''}
            <div style="display:flex;flex-wrap:wrap;gap:10px;margin-bottom:18px">
              <button type="button" class="ssr-btn ssr-btn-red" id="ssr-buy-now-btn">⚡ Mua ngay</button>
              <button type="button" class="ssr-btn ssr-btn-dark" id="ssr-add-cart-btn">🛒 Thêm vào giỏ hàng</button>
              ${lp ? `<a class="ssr-btn" style="background:#FFF5F5;color:#C92127;border:1px solid #FECACA" href="/lp/${escapeHtml(lp.slug)}">✦ Xem Landing Page</a>` : ''}
            </div>
            <div id="ssr-cart-msg" style="display:none;margin-bottom:14px;padding:10px 12px;border-radius:8px;background:#ECFDF5;border:1px solid #A7F3D0;color:#065F46;font-size:13px;font-weight:600"></div>
            <script>
              (function(){
                var selectedColor = ${JSON.stringify(defaultColor)};
                var selectedSize = ${JSON.stringify(defaultSize)};
                var selectedImg = ${JSON.stringify(resolveImgUrl(product.main_img))};
                document.querySelectorAll('.ssr-opt-color').forEach(function(btn){
                  btn.addEventListener('click', function(){
                    selectedColor = btn.dataset.val || selectedColor;
                    if (btn.dataset.img) {
                      selectedImg = btn.dataset.img;
                      var mainImg = document.querySelector('.ssr-detail-img img');
                      if (mainImg) mainImg.src = selectedImg;
                    }
                    document.querySelectorAll('.ssr-opt-color').forEach(function(b){ b.style.borderColor=''; b.style.color=''; b.style.background=''; });
                    btn.style.borderColor='#C92127'; btn.style.color='#C92127'; btn.style.background='#FFF5F5';
                  });
                });
                document.querySelectorAll('.ssr-opt-size').forEach(function(btn){
                  btn.addEventListener('click', function(){
                    selectedSize = btn.dataset.val || selectedSize;
                    document.querySelectorAll('.ssr-opt-size').forEach(function(b){ b.style.borderColor=''; b.style.color=''; b.style.background=''; });
                    btn.style.borderColor='#C92127'; btn.style.color='#C92127'; btn.style.background='#FFF5F5';
                  });
                });
                function pushToCart(goCheckout) {
                  var cart = [];
                  try { cart = JSON.parse(localStorage.getItem('ulife_cart') || localStorage.getItem('tl_cart') || '[]'); } catch(e) {}
                  if (!Array.isArray(cart)) cart = [];
                  var item = {
                    id: ${JSON.stringify(product.id)},
                    slug: ${JSON.stringify(product.slug)},
                    name: ${JSON.stringify(product.name)},
                    price: ${Number(product.sale_price || 0)},
                    comparePrice: ${Number(product.compare_price || 0)},
                    img: selectedImg,
                    color: selectedColor,
                    size: selectedSize,
                    qty: 1
                  };
                  var existing = cart.find(function(x){ return x.id === item.id && x.color === item.color && x.size === item.size; });
                  if (existing) existing.qty = (Number(existing.qty) || 1) + 1;
                  else cart.push(item);
                  localStorage.setItem('ulife_cart', JSON.stringify(cart));
                  var badge = document.getElementById('tl-cart-count');
                  if (badge) badge.textContent = String(cart.reduce(function(s, x){ return s + (Number(x.qty) || 1); }, 0));
                  if (goCheckout) { window.location.href = '/gio-hang'; return; }
                  var box = document.getElementById('ssr-cart-msg');
                  if (box) { box.style.display = 'block'; box.innerHTML = '✓ Đã thêm vào giỏ hàng! <a href="/gio-hang" style="text-decoration:underline;margin-left:6px;color:#065F46">Xem giỏ hàng &amp; Thanh toán →</a>'; }
                }
                var buyBtn = document.getElementById('ssr-buy-now-btn');
                var addBtn = document.getElementById('ssr-add-cart-btn');
                if (buyBtn) buyBtn.addEventListener('click', function(){ pushToCart(true); });
                if (addBtn) addBtn.addEventListener('click', function(){ pushToCart(false); });
              })();
            </script>
          `;
        })()}
        <div class="ssr-subcats">
          ${tags.map(t => `<a class="ssr-chip" href="${t.scope === 'product' ? escapeHtml(t.path) : '#'}">#${escapeHtml(t.name)}</a>`).join('')}
        </div>
      </div>
    </div>

    ${product.ai_summary ? `
      <aside class="ssr-geo">
        <strong>✦ Tóm tắt nhanh (GEO &amp; AI Overviews):</strong>
        <p style="margin-top:6px">${escapeHtml(product.ai_summary)}</p>
      </aside>
    ` : ''}

    ${specs.length ? `
      <h2 style="font-size:20px;margin-bottom:10px">Thông số kỹ thuật</h2>
      <table class="ssr-specs">
        <tbody>
          ${specs.map(s => `<tr><th>${escapeHtml(s.group ? `${s.group} — ${s.label}` : s.label)}</th><td>${escapeHtml(s.value)}</td></tr>`).join('')}
        </tbody>
      </table>
    ` : ''}

    ${product.detail_html ? `
      <h2 style="font-size:20px;margin-bottom:10px">Mô tả chi tiết</h2>
      <div class="ssr-article-body">${sanitizeHtml(product.detail_html)}</div>
    ` : ''}

    ${faqs.length ? `
      <h2 style="font-size:20px;margin:28px 0 12px">Câu hỏi thường gặp</h2>
      ${faqs.map(f => `<details style="border:1px solid #e5e7eb;border-radius:8px;padding:12px 16px;margin-bottom:10px"><summary style="font-weight:700;cursor:pointer">${escapeHtml(f.q)}</summary><p style="margin-top:8px;color:#4B5563">${escapeHtml(f.a)}</p></details>`).join('')}
    ` : ''}
  `;

  return renderShell({ db, headHtml, breadcrumbs, bodyHtml, activePath: primaryTag ? primaryTag.path : '/san-pham' });
}

function renderBlogCategoryPage(db, tax, rawSubPath) {
  const settings = getSiteSettings(db);
  const siteUrl = settings.siteUrl || 'http://localhost:3080';
  const clean = String(rawSubPath || '').replace(/^\/+|\/+$/g, '');
  const fullPath = clean ? (clean.startsWith('blog') ? `/${clean}` : `/blog/${clean}`) : '/blog';

  const node = tax.getByPath('blog', fullPath) || tax.getByPath('blog', '/blog');
  const ancestors = node ? tax.getAncestors(node.id) : [];
  const childNodes = node
    ? db.prepare('SELECT * FROM taxonomies WHERE parent_id = ? AND is_active = 1 ORDER BY sort_order ASC, name ASC').all(node.id)
    : [];

  let posts = [];
  if (node) {
    const descIds = tax.getDescendantIds(node.id);
    if (descIds.length) {
      const ph = descIds.map(() => '?').join(',');
      posts = db.prepare(`
        SELECT DISTINCT p.*
        FROM posts p
        JOIN entity_tags et ON et.entity_type = 'post' AND et.entity_id = p.id
        WHERE p.status = 'published' AND et.taxonomy_id IN (${ph})
        ORDER BY p.published_at DESC, p.updated_at DESC
      `).all(...descIds);
    }
  } else {
    posts = db.prepare("SELECT * FROM posts WHERE status = 'published' ORDER BY published_at DESC").all();
  }

  const breadcrumbs = [
    { name: 'Trang chủ', url: '/' },
    ...ancestors.map(a => ({ name: a.name, url: a.path }))
  ];

  const headHtml = buildSeoHead({
    title: `${node ? node.name : 'Blog'} | ${settings.brandName || 'Ulife.vn'}`,
    description: `Bài viết cẩm nang, phối đồ và tư vấn chuẩn SEO/GEO trong chuyên mục ${node ? node.name : 'Blog Ulife'}.`,
    canonicalUrl: `${siteUrl.replace(/\/+$/, '')}${node ? node.path : '/blog'}`,
    jsonLdList: [buildBreadcrumbSchema(breadcrumbs, siteUrl)]
  });

  const bodyHtml = `
    <h1 class="ssr-h1">${escapeHtml(node ? node.name : 'Blog & Cẩm nang Ulife')}</h1>
    <p class="ssr-sub">${posts.length} bài viết chuẩn SEO &amp; GEO</p>
    ${childNodes.length ? `
      <div class="ssr-subcats">
        ${childNodes.map(c => `<a class="ssr-chip" href="${escapeHtml(c.path)}">${escapeHtml(c.name)}</a>`).join('')}
      </div>
    ` : ''}
    <div class="ssr-grid">
      ${posts.map(p => `
        <article class="ssr-card">
          <a href="/blog/bai-viet/${escapeHtml(p.slug)}">
            <img src="${escapeHtml(resolveImgUrl(p.cover_img))}" alt="${escapeHtml(p.title)}" loading="lazy" />
          </a>
          <div class="ssr-card-body">
            <div style="font-size:11.5px;color:#C92127;font-weight:700">${escapeHtml(p.geo_region || 'Ulife')} • ${escapeHtml(p.read_time || '5 phút đọc')}</div>
            <a class="ssr-card-title" href="/blog/bai-viet/${escapeHtml(p.slug)}">${escapeHtml(p.title)}</a>
            <p style="font-size:13px;color:#545454">${escapeHtml(p.excerpt || '')}</p>
          </div>
        </article>
      `).join('')}
    </div>
  `;

  return renderShell({ db, headHtml, breadcrumbs, bodyHtml, activePath: node ? node.path : '/blog' });
}

function renderBlogArticlePage(db, tax, slug) {
  const settings = getSiteSettings(db);
  const siteUrl = settings.siteUrl || 'http://localhost:3080';
  const post = db.prepare("SELECT * FROM posts WHERE (slug = ? OR id = ?) AND status = 'published'").get(slug, slug);
  if (!post) return null;

  const tags = tax.getEntityTags('post', post.id);
  const primary = tags.find(t => t.scope === 'blog') || tags[0];
  const ancestors = primary ? primary.ancestors : [];
  const faqs = safeParseJson(post.faqs_json, []);
  const relatedIds = safeParseJson(post.related_product_ids_json, []);

  let relatedProducts = [];
  if (relatedIds.length) {
    const ph = relatedIds.map(() => '?').join(',');
    relatedProducts = db.prepare(`SELECT * FROM products WHERE id IN (${ph}) AND status = 'published'`).all(...relatedIds);
  }

  const breadcrumbs = [
    { name: 'Trang chủ', url: '/' },
    ...ancestors.map(a => ({ name: a.name, url: a.path })),
    { name: post.title, url: `/blog/bai-viet/${post.slug}` }
  ];

  const headHtml = buildSeoHead({
    title: post.seo_title || `${post.title} | Ulife.vn`,
    description: post.seo_description || post.excerpt,
    keywords: post.seo_keywords,
    canonicalUrl: `${siteUrl.replace(/\/+$/, '')}/blog/bai-viet/${post.slug}`,
    ogImage: resolveImgUrl(post.cover_img, siteUrl),
    ogType: 'article',
    geoRegion: post.geo_region,
    jsonLdList: [
      buildBreadcrumbSchema(breadcrumbs, siteUrl),
      {
        '@context': 'https://schema.org',
        '@type': 'Article',
        headline: post.title,
        description: post.excerpt,
        image: resolveImgUrl(post.cover_img, siteUrl),
        datePublished: post.published_at || post.created_at,
        dateModified: post.updated_at,
        author: { '@type': 'Organization', name: settings.brandName || 'Ulife.vn' }
      },
      buildFaqSchema(faqs)
    ]
  });

  const bodyHtml = `
    <article class="ssr-article">
      <div style="font-size:13px;color:#C92127;font-weight:700;margin-bottom:8px">📍 ${escapeHtml(post.geo_region || 'Ulife.vn')} • ${escapeHtml(post.read_time || '5 phút đọc')}</div>
      <h1 class="ssr-h1">${escapeHtml(post.title)}</h1>
      <div class="ssr-subcats" style="margin-top:10px">
        ${tags.map(t => `<a class="ssr-chip" href="${t.scope === 'blog' ? escapeHtml(t.path) : '#'}">${escapeHtml(t.path)}</a>`).join('')}
      </div>
      ${post.cover_img ? `<img src="${escapeHtml(resolveImgUrl(post.cover_img))}" alt="${escapeHtml(post.title)}" style="width:100%;max-height:460px;object-fit:cover;border-radius:12px;margin-bottom:20px" />` : ''}
      ${post.ai_summary ? `
        <aside class="ssr-geo">
          <strong>✦ Tóm tắt chuẩn GEO &amp; AI Overviews:</strong>
          <p style="margin-top:6px">${escapeHtml(post.ai_summary)}</p>
        </aside>
      ` : ''}
      <div class="ssr-article-body">${post.content_html ? sanitizeHtml(post.content_html) : `<p>${escapeHtml(post.excerpt || '')}</p>`}</div>
      ${faqs.length ? `
        <h2 style="font-size:20px;margin:28px 0 12px">Câu hỏi thường gặp</h2>
        ${faqs.map(f => `<details style="border:1px solid #e5e7eb;border-radius:8px;padding:12px 16px;margin-bottom:10px"><summary style="font-weight:700;cursor:pointer">${escapeHtml(f.q)}</summary><p style="margin-top:8px;color:#4B5563">${escapeHtml(f.a)}</p></details>`).join('')}
      ` : ''}
    </article>

    ${relatedProducts.length ? `
      <section style="margin-top:40px">
        <h2 style="font-size:20px;margin-bottom:16px">Sản phẩm &amp; Tour liên quan trong bài viết</h2>
        <div class="ssr-grid">
          ${relatedProducts.map(p => `
            <article class="ssr-card">
              <a href="/san-pham/chi-tiet/${escapeHtml(p.slug)}">
                <img src="${escapeHtml(resolveImgUrl(p.main_img))}" alt="${escapeHtml(p.name)}" />
              </a>
              <div class="ssr-card-body">
                <a class="ssr-card-title" href="/san-pham/chi-tiet/${escapeHtml(p.slug)}">${escapeHtml(p.name)}</a>
                <div class="ssr-card-price">${formatVnd(p.sale_price)}</div>
              </div>
            </article>
          `).join('')}
        </div>
      </section>
    ` : ''}
  `;

  return renderShell({ db, headHtml, breadcrumbs, bodyHtml, activePath: primary ? primary.path : '/blog' });
}

module.exports = {
  renderProductCategoryPage,
  renderProductDetailPage,
  renderBlogCategoryPage,
  renderBlogArticlePage
};
