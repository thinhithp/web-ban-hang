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

  // Serve existing Ulife Storefront HTML pages with dynamic CMS bootstrap bridge injected!
  const storefrontPages = [
    'index.html', 'category.html', 'product.html', 'blog.html',
    'gallery.html', 'cart.html', 'news.html', 'stores.html', 'tracking.html'
  ];

  // Compute short asset hash at startup so Cloudflare & mobile browsers immediately fetch updated CSS/JS after deploy
  const assetHash = crypto.createHash('md5');
  for (const rel of ['styles/tokens.css', 'styles/global.css', 'scripts/layout.js']) {
    const p = path.join(ROOT_DIR, rel);
    if (fs.existsSync(p)) assetHash.update(fs.readFileSync(p));
  }
  const assetVer = assetHash.digest('hex').slice(0, 8);

  function serveStorefrontHtml(fileName, res) {
    const filePath = path.join(ROOT_DIR, fileName);
    if (!fs.existsSync(filePath)) return res.status(404).send('Not found');
    let html = fs.readFileSync(filePath, 'utf8');
    // Inject live CMS data bridge right after scripts/data.js
    html = html.replace(
      /(<script\s+src="scripts\/data\.js"><\/script>)/i,
      '$1\n  <script src="/api/public/bootstrap.js"></script>'
    );
    // Auto cache-bust core CSS/JS for Cloudflare & mobile browsers
    html = html
      .replace(/href="styles\/(tokens|global)\.css"/gi, `href="styles/$1.css?v=${assetVer}"`)
      .replace(/src="scripts\/layout\.js"/gi, `src="scripts/layout.js?v=${assetVer}"`);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=30, must-revalidate');
    res.send(html);
  }

  app.get('/', (_req, res) => serveStorefrontHtml('index.html', res));
  for (const page of storefrontPages) {
    app.get(`/${page}`, (_req, res) => serveStorefrontHtml(page, res));
  }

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
