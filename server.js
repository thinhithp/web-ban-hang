const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { loadEnv } = require('./server/env');
loadEnv(__dirname);

const express = require('express');
const { initDatabase, ROOT_DIR, UPLOADS_DIR, EXPORTS_DIR } = require('./server/db');
const { createAuthMiddleware } = require('./server/auth');
const { createTaxonomyService } = require('./server/taxonomy');
const { securityHeaders } = require('./server/security');
const { createStorefrontCache } = require('./server/cache');
const { createDriveStorage } = require('./server/drive-storage');
const { createAuthRouter } = require('./server/routes/auth');
const { createUsersRouter } = require('./server/routes/users');
const { createTaxonomyRouter } = require('./server/routes/taxonomy');
const { createProductsRouter } = require('./server/routes/products');
const { createPostsRouter } = require('./server/routes/posts');
const { createMediaRouter } = require('./server/routes/media');
const { createLandingPagesRouter, serializeLandingPage } = require('./server/routes/landing-pages');
const { createLeadsRouter } = require('./server/routes/leads');
const { createPublicRouter } = require('./server/routes/public');
const { renderLandingPageHtml } = require('./server/ssr/landing-renderer');
const {
  renderProductCategoryPage,
  renderProductDetailPage,
  renderBlogCategoryPage,
  renderBlogArticlePage
} = require('./server/ssr/catalog-renderer');
const { buildSitemapXml, buildLlmsTxt, getSiteSettings } = require('./server/ssr/seo');

function createApp(customDbPath, options = {}) {
  const db = initDatabase(customDbPath);
  const auth = createAuthMiddleware(db);
  const tax = createTaxonomyService(db);
  const cache = createStorefrontCache();
  const drive = options.drive !== undefined ? options.drive : createDriveStorage();

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  // Lightweight Healthcheck for Docker, CI/CD & Uptime Kuma
  app.get('/api/health', (_req, res) => {
    try {
      db.prepare('SELECT 1').get();
      res.json({
        ok: true,
        status: 'healthy',
        service: 'ulife-cms',
        storage: drive ? drive.getStatus().driver : 'local',
        uptimeSec: Math.floor(process.uptime())
      });
    } catch (err) {
      res.status(503).json({ ok: false, status: 'unhealthy', error: err.message });
    }
  });

  // Static media & exports
  app.use('/uploads', express.static(UPLOADS_DIR, { maxAge: '1d' }));
  app.use('/exports', express.static(EXPORTS_DIR));
  app.use('/assets', express.static(path.join(ROOT_DIR, 'assets'), { maxAge: '1d' }));
  app.use('/styles', express.static(path.join(ROOT_DIR, 'styles'), { maxAge: '1d' }));
  app.use('/scripts', express.static(path.join(ROOT_DIR, 'scripts'), { maxAge: '1d' }));

  // Public Google Drive media streaming proxy (zero server disk usage + immutable CDN/browser caching)
  app.get('/media/drive/:fileId', async (req, res) => {
    const fileId = String(req.params.fileId || '').trim();
    if (!/^[A-Za-z0-9_-]{10,120}$/.test(fileId)) {
      return res.status(400).send('Invalid file ID');
    }
    if (!drive || !drive.isEnabled()) {
      return res.status(503).send('Google Drive storage is not enabled');
    }
    const weakEtag = `"gd-${fileId}"`;
    if (req.headers['if-none-match'] === weakEtag) {
      return res.status(304).end();
    }
    try {
      const file = await drive.downloadStream(fileId);
      if (!file) return res.status(404).send('Not found');
      res.setHeader('Content-Type', file.contentType);
      if (file.contentLength) res.setHeader('Content-Length', file.contentLength);
      res.setHeader('ETag', weakEtag);
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      file.stream.on('error', () => {
        if (!res.headersSent) res.status(502).end();
        else res.end();
      });
      file.stream.pipe(res);
    } catch (err) {
      if (!res.headersSent) res.status(502).send('Could not stream file from Google Drive');
    }
  });

  // Admin CMS Portal static files
  app.use('/admin', express.static(path.join(ROOT_DIR, 'admin')));
  app.get('/admin', (_req, res) => {
    res.sendFile(path.join(ROOT_DIR, 'admin', 'index.html'));
  });

  // REST API routes
  app.use('/api/auth', createAuthRouter(db, auth, cache));
  app.use('/api/admin', createUsersRouter(db, auth, drive));
  app.use('/api/taxonomies', createTaxonomyRouter(db, auth, tax, cache));
  app.use('/api/products', createProductsRouter(db, auth, tax, cache));
  app.use('/api/posts', createPostsRouter(db, auth, tax, cache));
  app.use('/api/media', createMediaRouter(db, auth, tax, cache, drive));
  app.use('/api/landing-pages', createLandingPagesRouter(db, auth, tax, renderLandingPageHtml, cache, drive));
  app.use('/api/leads', createLeadsRouter(db, auth));
  app.use('/api/public', createPublicRouter(db, tax, cache));

  // SEO & GEO Discovery Endpoints
  app.get('/sitemap.xml', (req, res) => {
    const settings = getSiteSettings(db);
    const siteUrl = settings.siteUrl || `${req.protocol}://${req.get('host')}`;
    res.type('application/xml; charset=utf-8').send(buildSitemapXml(db, siteUrl));
  });

  app.get('/robots.txt', (req, res) => {
    const settings = getSiteSettings(db);
    const siteUrl = (settings.siteUrl || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
    res.type('text/plain; charset=utf-8').send(
      `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/admin\n\nSitemap: ${siteUrl}/sitemap.xml\n`
    );
  });

  app.get('/llms.txt', (req, res) => {
    const settings = getSiteSettings(db);
    const siteUrl = settings.siteUrl || `${req.protocol}://${req.get('host')}`;
    res.type('text/plain; charset=utf-8').send(buildLlmsTxt(db, siteUrl));
  });

  // SSR Landing Pages: /lp/:slug
  app.get('/lp/:slug', (req, res) => {
    const slug = String(req.params.slug || '').trim();
    const row = db.prepare('SELECT * FROM landing_pages WHERE slug = ?').get(slug);
    if (!row) return res.status(404).send('<h1>404 — Không tìm thấy Landing Page</h1><a href="/">Về trang chủ Ulife.vn</a>');

    // Allow previewing draft if logged-in admin, otherwise require published
    const user = auth.extractUser(req);
    if (row.status !== 'published' && !user) {
      return res.status(404).send('<h1>Landing Page chưa được xuất bản</h1>');
    }

    if (row.status === 'published') {
      db.prepare('UPDATE landing_pages SET view_count = view_count + 1 WHERE id = ?').run(row.id);
    }
    const product = row.product_id ? db.prepare('SELECT * FROM products WHERE id = ?').get(row.product_id) : null;
    const html = renderLandingPageHtml(db, serializeLandingPage(row), product);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', row.status === 'published' ? 'public, max-age=30, stale-while-revalidate=60' : 'no-store');
    res.send(html);
  });

  // SSR Product Detail & Hierarchical Category Routes (/san-pham/...)
  app.get('/san-pham/chi-tiet/:slug', (req, res) => {
    const html = renderProductDetailPage(db, tax, req.params.slug);
    if (!html) return res.status(404).send('<h1>404 — Không tìm thấy sản phẩm</h1><a href="/san-pham">Xem tất cả sản phẩm</a>');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
    res.send(html);
  });

  app.get(['/san-pham', '/san-pham/*'], (req, res) => {
    const subPath = req.params[0] || '';
    const html = renderProductCategoryPage(db, tax, subPath);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
    res.send(html);
  });

  // SSR Blog Article & Hierarchical Blog Category Routes (/blog/...)
  app.get('/blog/bai-viet/:slug', (req, res) => {
    const html = renderBlogArticlePage(db, tax, req.params.slug);
    if (!html) return res.status(404).send('<h1>404 — Không tìm thấy bài viết</h1><a href="/blog">Xem tất cả Blog</a>');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
    res.send(html);
  });

  app.get(['/blog', '/blog/*'], (req, res) => {
    const subPath = req.params[0] || '';
    const html = renderBlogCategoryPage(db, tax, subPath);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
    res.send(html);
  });

  // Compute short asset hash at startup so Cloudflare & mobile browsers immediately fetch updated CSS/JS after deploy
  const assetHash = crypto.createHash('md5');
  for (const rel of ['styles/tokens.css', 'styles/global.css', 'scripts/layout.js']) {
    const p = path.join(ROOT_DIR, rel);
    if (fs.existsSync(p)) assetHash.update(fs.readFileSync(p));
  }
  const assetVer = assetHash.digest('hex').slice(0, 8);

  function serveStorefrontHtml(fileName, req, res, canonicalPath = '/') {
    const filePath = path.join(ROOT_DIR, fileName);
    if (!fs.existsSync(filePath)) return res.status(404).send('Not found');
    const settings = getSiteSettings(db);
    const siteUrl = (settings.siteUrl || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
    let html = fs.readFileSync(filePath, 'utf8');
    // Inject live CMS data bridge right after scripts/data.js
    html = html.replace(
      /(<script\s+src="\/?scripts\/data\.js"><\/script>)/i,
      '<script src="/scripts/data.js"></script>\n  <script src="/api/public/bootstrap.js"></script>'
    );
    // Normalize relative assets to root-absolute + auto cache-bust CSS/JS
    html = html
      .replace(/href="\/?styles\/(tokens|global)\.css"/gi, `href="/styles/$1.css?v=${assetVer}"`)
      .replace(/src="\/?scripts\/layout\.js"/gi, `src="/scripts/layout.js?v=${assetVer}"`)
      .replace(/src="assets\//gi, 'src="/assets/');
    if (!/<link[^>]+rel=["']canonical["']/i.test(html)) {
      const canonicalTag = `  <link rel="canonical" href="${siteUrl}${canonicalPath}" />\n`;
      html = html.replace(/<\/head>/i, `${canonicalTag}</head>`);
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=30, must-revalidate');
    res.send(html);
  }

  // Clean SEO-friendly Storefront Routes (zero .html in URLs!)
  app.get('/', (req, res) => serveStorefrontHtml('index.html', req, res, '/'));
  app.get('/uu-dai-online', (req, res) => serveStorefrontHtml('category.html', req, res, '/uu-dai-online'));
  app.get('/tim-kiem', (req, res) => serveStorefrontHtml('category.html', req, res, '/tim-kiem'));
  app.get('/anh-dep', (req, res) => serveStorefrontHtml('gallery.html', req, res, '/anh-dep'));
  app.get('/gio-hang', (req, res) => serveStorefrontHtml('cart.html', req, res, '/gio-hang'));
  app.get('/tin-tuc', (req, res) => serveStorefrontHtml('news.html', req, res, '/tin-tuc'));
  app.get('/cua-hang', (req, res) => serveStorefrontHtml('stores.html', req, res, '/cua-hang'));
  app.get('/tra-cuu-don-hang', (req, res) => serveStorefrontHtml('tracking.html', req, res, '/tra-cuu-don-hang'));

  // Legacy .html URLs -> 301 Permanent SEO Redirects to clean canonical URLs
  const LEGACY_CAT_MAP = {
    'thoi-trang': '/san-pham/quan-ao',
    'quan-ao': '/san-pham/quan-ao',
    'my-pham': '/san-pham/my-pham',
    'gia-dung': '/san-pham/gia-dung',
    'suc-khoe': '/san-pham/gia-dung/suc-khoe',
    'tour-du-lich': '/san-pham/tour-du-lich',
    'tour-trong-nuoc': '/san-pham/tour-du-lich/tour-trong-nuoc',
    'tour-nuoc-ngoai': '/san-pham/tour-du-lich/tour-nuoc-ngoai',
    'giao-duc': '/san-pham/giao-duc'
  };

  app.get('/index.html', (_req, res) => res.redirect(301, '/'));
  app.get('/gallery.html', (_req, res) => res.redirect(301, '/anh-dep'));
  app.get('/cart.html', (_req, res) => res.redirect(301, '/gio-hang'));
  app.get('/news.html', (_req, res) => res.redirect(301, '/tin-tuc'));
  app.get('/stores.html', (_req, res) => res.redirect(301, '/cua-hang'));
  app.get('/tracking.html', (_req, res) => res.redirect(301, '/tra-cuu-don-hang'));

  app.get('/category.html', (req, res) => {
    const q = String(req.query.q || '').trim();
    if (q) return res.redirect(301, `/tim-kiem?q=${encodeURIComponent(q)}`);
    if (req.query.online) return res.redirect(301, '/uu-dai-online');
    const cat = String(req.query.cat || '').trim().toLowerCase();
    if (cat) {
      if (LEGACY_CAT_MAP[cat]) return res.redirect(301, LEGACY_CAT_MAP[cat]);
      const taxNode = tax.getBySlug('product', cat);
      if (taxNode && taxNode.path) return res.redirect(301, taxNode.path);
    }
    return res.redirect(301, '/san-pham');
  });

  app.get('/product.html', (req, res) => {
    const id = String(req.query.id || '').trim();
    if (id) {
      const prod = db.prepare('SELECT slug FROM products WHERE id = ? OR slug = ? LIMIT 1').get(id, id);
      if (prod && prod.slug) return res.redirect(301, `/san-pham/chi-tiet/${encodeURIComponent(prod.slug)}`);
    }
    return res.redirect(301, '/san-pham');
  });

  app.get('/blog.html', (req, res) => {
    const id = String(req.query.id || '').trim();
    if (id) {
      const post = db.prepare('SELECT slug FROM posts WHERE id = ? OR slug = ? LIMIT 1').get(id, id);
      if (post && post.slug) return res.redirect(301, `/blog/bai-viet/${encodeURIComponent(post.slug)}`);
    }
    const topic = String(req.query.topic || '').trim().toLowerCase();
    if (topic === 'phoi-do') return res.redirect(301, '/blog/phoi-do');
    if (topic === 'cam-nang') return res.redirect(301, '/blog/cam-nang');
    return res.redirect(301, '/blog');
  });

  return { app, db };
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3080);
  const { app } = createApp();
  app.listen(port, () => {
    console.log(`Ulife CMS & SSR Server running at http://localhost:${port}`);
    console.log(`  - Storefront: http://localhost:${port}/`);
    console.log(`  - Admin CMS:  http://localhost:${port}/admin`);
    console.log(`  - SSR LP #1:  http://localhost:${port}/lp/tour-nhat-ban-mua-la-do`);
    console.log(`  - SSR Tag 5L: http://localhost:${port}/san-pham/quan-ao/ao/ao-dai-tay/ao-dai-tay-nam`);
  });
}

module.exports = { createApp };
