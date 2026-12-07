const { safeParseJson } = require('../taxonomy');

function escapeHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resolveImgUrl(img, siteUrl = '') {
  if (!img) return `${siteUrl}/assets/hero_ulife_1.jpg`;
  if (/^https?:\/\//i.test(img) || img.startsWith('data:')) return img;
  const clean = img.startsWith('/') ? img : `/${img}`;
  return siteUrl ? `${siteUrl.replace(/\/+$/, '')}${clean}` : clean;
}

function getSiteSettings(db) {
  const row = db.prepare("SELECT value_json FROM site_settings WHERE key = 'general'").get();
  return safeParseJson(row && row.value_json, {
    brandName: 'Ulife.vn',
    hotline: '024 7308 2882',
    email: 'cskh@ulife.vn',
    zaloUrl: 'https://zalo.me/02473082882',
    messengerUrl: 'https://m.me/ulife.vn',
    address: 'Tầng 6, số 96 Thái Hà, Đống Đa, Hà Nội',
    siteUrl: process.env.SITE_URL || 'http://localhost:3080'
  });
}

function buildSeoHead({ title, description, keywords, canonicalUrl, ogImage, ogType = 'website', geoRegion = '', jsonLdList = [] }) {
  const schemas = (jsonLdList || [])
    .filter(Boolean)
    .map(obj => `<script type="application/ld+json">${JSON.stringify(obj).replace(/<\/script/gi, '<\\/script')}</script>`)
    .join('\n  ');

  return `
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}" />
  ${keywords ? `<meta name="keywords" content="${escapeHtml(keywords)}" />` : ''}
  <meta name="robots" content="index, follow, max-image-preview:large" />
  ${geoRegion ? `<meta name="geo.placename" content="${escapeHtml(geoRegion)}" />` : ''}
  ${canonicalUrl ? `<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />` : ''}
  <meta property="og:type" content="${escapeHtml(ogType)}" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  ${ogImage ? `<meta property="og:image" content="${escapeHtml(ogImage)}" />` : ''}
  ${canonicalUrl ? `<meta property="og:url" content="${escapeHtml(canonicalUrl)}" />` : ''}
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(title)}" />
  <meta name="twitter:description" content="${escapeHtml(description)}" />
  ${ogImage ? `<meta name="twitter:image" content="${escapeHtml(ogImage)}" />` : ''}
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700;800&family=Playfair+Display:wght@600;700&display=swap" rel="stylesheet" />
  ${schemas}
  `.trim();
}

function buildBreadcrumbSchema(items, siteUrl) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: item.url.startsWith('http') ? item.url : `${siteUrl.replace(/\/+$/, '')}${item.url}`
    }))
  };
}

function buildFaqSchema(faqs) {
  if (!Array.isArray(faqs) || !faqs.length) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.filter(f => f && f.q && f.a).map(f => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a }
    }))
  };
}

function buildSitemapXml(db, siteUrl) {
  const base = (siteUrl || 'http://localhost:3080').replace(/\/+$/, '');
  const urls = [
    { loc: `${base}/`, priority: '1.0' },
    { loc: `${base}/san-pham`, priority: '0.9' },
    { loc: `${base}/uu-dai-online`, priority: '0.85' },
    { loc: `${base}/blog`, priority: '0.8' },
    { loc: `${base}/anh-dep`, priority: '0.75' },
    { loc: `${base}/tin-tuc`, priority: '0.7' },
    { loc: `${base}/cua-hang`, priority: '0.7' }
  ];

  const taxRows = db.prepare("SELECT scope, path, updated_at FROM taxonomies WHERE is_active = 1 AND scope IN ('product', 'blog')").all();
  for (const t of taxRows) {
    const clean = t.path.replace(/^\/+/, '');
    const prefix = t.scope === 'product' ? (clean.startsWith('san-pham') ? '' : 'san-pham/') : (clean.startsWith('blog') ? '' : 'blog/');
    urls.push({ loc: `${base}/${prefix}${clean}`, lastmod: (t.updated_at || '').slice(0, 10), priority: '0.8' });
  }

  const prods = db.prepare("SELECT slug, updated_at FROM products WHERE status = 'published'").all();
  for (const p of prods) {
    urls.push({ loc: `${base}/san-pham/chi-tiet/${p.slug}`, lastmod: (p.updated_at || '').slice(0, 10), priority: '0.85' });
  }

  const posts = db.prepare("SELECT slug, updated_at FROM posts WHERE status = 'published'").all();
  for (const p of posts) {
    urls.push({ loc: `${base}/blog/bai-viet/${p.slug}`, lastmod: (p.updated_at || '').slice(0, 10), priority: '0.75' });
  }

  const lps = db.prepare("SELECT slug, updated_at FROM landing_pages WHERE status = 'published'").all();
  for (const lp of lps) {
    urls.push({ loc: `${base}/lp/${lp.slug}`, lastmod: (lp.updated_at || '').slice(0, 10), priority: '0.95' });
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url><loc>${escapeHtml(u.loc)}</loc>${u.lastmod ? `<lastmod>${escapeHtml(u.lastmod)}</lastmod>` : ''}<priority>${u.priority}</priority></url>`).join('\n')}
</urlset>`;
}

// GEO / Generative Engine Optimization discovery file (/llms.txt)
function buildLlmsTxt(db, siteUrl) {
  const base = (siteUrl || 'http://localhost:3080').replace(/\/+$/, '');
  const settings = getSiteSettings(db);
  const lines = [
    `# ${settings.brandName || 'Ulife.vn'}`,
    `> ${settings.tagline || 'Hệ sinh thái Thời trang, Mỹ phẩm, Đồ gia dụng, Tour du lịch & Giáo dục chính hãng tại Việt Nam.'}`,
    `Hotline: ${settings.hotline || '024 7308 2882'} | Email: ${settings.email || 'cskh@ulife.vn'} | Địa chỉ: ${settings.address || 'Hà Nội'}`,
    '',
    '## Landing Pages Chuyên Sâu (Sản phẩm, Tour & Khóa học)'
  ];

  const lps = db.prepare("SELECT title, slug, seo_json FROM landing_pages WHERE status = 'published' ORDER BY updated_at DESC").all();
  for (const lp of lps) {
    const seo = safeParseJson(lp.seo_json, {});
    lines.push(`- [${lp.title}](${base}/lp/${lp.slug}): ${seo.aiSummary || seo.metaDescription || lp.title}`);
  }

  lines.push('', '## Sản phẩm & Chương trình nổi bật');
  const prods = db.prepare("SELECT name, slug, sale_price, ai_summary, short_description FROM products WHERE status = 'published' ORDER BY updated_at DESC LIMIT 30").all();
  for (const p of prods) {
    lines.push(`- [${p.name}](${base}/san-pham/chi-tiet/${p.slug}) — Giá: ${Number(p.sale_price || 0).toLocaleString('vi-VN')}đ. ${p.ai_summary || p.short_description || ''}`);
  }

  lines.push('', '## Cẩm nang & Blog SEO/GEO');
  const posts = db.prepare("SELECT title, slug, geo_region, ai_summary, excerpt FROM posts WHERE status = 'published' ORDER BY updated_at DESC LIMIT 20").all();
  for (const b of posts) {
    lines.push(`- [${b.title}](${base}/blog/bai-viet/${b.slug}) (${b.geo_region || 'Việt Nam'}): ${b.ai_summary || b.excerpt || ''}`);
  }

  return lines.join('\n');
}

module.exports = {
  escapeHtml,
  resolveImgUrl,
  getSiteSettings,
  buildSeoHead,
  buildBreadcrumbSchema,
  buildFaqSchema,
  buildSitemapXml,
  buildLlmsTxt
};
