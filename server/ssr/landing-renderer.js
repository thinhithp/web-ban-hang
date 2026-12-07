const { safeParseJson } = require('../taxonomy');
const { escapeHtml, resolveImgUrl, getSiteSettings, buildSeoHead, buildBreadcrumbSchema, buildFaqSchema } = require('./seo');

function formatVnd(num) {
  return Number(num || 0).toLocaleString('vi-VN') + 'đ';
}

function renderLandingPageHtml(db, lpInput, product = null, opts = {}) {
  const settings = getSiteSettings(db);
  const siteUrl = settings.siteUrl || process.env.SITE_URL || 'http://localhost:3080';
  const imgPrefix = opts.isStaticExport ? siteUrl.replace(/\/+$/, '') : '';

  const theme = {
    primary: '#8B4527',
    accent: '#C92127',
    bgCream: '#F7F0E4',
    dark: '#2C1B12',
    ...(lpInput.theme || safeParseJson(lpInput.theme_json, {}))
  };
  const sections = Array.isArray(lpInput.sections) ? lpInput.sections : safeParseJson(lpInput.sections_json, []);
  const conv = {
    showCart: false,
    showLeadForm: true,
    showZalo: true,
    zaloUrl: settings.zaloUrl || 'https://zalo.me/02473082882',
    showMessenger: true,
    messengerUrl: settings.messengerUrl || 'https://m.me/ulife.vn',
    showPhone: true,
    phoneNumber: (settings.hotline || '02473082882').replace(/\s+/g, ''),
    showEmail: true,
    emailAddress: settings.email || 'cskh@ulife.vn',
    showFloatingBar: true,
    formConfig: {
      submitText: 'ĐĂNG KÝ TƯ VẤN NGAY',
      showEmailField: true,
      showBranchField: true,
      showDateField: true,
      showPackageField: true,
      showNoteField: true,
      branches: ['Hà Nội (96 Thái Hà)', 'TP.HCM (312 Nguyễn Trãi)', 'Tư vấn Online'],
      packages: []
    },
    ...(lpInput.conversion || safeParseJson(lpInput.conversion_json, {}))
  };
  const seo = {
    metaTitle: lpInput.title || 'Ulife.vn Landing Page',
    metaDescription: '',
    keywords: '',
    ogImage: (product && product.main_img) || 'assets/hero_ulife_1.jpg',
    canonicalUrl: lpInput.slug ? `${siteUrl.replace(/\/+$/, '')}/lp/${lpInput.slug}` : '',
    geoRegion: 'Việt Nam',
    geoAddress: settings.address || 'Hà Nội',
    aiSummary: '',
    ...(lpInput.seo || safeParseJson(lpInput.seo_json, {}))
  };

  const faqSec = sections.find(s => s.type === 'faq' && s.enabled);
  const faqItems = (faqSec && faqSec.data && faqSec.data.items) || [];

  const schemas = [
    buildBreadcrumbSchema([
      { name: 'Trang chủ Ulife', url: '/' },
      { name: lpInput.title || 'Landing Page', url: `/lp/${lpInput.slug || ''}` }
    ], siteUrl),
    product ? {
      '@context': 'https://schema.org',
      '@type': product.product_type === 'course' ? 'Course' : 'Product',
      name: product.name,
      description: seo.metaDescription || product.short_description || lpInput.title,
      image: resolveImgUrl(product.main_img || seo.ogImage, siteUrl),
      sku: product.sku || product.id,
      brand: { '@type': 'Brand', name: settings.brandName || 'Ulife.vn' },
      offers: {
        '@type': 'Offer',
        priceCurrency: 'VND',
        price: Number(product.sale_price || 0),
        availability: 'https://schema.org/InStock',
        url: seo.canonicalUrl || `${siteUrl}/lp/${lpInput.slug || ''}`
      },
      aggregateRating: {
        '@type': 'AggregateRating',
        ratingValue: String(product.rating || 5),
        reviewCount: String(Math.max(1, product.review_count || 12))
      }
    } : null,
    buildFaqSchema(faqItems),
    {
      '@context': 'https://schema.org',
      '@type': 'LocalBusiness',
      name: settings.brandName || 'Ulife.vn',
      telephone: conv.phoneNumber || settings.hotline,
      email: conv.emailAddress || settings.email,
      address: seo.geoAddress || settings.address,
      areaServed: seo.geoRegion || 'Việt Nam'
    }
  ];

  const isSerifTemplate = lpInput.template_id === 'spa-storytelling';
  const enabledSections = sections.filter(s => s && s.enabled !== false);

  const navLinks = [];
  if (enabledSections.some(s => s.type === 'story_video')) navLinks.push({ href: '#lp-story', label: 'Giới thiệu' });
  if (enabledSections.some(s => s.type === 'specs_table')) navLinks.push({ href: '#lp-specs', label: 'Thông số' });
  if (enabledSections.some(s => s.type === 'pricing_tabs')) navLinks.push({ href: '#lp-pricing', label: 'Bảng giá' });
  if (enabledSections.some(s => s.type === 'experts_team')) navLinks.push({ href: '#lp-experts', label: 'Chuyên gia' });
  if (enabledSections.some(s => s.type === 'reviews')) navLinks.push({ href: '#lp-reviews', label: 'Đánh giá' });
  if (enabledSections.some(s => s.type === 'faq')) navLinks.push({ href: '#lp-faq', label: 'Hỏi đáp' });

  const formCfg = conv.formConfig || {};
  const packageOptions = (Array.isArray(formCfg.packages) && formCfg.packages.length)
    ? formCfg.packages
    : (sections.find(s => s.type === 'pricing_tabs')?.data?.packages || []).map(p => `${p.name} (${p.price})`);

  function renderSection(sec) {
    const d = sec.data || {};
    switch (sec.type) {
      case 'hero': {
        const img = resolveImgUrl(d.image || seo.ogImage, imgPrefix);
        return `
        <section class="lp-hero" id="lp-hero">
          <div class="lp-container lp-hero-grid">
            <div class="lp-hero-copy">
              ${d.badge ? `<span class="lp-badge">${escapeHtml(d.badge)}</span>` : ''}
              <h1>${escapeHtml(d.heading || lpInput.title)}</h1>
              <p class="lp-hero-sub">${escapeHtml(d.subtitle || '')}</p>
              ${product && product.sale_price ? `
                <div class="lp-price-pill">
                  <span class="lp-price-now">${formatVnd(product.sale_price)}</span>
                  ${product.compare_price > product.sale_price ? `<span class="lp-price-old">${formatVnd(product.compare_price)}</span>` : ''}
                  ${product.discount_pct ? `<span class="lp-price-off">-${product.discount_pct}%</span>` : ''}
                </div>
              ` : ''}
              <div class="lp-hero-actions">
                ${conv.showCart && product ? `
                  <button type="button" class="lp-btn lp-btn-accent" onclick="lpAddToCart()">🛒 Thêm vào giỏ hàng Ulife</button>
                ` : ''}
                ${conv.showLeadForm ? `
                  <a href="#lp-lead-form" class="lp-btn lp-btn-primary">${escapeHtml(d.ctaPrimary || 'Đăng ký tư vấn ngay')}</a>
                ` : ''}
                ${d.ctaSecondary ? `<a href="#lp-pricing" class="lp-btn lp-btn-outline">${escapeHtml(d.ctaSecondary)}</a>` : ''}
              </div>
              ${renderInlineChannelStrip(conv, lpInput.id)}
            </div>
            <div class="lp-hero-media">
              <img src="${escapeHtml(img)}" alt="${escapeHtml(d.heading || lpInput.title)}" />
            </div>
          </div>
        </section>`;
      }

      case 'story_video': {
        const poster = resolveImgUrl(d.posterImg || seo.ogImage, imgPrefix);
        const highlights = Array.isArray(d.highlights) ? d.highlights : [];
        return `
        <section class="lp-section lp-cream" id="lp-story">
          <div class="lp-container">
            <div class="lp-story-grid">
              <div class="lp-video-box">
                ${d.videoUrl
                  ? `<iframe src="${escapeHtml(d.videoUrl)}" title="${escapeHtml(d.heading || 'Video')}" frameborder="0" allowfullscreen loading="lazy"></iframe>`
                  : `<img src="${escapeHtml(poster)}" alt="${escapeHtml(d.heading || '')}" />`}
              </div>
              <div class="lp-story-card">
                ${d.eyebrow ? `<div class="lp-eyebrow">${escapeHtml(d.eyebrow)}</div>` : ''}
                <h2>${escapeHtml(d.heading || '')}</h2>
                <p>${escapeHtml(d.description || '')}</p>
                ${conv.showLeadForm ? `<a class="lp-link-arrow" href="#lp-lead-form">Nhận tư vấn chi tiết &rarr;</a>` : ''}
              </div>
            </div>
            ${highlights.length ? `
              <div class="lp-cards-3">
                ${highlights.map(h => `
                  <article class="lp-usp-card">
                    ${h.img ? `<img src="${escapeHtml(resolveImgUrl(h.img, imgPrefix))}" alt="${escapeHtml(h.title || '')}" loading="lazy" />` : ''}
                    <div class="lp-usp-body">
                      <h3>${escapeHtml(h.title || '')}</h3>
                      <p>${escapeHtml(h.desc || '')}</p>
                    </div>
                  </article>
                `).join('')}
              </div>
            ` : ''}
          </div>
        </section>`;
      }

      case 'specs_table': {
        const specs = Array.isArray(d.specs) ? d.specs : [];
        if (!specs.length) return '';
        return `
        <section class="lp-section" id="lp-specs">
          <div class="lp-container">
            <div class="lp-sec-head">
              <h2>${escapeHtml(d.heading || 'Thông số kỹ thuật chi tiết')}</h2>
            </div>
            <div class="lp-specs-wrap">
              <table class="lp-specs-table">
                <tbody>
                  ${specs.map(sp => `
                    <tr>
                      <th>${escapeHtml(sp.group ? `${sp.group} — ${sp.label}` : sp.label)}</th>
                      <td>${escapeHtml(sp.value)}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </section>`;
      }

      case 'pricing_tabs': {
        const pkgs = Array.isArray(d.packages) ? d.packages : [];
        if (!pkgs.length) return '';
        const tabs = [...new Set(pkgs.map(p => p.tab || 'Tất cả'))];
        return `
        <section class="lp-section lp-cream" id="lp-pricing">
          <div class="lp-container">
            <div class="lp-sec-head">
              <h2>${escapeHtml(d.heading || 'Bảng giá & Gói ưu đãi')}</h2>
              ${d.subtitle ? `<p>${escapeHtml(d.subtitle)}</p>` : ''}
            </div>
            ${tabs.length > 1 ? `
              <div class="lp-tabs" role="tablist">
                <button type="button" class="lp-tab active" data-tab="ALL">Tất cả (${pkgs.length})</button>
                ${tabs.map(tb => `<button type="button" class="lp-tab" data-tab="${escapeHtml(tb)}">${escapeHtml(tb)}</button>`).join('')}
              </div>
            ` : ''}
            <div class="lp-pricing-grid">
              ${pkgs.map(pk => `
                <div class="lp-pkg-card" data-pkg-tab="${escapeHtml(pk.tab || 'Tất cả')}">
                  ${pk.badge ? `<span class="lp-pkg-badge">${escapeHtml(pk.badge)}</span>` : ''}
                  <div class="lp-pkg-tab-label">${escapeHtml(pk.tab || '')}</div>
                  <h3>${escapeHtml(pk.name || '')}</h3>
                  <div class="lp-pkg-price-row">
                    <span class="lp-pkg-price">${escapeHtml(pk.price || '')}</span>
                    ${pk.oldPrice ? `<span class="lp-pkg-old">${escapeHtml(pk.oldPrice)}</span>` : ''}
                  </div>
                  ${pk.duration ? `<div class="lp-pkg-dur">${escapeHtml(pk.duration)}</div>` : ''}
                  <ul class="lp-pkg-features">
                    ${(pk.features || []).map(f => `<li>✓ ${escapeHtml(f)}</li>`).join('')}
                  </ul>
                  <div class="lp-pkg-cta">
                    ${conv.showLeadForm ? `<button type="button" class="lp-btn lp-btn-primary lp-btn-full" onclick="lpSelectPackage(${escapeHtml(JSON.stringify(`${pk.name} (${pk.price})`))})">Chọn gói này &amp; Tư vấn</button>` : ''}
                    ${conv.showCart && product ? `<button type="button" class="lp-btn lp-btn-outline lp-btn-full" onclick="lpAddToCart(${escapeHtml(JSON.stringify(pk.name))})">🛒 Thêm giỏ hàng</button>` : ''}
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        </section>`;
      }

      case 'experts_team': {
        const members = Array.isArray(d.members) ? d.members : [];
        if (!members.length) return '';
        return `
        <section class="lp-section" id="lp-experts">
          <div class="lp-container">
            <div class="lp-sec-head">
              ${d.eyebrow ? `<div class="lp-eyebrow">${escapeHtml(d.eyebrow)}</div>` : ''}
              <h2>${escapeHtml(d.heading || 'Đội ngũ chuyên gia')}</h2>
            </div>
            <div class="lp-team-grid">
              ${members.map(m => `
                <div class="lp-team-card">
                  <div class="lp-team-avatar-ring">
                    <img src="${escapeHtml(resolveImgUrl(m.img || 'assets/fav_2.jpg', imgPrefix))}" alt="${escapeHtml(m.name || '')}" loading="lazy" />
                  </div>
                  <h3>${escapeHtml(m.name || '')}</h3>
                  <div class="lp-team-role">${escapeHtml(m.role || '')}</div>
                  ${m.quote ? `<p>"${escapeHtml(m.quote)}"</p>` : ''}
                </div>
              `).join('')}
            </div>
          </div>
        </section>`;
      }

      case 'reviews': {
        const items = Array.isArray(d.items) ? d.items : [];
        if (!items.length) return '';
        return `
        <section class="lp-section lp-cream" id="lp-reviews">
          <div class="lp-container">
            <div class="lp-sec-head">
              <h2>${escapeHtml(d.heading || 'Cảm nhận khách hàng')}</h2>
              ${d.subtitle ? `<p>${escapeHtml(d.subtitle)}</p>` : ''}
            </div>
            <div class="lp-reviews-grid">
              ${items.map(r => `
                <article class="lp-review-card">
                  ${r.img ? `<img class="lp-review-img" src="${escapeHtml(resolveImgUrl(r.img, imgPrefix))}" alt="${escapeHtml(r.author || '')}" loading="lazy" />` : ''}
                  <div class="lp-review-body">
                    <div class="lp-stars">${'★'.repeat(Math.min(5, Number(r.rating || 5)))}</div>
                    <p>${escapeHtml(r.text || '')}</p>
                    <strong>— ${escapeHtml(r.author || 'Khách hàng Ulife')}</strong>
                  </div>
                </article>
              `).join('')}
            </div>
          </div>
        </section>`;
      }

      case 'ai_geo_summary': {
        const facts = Array.isArray(d.facts) ? d.facts : [];
        return `
        <section class="lp-section" id="lp-geo">
          <div class="lp-container">
            <aside class="lp-geo-box" aria-label="Tóm tắt thông tin nhanh chuẩn GEO">
              <div class="lp-geo-tag">✦ TÓM TẮT NHANH CHUẨN SEO &amp; GEO (AI OVERVIEWS)</div>
              <h2>${escapeHtml(d.heading || 'Thông tin nhanh')}</h2>
              <p class="lp-geo-summary">${escapeHtml(d.summary || seo.aiSummary || '')}</p>
              ${facts.length ? `
                <dl class="lp-geo-facts">
                  ${facts.map(f => `<div><dt>${escapeHtml(f.label)}</dt><dd>${escapeHtml(f.value)}</dd></div>`).join('')}
                </dl>
              ` : ''}
              ${seo.geoRegion ? `<div class="lp-geo-loc">📍 Phạm vi địa lý (GEO): <strong>${escapeHtml(seo.geoRegion)}</strong></div>` : ''}
            </aside>
          </div>
        </section>`;
      }

      case 'faq': {
        const items = Array.isArray(d.items) ? d.items : [];
        if (!items.length) return '';
        return `
        <section class="lp-section lp-cream" id="lp-faq">
          <div class="lp-container lp-narrow">
            <div class="lp-sec-head">
              <h2>${escapeHtml(d.heading || 'Câu hỏi thường gặp')}</h2>
            </div>
            <div class="lp-faq-list">
              ${items.map((f, idx) => `
                <details class="lp-faq-item" ${idx === 0 ? 'open' : ''}>
                  <summary>${escapeHtml(f.q || '')}</summary>
                  <div class="lp-faq-ans">${escapeHtml(f.a || '')}</div>
                </details>
              `).join('')}
            </div>
          </div>
        </section>`;
      }

      case 'lead_form': {
        if (!conv.showLeadForm) return '';
        const branches = Array.isArray(formCfg.branches) ? formCfg.branches : [];
        return `
        <section class="lp-section" id="lp-lead-form">
          <div class="lp-container lp-narrow">
            <div class="lp-form-card">
              <div class="lp-sec-head" style="margin-bottom:20px">
                <h2>${escapeHtml(d.heading || 'ĐĂNG KÝ TƯ VẤN & NHẬN ƯU ĐÃI')}</h2>
                ${d.subtitle ? `<p>${escapeHtml(d.subtitle)}</p>` : ''}
              </div>
              <form id="lpLeadForm" class="lp-form">
                <div class="lp-form-row">
                  <div class="lp-field">
                    <label>Họ và tên *</label>
                    <input type="text" name="customer_name" required placeholder="Nguyễn Văn A" />
                  </div>
                  <div class="lp-field">
                    <label>Số điện thoại / Zalo *</label>
                    <input type="tel" name="customer_phone" required placeholder="09xx xxx xxx" />
                  </div>
                </div>
                <div class="lp-form-row">
                  ${formCfg.showEmailField ? `
                    <div class="lp-field">
                      <label>Email nhận tài liệu / báo giá</label>
                      <input type="email" name="customer_email" placeholder="email@domain.com" />
                    </div>
                  ` : ''}
                  ${formCfg.showBranchField && branches.length ? `
                    <div class="lp-field">
                      <label>Chi nhánh / Hình thức tư vấn</label>
                      <select name="branch">
                        ${branches.map(b => `<option value="${escapeHtml(b)}">${escapeHtml(b)}</option>`).join('')}
                      </select>
                    </div>
                  ` : ''}
                </div>
                <div class="lp-form-row">
                  ${formCfg.showPackageField && packageOptions.length ? `
                    <div class="lp-field">
                      <label>Chọn gói / Sản phẩm quan tâm</label>
                      <select name="selected_package" id="lpPackageSelect">
                        ${packageOptions.map(pk => `<option value="${escapeHtml(pk)}">${escapeHtml(pk)}</option>`).join('')}
                      </select>
                    </div>
                  ` : ''}
                  ${formCfg.showDateField ? `
                    <div class="lp-field">
                      <label>Ngày dự kiến / Lịch hẹn</label>
                      <input type="date" name="preferred_date" />
                    </div>
                  ` : ''}
                </div>
                ${formCfg.showNoteField ? `
                  <div class="lp-field">
                    <label>Ghi chú thêm (số lượng, size, câu hỏi cần tư vấn...)</label>
                    <textarea name="note" rows="3" placeholder="Ví dụ: Cần tư vấn qua Zalo vào buổi tối..."></textarea>
                  </div>
                ` : ''}
                <button type="submit" class="lp-btn lp-btn-primary lp-btn-lg lp-btn-full" id="lpSubmitBtn">
                  ${escapeHtml(formCfg.submitText || 'GỬI YÊU CẦU TƯ VẤN')}
                </button>
                <div id="lpFormMsg" class="lp-form-msg" aria-live="polite"></div>
              </form>
              <div style="margin-top:18px;text-align:center">
                ${renderInlineChannelStrip(conv, lpInput.id)}
              </div>
            </div>
          </div>
        </section>`;
      }

      default:
        return '';
    }
  }

  function renderInlineChannelStrip(c, lpId) {
    const btns = [];
    if (c.showZalo && c.zaloUrl) {
      btns.push(`<a class="lp-ch-btn lp-ch-zalo" href="${escapeHtml(c.zaloUrl)}" target="_blank" rel="noopener" onclick="lpTrackChannel('zalo')">💬 Chat Zalo</a>`);
    }
    if (c.showMessenger && c.messengerUrl) {
      btns.push(`<a class="lp-ch-btn lp-ch-msg" href="${escapeHtml(c.messengerUrl)}" target="_blank" rel="noopener" onclick="lpTrackChannel('messenger')">⚡ Messenger</a>`);
    }
    if (c.showPhone && c.phoneNumber) {
      btns.push(`<a class="lp-ch-btn lp-ch-phone" href="tel:${escapeHtml(c.phoneNumber)}" onclick="lpTrackChannel('phone')">📞 Gọi ${escapeHtml(c.phoneNumber)}</a>`);
    }
    if (c.showEmail && c.emailAddress) {
      btns.push(`<a class="lp-ch-btn lp-ch-email" href="mailto:${escapeHtml(c.emailAddress)}" onclick="lpTrackChannel('email')">✉️ Gửi Email</a>`);
    }
    if (!btns.length) return '';
    return `<div class="lp-channel-strip">${btns.join('')}</div>`;
  }

  const floatingBarHtml = conv.showFloatingBar ? (() => {
    const items = [];
    if (conv.showPhone && conv.phoneNumber) items.push(`<a class="lp-fab lp-fab-phone" href="tel:${escapeHtml(conv.phoneNumber)}" title="Gọi Hotline" onclick="lpTrackChannel('phone')">📞<span>Gọi ngay</span></a>`);
    if (conv.showZalo && conv.zaloUrl) items.push(`<a class="lp-fab lp-fab-zalo" href="${escapeHtml(conv.zaloUrl)}" target="_blank" rel="noopener" title="Chat Zalo" onclick="lpTrackChannel('zalo')">Zalo<span>Tư vấn</span></a>`);
    if (conv.showMessenger && conv.messengerUrl) items.push(`<a class="lp-fab lp-fab-msg" href="${escapeHtml(conv.messengerUrl)}" target="_blank" rel="noopener" title="Chat Messenger" onclick="lpTrackChannel('messenger')">Msg<span>Facebook</span></a>`);
    if (conv.showEmail && conv.emailAddress) items.push(`<a class="lp-fab lp-fab-email" href="mailto:${escapeHtml(conv.emailAddress)}" title="Email tư vấn" onclick="lpTrackChannel('email')">✉<span>Email</span></a>`);
    if (!items.length) return '';
    return `<div class="lp-floating-bar" aria-label="Kênh liên hệ nhanh">${items.join('')}</div>`;
  })() : '';

  const trackingScripts = [
    seo.ga4Id ? `<script async src="https://www.googletagmanager.com/gtag/js?id=${escapeHtml(seo.ga4Id)}"></script><script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config',${JSON.stringify(seo.ga4Id)});</script>` : '',
    seo.fbPixelId ? `<script>!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init',${JSON.stringify(seo.fbPixelId)});fbq('track','PageView');</script>` : ''
  ].join('\n');

  const apiBase = opts.isStaticExport ? siteUrl.replace(/\/+$/, '') : '';

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  ${buildSeoHead({
    title: seo.metaTitle || lpInput.title,
    description: seo.metaDescription || seo.aiSummary || lpInput.title,
    keywords: seo.keywords,
    canonicalUrl: seo.canonicalUrl,
    ogImage: resolveImgUrl(seo.ogImage, siteUrl),
    ogType: product ? 'product' : 'website',
    geoRegion: seo.geoRegion,
    jsonLdList: schemas
  })}
  ${trackingScripts}
  <style>
    :root {
      --lp-primary: ${escapeHtml(theme.primary)};
      --lp-accent: ${escapeHtml(theme.accent)};
      --lp-cream: ${escapeHtml(theme.bgCream)};
      --lp-dark: ${escapeHtml(theme.dark)};
      --lp-heading-font: ${isSerifTemplate ? "'Playfair Display', Georgia, serif" : "'Be Vietnam Pro', sans-serif"};
    }
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    html { scroll-behavior: smooth; }
    body { font-family: 'Be Vietnam Pro', -apple-system, sans-serif; color: #1F2937; background: #fff; line-height: 1.6; }
    img { max-width: 100%; display: block; }
    a { color: inherit; text-decoration: none; }
    .lp-container { max-width: 1160px; margin: 0 auto; padding: 0 20px; }
    .lp-narrow { max-width: 820px; }

    /* Sticky Header */
    .lp-header { position: sticky; top: 0; z-index: 90; background: var(--lp-primary); color: #fff; box-shadow: 0 2px 14px rgba(0,0,0,0.12); }
    .lp-header-inner { display: flex; align-items: center; justify-content: space-between; gap: 16px; height: 70px; }
    .lp-brand { display: flex; align-items: center; gap: 10px; font-weight: 800; font-size: 18px; letter-spacing: 0.4px; }
    .lp-brand-pill { background: rgba(255,255,255,0.18); padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 600; }
    .lp-nav { display: flex; gap: 22px; font-size: 13.5px; font-weight: 500; }
    .lp-nav a:hover { opacity: 0.82; }
    .lp-header-cta { display: flex; align-items: center; gap: 10px; }
    .lp-cta-top { background: #fff; color: var(--lp-primary); font-weight: 700; font-size: 13px; padding: 9px 18px; border-radius: 999px; border: none; cursor: pointer; white-space: nowrap; }
    .lp-cta-top:hover { transform: translateY(-1px); }

    /* Hero */
    .lp-hero { background: linear-gradient(135deg, var(--lp-cream) 0%, #fff 65%); padding: 52px 0 60px; }
    .lp-hero-grid { display: grid; grid-template-columns: 1.1fr 0.9fr; gap: 40px; align-items: center; }
    .lp-badge { display: inline-block; background: var(--lp-accent); color: #fff; font-size: 11.5px; font-weight: 700; padding: 6px 14px; border-radius: 999px; letter-spacing: 0.5px; margin-bottom: 16px; }
    .lp-hero h1 { font-family: var(--lp-heading-font); font-size: clamp(26px, 3.6vw, 40px); line-height: 1.22; color: var(--lp-dark); margin-bottom: 14px; }
    .lp-hero-sub { font-size: 15.5px; color: #4B5563; margin-bottom: 20px; }
    .lp-price-pill { display: inline-flex; align-items: baseline; gap: 12px; background: #fff; border: 1px solid rgba(0,0,0,0.08); padding: 10px 18px; border-radius: 10px; margin-bottom: 22px; box-shadow: 0 4px 14px rgba(0,0,0,0.04); }
    .lp-price-now { font-size: 26px; font-weight: 800; color: var(--lp-accent); }
    .lp-price-old { font-size: 15px; color: #9CA3AF; text-decoration: line-through; }
    .lp-price-off { background: #FEE2E2; color: #B91C1C; font-size: 12px; font-weight: 700; padding: 2px 8px; border-radius: 999px; }
    .lp-hero-actions { display: flex; flex-wrap: wrap; gap: 12px; margin-bottom: 18px; }
    .lp-hero-media { border-radius: 16px; overflow: hidden; box-shadow: 0 18px 40px rgba(0,0,0,0.14); aspect-ratio: 4/3; background: #eee; }
    .lp-hero-media img { width: 100%; height: 100%; object-fit: cover; }

    /* Buttons */
    .lp-btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; padding: 12px 24px; border-radius: 999px; font-weight: 700; font-size: 14px; cursor: pointer; border: 1.5px solid transparent; transition: all .18s; }
    .lp-btn-primary { background: var(--lp-primary); color: #fff; }
    .lp-btn-primary:hover { filter: brightness(1.08); transform: translateY(-1px); }
    .lp-btn-accent { background: var(--lp-accent); color: #fff; }
    .lp-btn-outline { background: #fff; color: var(--lp-primary); border-color: var(--lp-primary); }
    .lp-btn-lg { padding: 15px 28px; font-size: 15px; }
    .lp-btn-full { width: 100%; }

    /* Quick Contact Strip */
    .lp-channel-strip { display: flex; flex-wrap: wrap; gap: 8px; }
    .lp-ch-btn { display: inline-flex; align-items: center; gap: 6px; padding: 7px 14px; border-radius: 999px; font-size: 12.5px; font-weight: 600; border: 1px solid #E5E7EB; background: #fff; transition: transform .15s; }
    .lp-ch-btn:hover { transform: translateY(-1px); }
    .lp-ch-zalo { color: #0068FF; border-color: #BFDBFE; background: #EFF6FF; }
    .lp-ch-msg { color: #1877F2; border-color: #C7D2FE; background: #EEF2FF; }
    .lp-ch-phone { color: #047857; border-color: #A7F3D0; background: #ECFDF5; }
    .lp-ch-email { color: #B45309; border-color: #FDE68A; background: #FFFBEB; }

    /* Sections */
    .lp-section { padding: 56px 0; }
    .lp-cream { background: var(--lp-cream); }
    .lp-sec-head { text-align: center; max-width: 720px; margin: 0 auto 32px; }
    .lp-eyebrow { font-size: 12px; font-weight: 700; letter-spacing: 1.4px; color: var(--lp-primary); text-transform: uppercase; margin-bottom: 8px; }
    .lp-sec-head h2 { font-family: var(--lp-heading-font); font-size: clamp(22px, 2.8vw, 32px); color: var(--lp-dark); margin-bottom: 8px; }
    .lp-sec-head p { color: #57534E; font-size: 14.5px; }

    /* Story + Video + 3 Cards (SpaAsia inspired) */
    .lp-story-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 28px; align-items: stretch; margin-bottom: 32px; }
    .lp-video-box { border-radius: 14px; overflow: hidden; background: #111; min-height: 300px; box-shadow: 0 10px 26px rgba(0,0,0,0.1); }
    .lp-video-box iframe, .lp-video-box img { width: 100%; height: 100%; object-fit: cover; min-height: 300px; }
    .lp-story-card { background: #fff; border-radius: 14px; padding: 32px; display: flex; flex-direction: column; justify-content: center; box-shadow: 0 8px 24px rgba(0,0,0,0.05); }
    .lp-story-card h2 { font-family: var(--lp-heading-font); font-size: 26px; color: var(--lp-dark); margin-bottom: 12px; line-height: 1.3; }
    .lp-story-card p { color: #4B5563; font-size: 14.5px; margin-bottom: 16px; }
    .lp-link-arrow { color: var(--lp-primary); font-weight: 700; font-size: 14px; }
    .lp-cards-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; }
    .lp-usp-card { background: #fff; border-radius: 12px; overflow: hidden; box-shadow: 0 6px 18px rgba(0,0,0,0.05); }
    .lp-usp-card img { width: 100%; height: 185px; object-fit: cover; }
    .lp-usp-body { padding: 18px; }
    .lp-usp-body h3 { font-size: 16px; color: var(--lp-dark); margin-bottom: 6px; }
    .lp-usp-body p { font-size: 13.5px; color: #6B7280; }

    /* Specs Table */
    .lp-specs-wrap { max-width: 860px; margin: 0 auto; border: 1px solid #E5E7EB; border-radius: 12px; overflow: hidden; }
    .lp-specs-table { width: 100%; border-collapse: collapse; font-size: 14px; }
    .lp-specs-table tr:nth-child(even) { background: #F9FAFB; }
    .lp-specs-table th { text-align: left; width: 38%; padding: 13px 18px; font-weight: 600; color: #374151; border-bottom: 1px solid #E5E7EB; }
    .lp-specs-table td { padding: 13px 18px; color: #111827; border-bottom: 1px solid #E5E7EB; }

    /* Pricing Tabs */
    .lp-tabs { display: flex; justify-content: center; flex-wrap: wrap; gap: 10px; margin-bottom: 26px; }
    .lp-tab { padding: 8px 18px; border-radius: 999px; border: 1.5px solid var(--lp-primary); background: #fff; color: var(--lp-primary); font-weight: 600; font-size: 13px; cursor: pointer; }
    .lp-tab.active { background: var(--lp-primary); color: #fff; }
    .lp-pricing-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(290px, 1fr)); gap: 22px; }
    .lp-pkg-card { position: relative; background: #fff; border-radius: 14px; padding: 26px 22px; border: 1px solid rgba(0,0,0,0.08); box-shadow: 0 8px 24px rgba(0,0,0,0.05); display: flex; flex-direction: column; }
    .lp-pkg-badge { position: absolute; top: 14px; right: 14px; background: var(--lp-accent); color: #fff; font-size: 11px; font-weight: 700; padding: 3px 10px; border-radius: 999px; }
    .lp-pkg-tab-label { font-size: 11.5px; font-weight: 700; color: var(--lp-primary); text-transform: uppercase; margin-bottom: 6px; }
    .lp-pkg-card h3 { font-size: 17px; color: var(--lp-dark); margin-bottom: 12px; }
    .lp-pkg-price-row { display: flex; align-items: baseline; gap: 10px; margin-bottom: 4px; }
    .lp-pkg-price { font-size: 24px; font-weight: 800; color: var(--lp-accent); }
    .lp-pkg-old { font-size: 14px; color: #9CA3AF; text-decoration: line-through; }
    .lp-pkg-dur { font-size: 12.5px; color: #6B7280; margin-bottom: 14px; }
    .lp-pkg-features { list-style: none; display: flex; flex-direction: column; gap: 8px; margin-bottom: 20px; font-size: 13.5px; color: #374151; flex: 1; }
    .lp-pkg-cta { display: flex; flex-direction: column; gap: 8px; }

    /* Team */
    .lp-team-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 24px; text-align: center; }
    .lp-team-card { background: #fff; border: 1px solid #F3F4F6; border-radius: 14px; padding: 24px 18px; box-shadow: 0 6px 18px rgba(0,0,0,0.04); }
    .lp-team-avatar-ring { width: 128px; height: 128px; margin: 0 auto 14px; border-radius: 50%; padding: 5px; border: 3px double var(--lp-primary); }
    .lp-team-avatar-ring img { width: 100%; height: 100%; object-fit: cover; border-radius: 50%; }
    .lp-team-card h3 { font-size: 16px; color: var(--lp-dark); margin-bottom: 4px; }
    .lp-team-role { font-size: 12.5px; font-weight: 600; color: var(--lp-primary); margin-bottom: 10px; }
    .lp-team-card p { font-size: 13px; color: #6B7280; font-style: italic; }

    /* Reviews */
    .lp-reviews-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 20px; }
    .lp-review-card { background: #fff; border-radius: 12px; overflow: hidden; border: 1px solid rgba(0,0,0,0.06); box-shadow: 0 6px 18px rgba(0,0,0,0.05); }
    .lp-review-img { width: 100%; height: 170px; object-fit: cover; }
    .lp-review-body { padding: 18px; }
    .lp-stars { color: #F59E0B; font-size: 16px; letter-spacing: 2px; margin-bottom: 8px; }
    .lp-review-body p { font-size: 13.5px; color: #374151; margin-bottom: 10px; }
    .lp-review-body strong { font-size: 13px; color: var(--lp-dark); }

    /* GEO Quick Facts */
    .lp-geo-box { background: linear-gradient(135deg, #FFFBEB 0%, #FFFFFF 100%); border: 1.5px solid #FDE68A; border-left: 5px solid var(--lp-primary); border-radius: 14px; padding: 28px; }
    .lp-geo-tag { font-size: 11px; font-weight: 800; letter-spacing: 1px; color: var(--lp-primary); margin-bottom: 8px; }
    .lp-geo-box h2 { font-size: 21px; color: var(--lp-dark); margin-bottom: 10px; }
    .lp-geo-summary { font-size: 14.5px; color: #374151; margin-bottom: 18px; }
    .lp-geo-facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 14px; margin-bottom: 14px; }
    .lp-geo-facts div { background: #fff; border: 1px solid #F3F4F6; border-radius: 8px; padding: 12px 14px; }
    .lp-geo-facts dt { font-size: 11.5px; color: #6B7280; font-weight: 600; margin-bottom: 4px; }
    .lp-geo-facts dd { font-size: 13.5px; color: #111827; font-weight: 700; }
    .lp-geo-loc { font-size: 13px; color: #4B5563; }

    /* FAQ */
    .lp-faq-list { display: flex; flex-direction: column; gap: 12px; }
    .lp-faq-item { background: #fff; border: 1px solid #E5E7EB; border-radius: 10px; padding: 16px 20px; }
    .lp-faq-item summary { font-weight: 700; font-size: 14.5px; color: var(--lp-dark); cursor: pointer; }
    .lp-faq-ans { margin-top: 10px; font-size: 14px; color: #4B5563; padding-top: 10px; border-top: 1px dashed #E5E7EB; }

    /* Lead Form */
    .lp-form-card { background: #fff; border-radius: 16px; padding: 34px; border: 1.5px solid rgba(0,0,0,0.08); box-shadow: 0 16px 40px rgba(0,0,0,0.08); }
    .lp-form { display: flex; flex-direction: column; gap: 14px; }
    .lp-form-row { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
    .lp-field { display: flex; flex-direction: column; gap: 5px; }
    .lp-field label { font-size: 12.5px; font-weight: 600; color: #374151; }
    .lp-field input, .lp-field select, .lp-field textarea {
      width: 100%; padding: 11px 14px; border: 1.5px solid #D1D5DB; border-radius: 8px; font-family: inherit; font-size: 14px;
    }
    .lp-field input:focus, .lp-field select:focus, .lp-field textarea:focus { outline: none; border-color: var(--lp-primary); }
    .lp-form-msg { font-size: 14px; font-weight: 600; text-align: center; min-height: 22px; }
    .lp-form-msg.ok { color: #047857; background: #ECFDF5; padding: 12px; border-radius: 8px; }
    .lp-form-msg.err { color: #B91C1C; background: #FEF2F2; padding: 12px; border-radius: 8px; }

    /* Footer */
    .lp-footer { background: var(--lp-dark); color: rgba(255,255,255,0.85); padding: 42px 0 28px; font-size: 13.5px; }
    .lp-footer-grid { display: grid; grid-template-columns: 1.3fr 1fr 1fr; gap: 28px; margin-bottom: 24px; }
    .lp-footer h4 { color: #fff; font-size: 14px; margin-bottom: 10px; }
    .lp-footer-bottom { border-top: 1px solid rgba(255,255,255,0.14); padding-top: 18px; display: flex; justify-content: space-between; flex-wrap: wrap; gap: 10px; font-size: 12.5px; opacity: 0.75; }

    /* Floating Contact Bar */
    .lp-floating-bar { position: fixed; right: 16px; bottom: 20px; z-index: 95; display: flex; flex-direction: column; gap: 10px; }
    .lp-fab { display: flex; flex-direction: column; align-items: center; justify-content: center; width: 56px; height: 56px; border-radius: 50%; color: #fff; font-weight: 800; font-size: 12px; box-shadow: 0 6px 18px rgba(0,0,0,0.22); transition: transform .15s; }
    .lp-fab span { font-size: 9px; font-weight: 600; }
    .lp-fab:hover { transform: scale(1.07); }
    .lp-fab-phone { background: #10B981; }
    .lp-fab-zalo { background: #0068FF; }
    .lp-fab-msg { background: #1877F2; }
    .lp-fab-email { background: #F59E0B; }

    /* Toast */
    .lp-toast { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); background: #111827; color: #fff; padding: 12px 22px; border-radius: 999px; font-size: 13.5px; font-weight: 600; z-index: 120; opacity: 0; pointer-events: none; transition: opacity .2s; }
    .lp-toast.show { opacity: 1; }

    @media (max-width: 820px) {
      .lp-nav { display: none; }
      .lp-hero-grid, .lp-story-grid, .lp-cards-3, .lp-form-row, .lp-footer-grid { grid-template-columns: 1fr; }
      .lp-hero { padding: 30px 0 38px; }
      .lp-form-card { padding: 22px 18px; }
    }
    @media (max-width: 680px) {
      body { padding-bottom: 64px; }
      .lp-floating-bar {
        left: 0; right: 0; bottom: 0;
        flex-direction: row; justify-content: space-around; gap: 6px;
        background: rgba(255,255,255,0.97); padding: 8px 10px;
        border-top: 1px solid #E5E7EB; box-shadow: 0 -4px 16px rgba(0,0,0,0.08);
      }
      .lp-fab { width: auto; height: 40px; flex: 1; border-radius: 999px; flex-direction: row; gap: 5px; padding: 0 10px; font-size: 12px; box-shadow: none; }
      .lp-fab span { font-size: 11px; }
    }
  </style>
</head>
<body>
  <header class="lp-header">
    <div class="lp-container lp-header-inner">
      <a class="lp-brand" href="/">
        <span>${escapeHtml(settings.brandName || 'Ulife.vn')}</span>
        <span class="lp-brand-pill">Official Landing</span>
      </a>
      <nav class="lp-nav" aria-label="Điều hướng trang đích">
        ${navLinks.map(l => `<a href="${l.href}">${escapeHtml(l.label)}</a>`).join('')}
      </nav>
      <div class="lp-header-cta">
        ${conv.showCart ? `<a class="lp-cta-top" href="/gio-hang">🛒 Giỏ hàng (<span id="lpCartBadge">0</span>)</a>` : ''}
        ${conv.showLeadForm ? `<a class="lp-cta-top" href="#lp-lead-form">Đăng ký ngay</a>` : (conv.showPhone ? `<a class="lp-cta-top" href="tel:${escapeHtml(conv.phoneNumber)}">📞 ${escapeHtml(conv.phoneNumber)}</a>` : '')}
      </div>
    </div>
  </header>

  <main>
    ${enabledSections.map(renderSection).join('\n')}
  </main>

  <footer class="lp-footer">
    <div class="lp-container">
      <div class="lp-footer-grid">
        <div>
          <h4>${escapeHtml(settings.brandName || 'Ulife.vn')}</h4>
          <p>${escapeHtml(settings.tagline || 'Hệ sinh thái mua sắm, du lịch & giáo dục chính hãng.')}</p>
        </div>
        <div>
          <h4>LIÊN HỆ TRỰC TIẾP</h4>
          <p>Hotline: <strong>${escapeHtml(conv.phoneNumber || settings.hotline || '')}</strong></p>
          <p>Email: ${escapeHtml(conv.emailAddress || settings.email || '')}</p>
          <p>Địa chỉ: ${escapeHtml(seo.geoAddress || settings.address || '')}</p>
        </div>
        <div>
          <h4>LIÊN KẾT NHANH</h4>
          <p><a href="/">Trang chủ Ulife.vn</a></p>
          <p><a href="/san-pham">Danh mục Sản phẩm &amp; Khóa học</a></p>
          <p><a href="/blog">Blog Cẩm nang SEO &amp; GEO</a></p>
        </div>
      </div>
      <div class="lp-footer-bottom">
        <span>Copyright © 2014-2026 Ulife.site All Rights Reserved.<br />Nội dung và hình ảnh trên website do con người sáng tạo, có thể được hỗ trợ bởi AI.</span>
        <span><a href="#lp-hero">↑ Lên đầu trang</a></span>
      </div>
    </div>
  </footer>

  ${floatingBarHtml}
  <div id="lpToast" class="lp-toast"></div>

  <script>
    const LP_META = ${JSON.stringify({
      id: lpInput.id || null,
      slug: lpInput.slug || '',
      title: lpInput.title || '',
      isPreview: !!opts.isPreview,
      apiBase,
      product: product ? {
        id: product.id,
        name: product.name,
        price: Number(product.sale_price || 0),
        img: product.main_img || seo.ogImage
      } : null,
      recordType: conv.showCart && !conv.showEmail ? 'order' : 'lead'
    })};

    function lpToast(msg) {
      const el = document.getElementById('lpToast');
      if (!el) return;
      el.textContent = msg;
      el.classList.add('show');
      clearTimeout(window._lpT);
      window._lpT = setTimeout(() => el.classList.remove('show'), 2800);
    }

    function lpUpdateCartBadge() {
      const b = document.getElementById('lpCartBadge');
      if (!b) return;
      try {
        const c = JSON.parse(localStorage.getItem('ulife_cart') || '[]');
        b.textContent = c.reduce((s, i) => s + (i.qty || 1), 0);
      } catch {}
    }
    lpUpdateCartBadge();

    function lpAddToCart(variantLabel) {
      if (!LP_META.product) return lpToast('Chưa gắn sản phẩm vào giỏ hàng.');
      try {
        const cart = JSON.parse(localStorage.getItem('ulife_cart') || '[]');
        const size = variantLabel || 'Tiêu chuẩn';
        const idx = cart.findIndex(x => x.id === LP_META.product.id && x.size === size);
        if (idx >= 0) cart[idx].qty += 1;
        else cart.push({
          id: LP_META.product.id,
          name: LP_META.product.name,
          price: LP_META.product.price,
          img: LP_META.product.img,
          color: 'Mặc định',
          size,
          qty: 1
        });
        localStorage.setItem('ulife_cart', JSON.stringify(cart));
        lpUpdateCartBadge();
        lpToast('Đã thêm "' + LP_META.product.name + '" vào giỏ hàng Ulife!');
      } catch {
        lpToast('Không thể lưu giỏ hàng.');
      }
    }

    function lpSelectPackage(pkgName) {
      const sel = document.getElementById('lpPackageSelect');
      if (sel) {
        let matched = false;
        for (const opt of sel.options) {
          if (opt.value === pkgName) { sel.value = pkgName; matched = true; break; }
        }
        if (!matched) {
          const o = new Option(pkgName, pkgName, true, true);
          sel.add(o);
        }
      }
      const formSec = document.getElementById('lp-lead-form');
      if (formSec) formSec.scrollIntoView({ behavior: 'smooth' });
    }

    function lpTrackChannel(channel) {
      if (LP_META.isPreview || !LP_META.id) return;
      try {
        fetch(LP_META.apiBase + '/api/leads/public/track-channel', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ landing_page_id: LP_META.id, channel })
        });
      } catch {}
    }

    // Pricing tabs filter
    document.querySelectorAll('.lp-tab').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.lp-tab').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const tab = btn.dataset.tab;
        document.querySelectorAll('.lp-pkg-card').forEach(card => {
          card.style.display = (tab === 'ALL' || card.dataset.pkgTab === tab) ? '' : 'none';
        });
      });
    });

    // Lead / Order Form submission with UTM capture
    const form = document.getElementById('lpLeadForm');
    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (LP_META.isPreview) {
          const m = document.getElementById('lpFormMsg');
          m.className = 'lp-form-msg ok';
          m.textContent = '[Chế độ xem trước] Form hoạt động bình thường! Khi xuất bản sẽ lưu trực tiếp vào CRM.';
          return;
        }
        const fd = new FormData(form);
        const qs = new URLSearchParams(window.location.search);
        const payload = {
          record_type: LP_META.recordType,
          customer_name: fd.get('customer_name') || '',
          customer_phone: fd.get('customer_phone') || '',
          customer_email: fd.get('customer_email') || '',
          branch: fd.get('branch') || '',
          selected_package: fd.get('selected_package') || '',
          preferred_date: fd.get('preferred_date') || '',
          note: fd.get('note') || '',
          channel: 'landing_form',
          landing_page_id: LP_META.id,
          landing_page_slug: LP_META.slug,
          product_id: LP_META.product ? LP_META.product.id : '',
          product_name: LP_META.product ? LP_META.product.name : LP_META.title,
          total_amount: LP_META.product ? LP_META.product.price : 0,
          utm_source: qs.get('utm_source') || '',
          utm_medium: qs.get('utm_medium') || '',
          utm_campaign: qs.get('utm_campaign') || '',
          referrer_url: document.referrer || window.location.href
        };
        const btn = document.getElementById('lpSubmitBtn');
        const msg = document.getElementById('lpFormMsg');
        btn.disabled = true;
        msg.textContent = 'Đang gửi yêu cầu...';
        msg.className = 'lp-form-msg';
        try {
          const res = await fetch(LP_META.apiBase + '/api/leads/public/submit', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Có lỗi xảy ra.');
          msg.className = 'lp-form-msg ok';
          msg.textContent = data.message || 'Gửi yêu cầu thành công!';
          form.reset();
        } catch (err) {
          msg.className = 'lp-form-msg err';
          msg.textContent = err.message;
        } finally {
          btn.disabled = false;
        }
      });
    }
  </script>
</body>
</html>`;
}

module.exports = { renderLandingPageHtml };
