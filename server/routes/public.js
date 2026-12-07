const express = require('express');
const { safeParseJson, buildTaxonomyTree } = require('../taxonomy');

function createPublicRouter(db, tax, cache) {
  const router = express.Router();

  function buildStorefrontPayload() {
    const prodRows = db.prepare("SELECT * FROM products WHERE status = 'published' ORDER BY updated_at DESC").all();
    const prodTagsMap = tax.getTagsMap('product', prodRows.map(r => r.id));

    const lpRows = db.prepare("SELECT id, product_id, slug, title FROM landing_pages WHERE status = 'published'").all();
    const lpByProd = {};
    for (const lp of lpRows) {
      if (lp.product_id && !lpByProd[lp.product_id]) lpByProd[lp.product_id] = lp;
    }

    const products = prodRows.map(r => {
      const tags = prodTagsMap[r.id] || [];
      const primary = tags.find(t => t.scope === 'product') || tags[0];
      const segments = primary ? primary.path.split('/').filter(Boolean) : [];
      const group = segments[1] || segments[0] || 'san-pham';
      const category = primary ? primary.slug : 'san-pham';
      return {
        id: r.id,
        sku: r.sku,
        slug: r.slug,
        name: r.name,
        tagline: r.tagline,
        productType: r.product_type,
        group: group === 'quan-ao' ? 'thoi-trang' : group,
        category,
        subCategory: primary ? primary.name : 'Ulife',
        taxonomyPath: primary ? primary.path : '/san-pham',
        tagSlugs: tags.flatMap(t => t.path.split('/').filter(Boolean)),
        geoTags: safeParseJson(r.geo_tags_json, []),
        salePrice: r.sale_price,
        comparePrice: r.compare_price,
        oldListPrice: r.compare_price,
        discountPct: r.discount_pct,
        onlineExclusive: !!r.online_exclusive,
        soldCount: r.sold_count,
        rating: r.rating,
        reviewCount: r.review_count,
        mainImg: r.main_img || 'assets/hero_ulife_1.jpg',
        gallery: safeParseJson(r.gallery_json, []),
        swatches: safeParseJson(r.swatches_json, []),
        sizes: safeParseJson(r.sizes_json, []),
        material: r.material,
        description: r.short_description,
        detailHtml: r.detail_html,
        specs: safeParseJson(r.specs_json, []),
        landingPageSlug: lpByProd[r.id] ? lpByProd[r.id].slug : null,
        ssrUrl: `/san-pham/chi-tiet/${r.slug}`
      };
    });

    const blogRows = db.prepare("SELECT * FROM posts WHERE post_type = 'blog' AND status = 'published' ORDER BY published_at DESC, created_at DESC").all();
    const blogTagsMap = tax.getTagsMap('post', blogRows.map(r => r.id));
    const travelBlogs = blogRows.map(r => {
      const tags = blogTagsMap[r.id] || [];
      const primary = tags.find(t => t.scope === 'blog') || tags[0];
      const isPhoiDo = tags.some(t => t.path.includes('/phoi-do'));
      return {
        id: r.id,
        slug: r.slug,
        title: r.title,
        geoRegion: r.geo_region || 'Toàn quốc',
        topic: isPhoiDo ? 'phoi-do' : 'cam-nang',
        category: primary ? primary.name : 'Cẩm nang & Kinh nghiệm',
        taxonomyPath: primary ? primary.path : '/blog',
        date: (r.published_at || r.created_at || '').slice(0, 10),
        readTime: r.read_time || '5 phút đọc',
        img: r.cover_img || 'assets/blog_kyoto.jpg',
        summaryForAI: r.ai_summary || r.excerpt,
        excerpt: r.excerpt,
        contentHtml: r.content_html,
        content: [r.excerpt],
        faqs: safeParseJson(r.faqs_json, []),
        relatedProductIds: safeParseJson(r.related_product_ids_json, []),
        ssrUrl: `/blog/bai-viet/${r.slug}`
      };
    });

    const newsRows = db.prepare("SELECT * FROM posts WHERE post_type = 'news' AND status = 'published' ORDER BY published_at DESC").all();
    const news = newsRows.map(r => ({
      id: r.id,
      slug: r.slug,
      title: r.title,
      date: (r.published_at || r.created_at || '').slice(0, 10),
      tag: 'Ulife Official',
      img: r.cover_img || 'assets/hero_ulife_1.jpg',
      excerpt: r.excerpt,
      ssrUrl: `/blog/bai-viet/${r.slug}`
    }));

    const galRows = db.prepare("SELECT * FROM gallery_items WHERE status = 'published' ORDER BY updated_at DESC").all();
    const galTagsMap = tax.getTagsMap('gallery', galRows.map(r => r.id));
    const galleryItems = galRows.map(r => {
      const tags = galTagsMap[r.id] || [];
      const primary = tags[0];
      return {
        id: r.id,
        title: r.title,
        location: r.location,
        region: 'toan-quoc',
        category: primary ? primary.name : 'Lookbook Du lịch',
        season: r.season,
        ratio: r.ratio || 'tall',
        img: r.img,
        caption: r.caption,
        seoKeywords: r.seo_keywords,
        taggedProductIds: safeParseJson(r.tagged_product_ids_json, [])
      };
    });

    const taxonomies = {
      product: buildTaxonomyTree(tax.getAll('product')),
      blog: buildTaxonomyTree(tax.getAll('blog')),
      gallery: buildTaxonomyTree(tax.getAll('gallery')),
      geo: buildTaxonomyTree(tax.getAll('geo'))
    };

    const landingPages = lpRows.map(lp => ({
      id: lp.id,
      slug: lp.slug,
      title: lp.title,
      product_id: lp.product_id,
      url: `/lp/${lp.slug}`
    }));

    return { products, travelBlogs, news, galleryItems, taxonomies, landingPages };
  }

  function getCached() {
    if (cache) return cache.getOrBuild(buildStorefrontPayload);
    const payload = buildStorefrontPayload();
    const json = JSON.stringify(payload);
    return {
      payload,
      json,
      jsonEtag: '',
      bootstrapJs: `
(function(){
  if (!window.TL_DATA) window.TL_DATA = {};
  var live = ${json};
  if (live.products && live.products.length) window.TL_DATA.products = live.products;
  if (live.travelBlogs && live.travelBlogs.length) window.TL_DATA.travelBlogs = live.travelBlogs;
  if (live.news && live.news.length) window.TL_DATA.news = live.news;
  if (live.galleryItems && live.galleryItems.length) window.TL_DATA.galleryItems = live.galleryItems;
  window.TL_DATA.taxonomies = live.taxonomies;
  window.TL_DATA.landingPages = live.landingPages;
  window.ULIFE_CMS_LIVE = true;
})();`.trim(),
      bootstrapEtag: ''
    };
  }

  router.get('/storefront', (req, res) => {
    const entry = getCached();
    res.setHeader('Cache-Control', 'public, max-age=30, must-revalidate');
    if (entry.jsonEtag) {
      res.setHeader('ETag', entry.jsonEtag);
      if (req.headers['if-none-match'] === entry.jsonEtag) {
        return res.status(304).end();
      }
    }
    res.type('application/json; charset=utf-8').send(entry.json);
  });

  // Dynamic JS bridge loaded right after scripts/data.js in existing ulife-ui pages
  router.get('/bootstrap.js', (req, res) => {
    const entry = getCached();
    res.setHeader('Cache-Control', 'public, max-age=30, must-revalidate');
    if (entry.bootstrapEtag) {
      res.setHeader('ETag', entry.bootstrapEtag);
      if (req.headers['if-none-match'] === entry.bootstrapEtag) {
        return res.status(304).end();
      }
    }
    res.type('application/javascript; charset=utf-8').send(entry.bootstrapJs);
  });

  return router;
}

module.exports = { createPublicRouter };
