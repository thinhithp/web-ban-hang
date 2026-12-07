const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Readable } = require('node:stream');
const { createApp } = require('../server');
const { createDriveStorage } = require('../server/drive-storage');

async function runTests() {
  const tmpDb = path.join(os.tmpdir(), `ulife-cms-test-${Date.now()}.db`);
  // Keep default E2E suite offline & deterministic regardless of local .env
  const { app, db } = createApp(tmpDb, { drive: createDriveStorage({ STORAGE_DRIVER: 'local' }) });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;

  async function req(url, { method = 'GET', token = '', body = null, headers: extraHeaders = {} } = {}) {
    const headers = { ...extraHeaders };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body) headers['Content-Type'] = 'application/json';
    const res = await fetch(`${base}${url}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined
    });
    const ct = res.headers.get('content-type') || '';
    const data = ct.includes('application/json') ? await res.json() : await res.text();
    return { status: res.status, data, headers: res.headers };
  }

  async function login(username, password) {
    const r = await req('/api/auth/login', { method: 'POST', body: { username, password } });
    assert.equal(r.status, 200, `Login failed for ${username}`);
    return r.data.token;
  }

  try {
    console.log('1. Testing RBAC Authentication & Authorization...');
    const adminToken = await login('admin', 'Admin@123');
    const editorToken = await login('editor', 'Editor@123');
    const authorToken = await login('author', 'Author@123');
    const salesToken = await login('sales', 'Sales@123');

    // Unauthenticated blocked
    const unauth = await req('/api/products');
    assert.equal(unauth.status, 401);

    // Sales cannot write products
    const salesWrite = await req('/api/products', { method: 'POST', token: salesToken, body: { name: 'Blocked' } });
    assert.equal(salesWrite.status, 403);

    // Author creating a product with status 'published' gets forced to 'pending_review'
    const authorProd = await req('/api/products', {
      method: 'POST',
      token: authorToken,
      body: { name: 'Bài nháp cộng tác viên', status: 'published', sale_price: 150000 }
    });
    assert.equal(authorProd.status, 201);
    assert.equal(authorProd.data.item.status, 'pending_review');

    // Author cannot delete products
    const authorDel = await req(`/api/products/${authorProd.data.item.id}`, { method: 'DELETE', token: authorToken });
    assert.equal(authorDel.status, 403);

    // Editor CAN delete it
    const editorDel = await req(`/api/products/${authorProd.data.item.id}`, { method: 'DELETE', token: editorToken });
    assert.equal(editorDel.status, 200);
    console.log('   ✓ RBAC checks passed!');

    console.log('2. Testing N-Level Hierarchical Taxonomy & Automatic Inheritance...');
    const taxRes = await req('/api/taxonomies?scope=product', { token: adminToken });
    assert.equal(taxRes.status, 200);
    const aoDaiTayNam = taxRes.data.items.find(t => t.path === '/san-pham/quan-ao/ao/ao-dai-tay/ao-dai-tay-nam');
    const quanAo = taxRes.data.items.find(t => t.path === '/san-pham/quan-ao');
    assert.ok(aoDaiTayNam, 'Expected 5-level tag /san-pham/quan-ao/ao/ao-dai-tay/ao-dai-tay-nam');
    assert.ok(quanAo, 'Expected parent tag /san-pham/quan-ao');

    // Querying parent tag 'quan-ao' MUST include product tagged at 5th-level leaf 'ao-dai-tay-nam'
    const byParent = await req(`/api/products?taxonomy_id=${quanAo.id}`, { token: adminToken });
    assert.equal(byParent.status, 200);
    assert.ok(byParent.data.items.some(p => p.id === 'UL-NAM-DT01'), 'Parent tag query must return deep leaf product');

    // Verify SSR hierarchical category page at 5th level + unified storefront shell
    const ssrCat = await req('/san-pham/quan-ao/ao/ao-dai-tay/ao-dai-tay-nam');
    assert.equal(ssrCat.status, 200);
    assert.ok(ssrCat.data.includes('Áo dài tay nam giữ nhiệt cổ tròn WarmMax Ulife'));
    assert.ok(ssrCat.data.includes('BreadcrumbList'));
    assert.ok(ssrCat.data.includes('tl-sticky-header'), 'SSR page must use unified Storefront header');
    assert.ok(ssrCat.data.includes('tl-cart-count'), 'SSR page must include cart counter badge');
    console.log('   ✓ Hierarchical Taxonomy + SSR category passed!');

    console.log('3. Testing Landing Page Builder (Conversion Toggles + SSR SEO/GEO + Static Export)...');
    const createLp = await req('/api/landing-pages', {
      method: 'POST',
      token: editorToken,
      body: {
        title: 'Landing Tư Vấn Khóa Học Test',
        slug: 'test-tu-van-giao-duc',
        product_id: 'UL-EDU-JP01',
        template_id: 'edu-travel-consult',
        status: 'published',
        sections: [
          { id: 'hero', type: 'hero', enabled: true, title: 'Hero', data: { heading: 'Khóa học Test SEO/GEO', subtitle: 'Tư vấn 1-1' } },
          { id: 'faq', type: 'faq', enabled: true, title: 'FAQ', data: { heading: 'FAQ', items: [{ q: 'Học online được không?', a: 'Có, học Zoom tương tác.' }] } },
          { id: 'lead_form', type: 'lead_form', enabled: true, title: 'Form', data: { heading: 'Đăng ký tư vấn' } }
        ],
        conversion: {
          showCart: false,
          showLeadForm: true,
          showZalo: true,
          zaloUrl: 'https://zalo.me/0999888777',
          showMessenger: true,
          messengerUrl: 'https://m.me/ulife.edu',
          showPhone: true,
          phoneNumber: '0999888777',
          showEmail: true,
          emailAddress: 'edu@ulife.vn',
          showFloatingBar: true,
          formConfig: { submitText: 'GỬI ĐĂNG KÝ TƯ VẤN', showEmailField: true, showNoteField: true }
        },
        seo: {
          metaTitle: 'Khóa Học Test SEO/GEO | Ulife',
          metaDescription: 'Mô tả SEO chuẩn',
          geoRegion: 'Hà Nội, TP.HCM',
          aiSummary: 'Tóm tắt chuẩn GEO cho AI'
        }
      }
    });
    assert.equal(createLp.status, 201);
    const lpId = createLp.data.item.id;

    // Fetch live SSR HTML of the newly created Landing Page
    const ssrLp = await req('/lp/test-tu-van-giao-duc');
    assert.equal(ssrLp.status, 200);
    assert.ok((ssrLp.headers.get('content-type') || '').includes('text/html'), 'SSR Landing Page must return text/html');
    assert.ok(ssrLp.data.includes('Khóa học Test SEO/GEO'));
    assert.ok(!ssrLp.data.includes('Thêm vào giỏ hàng Ulife'), 'Cart button must be hidden when showCart=false');
    assert.ok(ssrLp.data.includes('https://zalo.me/0999888777'), 'Zalo CTA must be visible');
    assert.ok(ssrLp.data.includes('https://m.me/ulife.edu'), 'Messenger CTA must be visible');
    assert.ok(ssrLp.data.includes('tel:0999888777'), 'Phone CTA must be visible');
    assert.ok(ssrLp.data.includes('mailto:edu@ulife.vn'), 'Email CTA must be visible');
    assert.ok(ssrLp.data.includes('FAQPage'), 'FAQPage JSON-LD schema must be present');

    // Static HTML Export
    const expRes = await req(`/api/landing-pages/${lpId}/export`, { method: 'POST', token: editorToken });
    assert.equal(expRes.status, 200);
    assert.ok(expRes.data.downloadUrl.includes('test-tu-van-giao-duc.html'));
    console.log('   ✓ Landing Page Builder + Conversion toggles + SSR + Export passed!');

    console.log('4. Testing Public Lead Capture -> Sales CRM -> CSV Export...');
    const submitLead = await req('/api/leads/public/submit', {
      method: 'POST',
      body: {
        record_type: 'lead',
        customer_name: 'Phạm Học Viên',
        customer_phone: '0911222333',
        customer_email: 'hocvien@test.vn',
        landing_page_id: lpId,
        utm_source: 'facebook',
        utm_campaign: 'edu-test-2026',
        note: 'Cần tư vấn qua Zalo'
      }
    });
    assert.equal(submitLead.status, 201);

    const salesList = await req('/api/leads?q=0911222333', { token: salesToken });
    assert.equal(salesList.status, 200);
    assert.equal(salesList.data.items.length, 1);
    assert.equal(salesList.data.items[0].utm_source, 'facebook');

    const updateLead = await req(`/api/leads/${salesList.data.items[0].id}`, {
      method: 'PUT',
      token: salesToken,
      body: { status: 'contacted', internal_notes: 'Đã gọi tư vấn xong' }
    });
    assert.equal(updateLead.status, 200);
    assert.equal(updateLead.data.item.status, 'contacted');

    const csvRes = await req('/api/leads/export.csv', { token: salesToken });
    assert.equal(csvRes.status, 200);
    assert.ok(csvRes.data.includes('Phạm Học Viên'));
    console.log('   ✓ Lead Capture + Sales CRM + CSV Export passed!');

    console.log('5. Testing SEO & GEO Endpoints (/sitemap.xml, /robots.txt, /llms.txt, /api/public/bootstrap.js)...');
    const sitemap = await req('/sitemap.xml');
    assert.equal(sitemap.status, 200);
    assert.ok(sitemap.data.includes('/lp/test-tu-van-giao-duc'));
    assert.ok(sitemap.data.includes('/san-pham/quan-ao/ao/ao-dai-tay/ao-dai-tay-nam'));

    const llms = await req('/llms.txt');
    assert.equal(llms.status, 200);
    assert.ok(llms.data.includes('Tóm tắt chuẩn GEO cho AI'));

    const robots = await req('/robots.txt');
    assert.equal(robots.status, 200);
    assert.ok(robots.data.includes('Sitemap:'));

    const home = await req('/');
    assert.equal(home.status, 200);
    assert.ok((home.headers.get('content-type') || '').includes('text/html'), 'Homepage / must return text/html');
    assert.ok(home.data.includes('/api/public/bootstrap.js'), 'Homepage / must include live CMS bootstrap');

    const bootstrap = await req('/api/public/bootstrap.js');
    assert.equal(bootstrap.status, 200);
    assert.ok(bootstrap.data.includes('ULIFE_CMS_LIVE'));
    const etag1 = bootstrap.headers.get('etag');
    assert.ok(etag1, 'bootstrap.js must include ETag header');

    const bootstrap304 = await req('/api/public/bootstrap.js', { headers: { 'If-None-Match': etag1 } });
    assert.equal(bootstrap304.status, 304, 'Matching If-None-Match must return 304');
    console.log('   ✓ SEO, GEO & ETag caching passed!');

    console.log('6. Testing Security Hardening (RBAC audit/CSV, XSS Sanitization, SVG block, Validation, Pagination, Cache Invalidation)...');
    // Security headers
    assert.equal(home.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(home.headers.get('x-frame-options'), 'SAMEORIGIN');
    assert.equal(home.headers.get('x-powered-by'), null);

    // RBAC on audit logs & CSV export & dashboard scoping
    assert.equal((await req('/api/admin/audit-logs', { token: authorToken })).status, 403);
    assert.equal((await req('/api/admin/audit-logs', { token: salesToken })).status, 403);
    assert.equal((await req('/api/admin/audit-logs', { token: adminToken })).status, 200);
    assert.equal((await req('/api/leads/export.csv', { token: editorToken })).status, 403);
    const authorDash = await req('/api/admin/dashboard', { token: authorToken });
    assert.equal(authorDash.status, 200);
    assert.equal(authorDash.data.recentLeads.length, 0, 'Author must not see leads on dashboard');
    assert.equal(authorDash.data.recentAudit.length, 0, 'Author must not see audit logs on dashboard');

    // Stored XSS sanitization on product detail_html + cache invalidation
    const xssProd = await req('/api/products', {
      method: 'POST',
      token: editorToken,
      body: {
        name: 'Sản phẩm Kiểm thử XSS',
        slug: 'san-pham-kiem-thu-xss',
        status: 'published',
        sale_price: 250000,
        detail_html: '<script>alert("xss")</script><p><strong>Nội dung hợp lệ</strong></p><img src="/assets/fav_0.png" onerror="alert(1)" /><a href="javascript:alert(2)">Bad</a>'
      }
    });
    assert.equal(xssProd.status, 201);
    assert.ok(!xssProd.data.item.detail_html.includes('<script'), 'Script tag must be stripped');
    assert.ok(!xssProd.data.item.detail_html.includes('onerror'), 'Event handler must be stripped');
    assert.ok(!xssProd.data.item.detail_html.includes('javascript:'), 'javascript: URI must be stripped');
    assert.ok(xssProd.data.item.detail_html.includes('<strong>Nội dung hợp lệ</strong>'));

    const ssrXssProd = await req('/san-pham/chi-tiet/san-pham-kiem-thu-xss');
    assert.equal(ssrXssProd.status, 200);
    assert.ok(!ssrXssProd.data.includes('alert("xss")'));
    assert.ok(ssrXssProd.data.includes('<strong>Nội dung hợp lệ</strong>'));

    // Cache invalidation check after product mutation
    const bootstrapAfterMut = await req('/api/public/bootstrap.js', { headers: { 'If-None-Match': etag1 } });
    assert.equal(bootstrapAfterMut.status, 200, 'Cache must invalidate after product write');
    assert.notEqual(bootstrapAfterMut.headers.get('etag'), etag1);

    // Block SVG upload to prevent Stored XSS
    const svgForm = new FormData();
    svgForm.append('file', new Blob(['<svg onload="alert(1)"></svg>'], { type: 'image/svg+xml' }), 'evil.svg');
    const svgUpload = await fetch(`${base}/api/media/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${editorToken}` },
      body: svgForm
    });
    assert.equal(svgUpload.status, 400, 'SVG uploads must be rejected');

    // Public Lead Validation + CSV Formula Injection protection
    const badPhone = await req('/api/leads/public/submit', {
      method: 'POST',
      body: { customer_name: 'Test', customer_phone: 'abc' }
    });
    assert.equal(badPhone.status, 400);

    const badEmail = await req('/api/leads/public/submit', {
      method: 'POST',
      body: { customer_name: 'Test', customer_phone: '0912345678', customer_email: 'invalid-email' }
    });
    assert.equal(badEmail.status, 400);

    const formulaLead = await req('/api/leads/public/submit', {
      method: 'POST',
      body: { customer_name: '=SUM(A1:A2)', customer_phone: '0987654321', note: '+cmd|calc' }
    });
    assert.equal(formulaLead.status, 201);
    const csvCheck = await req('/api/leads/export.csv', { token: salesToken });
    assert.equal(csvCheck.status, 200);
    assert.ok(csvCheck.data.includes(`"'=SUM(A1:A2)"`), 'CSV formula in customer_name must be escaped');
    assert.ok(csvCheck.data.includes(`"'+cmd|calc"`), 'CSV formula in note must be escaped');

    // Pagination check
    const pagedProds = await req('/api/products?page=1&limit=2', { token: adminToken });
    assert.equal(pagedProds.status, 200);
    assert.equal(pagedProds.data.items.length, 2);
    assert.ok(pagedProds.data.pagination.total >= 2);
    assert.ok(pagedProds.data.pagination.totalPages >= 1);

    // Auth config & healthcheck endpoints
    const authCfg = await req('/api/auth/config');
    assert.equal(authCfg.status, 200);
    assert.equal(typeof authCfg.data.showDemoAccounts, 'boolean');

    const health = await req('/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.ok, true);
    assert.equal(health.data.status, 'healthy');

    // Clean SEO URLs & 301 Redirects from legacy .html links
    for (const cleanRoute of ['/uu-dai-online', '/tim-kiem?q=ao', '/anh-dep', '/gio-hang', '/tin-tuc', '/cua-hang', '/tra-cuu-don-hang']) {
      const r = await req(cleanRoute);
      assert.equal(r.status, 200, `Clean route ${cleanRoute} must return 200`);
      assert.ok(r.data.includes('rel="canonical"'), `Clean route ${cleanRoute} must include canonical link`);
    }
    const redirCat = await fetch(`${base}/category.html?cat=thoi-trang`, { redirect: 'manual' });
    assert.equal(redirCat.status, 301);
    assert.equal(redirCat.headers.get('location'), '/san-pham/quan-ao');

    const redirProd = await fetch(`${base}/product.html?id=UL-NAM-DT01`, { redirect: 'manual' });
    assert.equal(redirProd.status, 301);
    assert.ok((redirProd.headers.get('location') || '').startsWith('/san-pham/chi-tiet/'));

    const redirCart = await fetch(`${base}/cart.html`, { redirect: 'manual' });
    assert.equal(redirCart.status, 301);
    assert.equal(redirCart.headers.get('location'), '/gio-hang');

    // Rate limiter unit verification (always test regardless of outer DISABLE_RATE_LIMIT)
    const prevDisableRl = process.env.DISABLE_RATE_LIMIT;
    delete process.env.DISABLE_RATE_LIMIT;
    try {
      const { createRateLimiter } = require('../server/security');
      const limiter = createRateLimiter({ windowMs: 60_000, max: 2 });
      let lastStatus = 200;
      const mockRes = { setHeader() {}, status(s) { lastStatus = s; return { json() {} }; } };
      limiter({ ip: '10.0.0.1' }, mockRes, () => {});
      limiter({ ip: '10.0.0.1' }, mockRes, () => {});
      assert.equal(lastStatus, 200);
      limiter({ ip: '10.0.0.1' }, mockRes, () => {});
      assert.equal(lastStatus, 429, '3rd request above max=2 must return 429');
    } finally {
      if (prevDisableRl !== undefined) process.env.DISABLE_RATE_LIMIT = prevDisableRl;
    }
    console.log('   ✓ Security hardening, rate limiter, pagination & cache invalidation passed!');

    console.log('7. Testing Google Drive Storage Driver (Upload -> Proxy Stream -> Backup -> Sync Delete)...');
    const mockStore = new Map();
    const mockDrive = {
      isEnabled: () => true,
      getStatus: () => ({ enabled: true, driver: 'gdrive', authMode: 'oauth2', folderId: 'mock-folder', folderUrl: 'https://drive.google.com/drive/folders/mock-folder' }),
      async uploadBuffer({ buffer, filename, mimeType, subfolder }) {
        const id = `mockfile_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        mockStore.set(id, { id, name: filename, mimeType, subfolder, buffer: Buffer.from(buffer), size: String(buffer.length), createdTime: new Date().toISOString(), webViewLink: `https://drive.google.com/file/d/${id}/view` });
        return mockStore.get(id);
      },
      async downloadStream(fileId) {
        const f = mockStore.get(fileId);
        if (!f) return null;
        return { contentType: f.mimeType, contentLength: f.size, etag: `"gd-${fileId}"`, stream: Readable.from(f.buffer) };
      },
      async deleteFile(fileId) {
        mockStore.delete(fileId);
        return true;
      },
      async listFiles(subfolder) {
        return [...mockStore.values()].filter(f => f.subfolder === subfolder);
      }
    };

    const tmpDbDrive = path.join(os.tmpdir(), `ulife-cms-drive-test-${Date.now()}.db`);
    const { app: driveApp, db: driveDb } = createApp(tmpDbDrive, { drive: mockDrive });
    const driveServer = await new Promise((resolve) => {
      const s = driveApp.listen(0, () => resolve(s));
    });
    const dBase = `http://127.0.0.1:${driveServer.address().port}`;
    try {
      const dLogin = await fetch(`${dBase}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'admin', password: 'Admin@123' })
      }).then(r => r.json());

      // Upload 1x1 PNG to Drive (must not write to local disk)
      const pngBytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=', 'base64');
      const fd = new FormData();
      fd.append('file', new Blob([pngBytes], { type: 'image/png' }), 'drive-test.png');
      const upRes = await fetch(`${dBase}/api/media/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${dLogin.token}` },
        body: fd
      });
      assert.equal(upRes.status, 201);
      const upData = await upRes.json();
      assert.equal(upData.item.source, 'gdrive');
      assert.ok(upData.item.url.startsWith('/media/drive/'));
      assert.ok(upData.item.drive_file_id);

      // Stream back via proxy with immutable cache headers
      const proxyRes = await fetch(`${dBase}${upData.item.url}`);
      assert.equal(proxyRes.status, 200);
      assert.equal(proxyRes.headers.get('content-type'), 'image/png');
      assert.ok((proxyRes.headers.get('cache-control') || '').includes('immutable'));
      const streamedBuf = Buffer.from(await proxyRes.arrayBuffer());
      assert.equal(Buffer.compare(streamedBuf, pngBytes), 0);

      // Backup SQLite DB to Drive
      const bkRes = await fetch(`${dBase}/api/admin/backup-db`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${dLogin.token}` }
      });
      assert.equal(bkRes.status, 201);
      const bkData = await bkRes.json();
      assert.ok(bkData.backup.name.endsWith('.db'));

      const stRes = await fetch(`${dBase}/api/admin/storage`, {
        headers: { Authorization: `Bearer ${dLogin.token}` }
      }).then(r => r.json());
      assert.equal(stRes.storage.enabled, true);
      assert.equal(stRes.backups.length, 1);

      // Delete media -> must also delete from Drive
      const delRes = await fetch(`${dBase}/api/media/${upData.item.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${dLogin.token}` }
      });
      assert.equal(delRes.status, 200);
      const goneRes = await fetch(`${dBase}${upData.item.url}`);
      assert.equal(goneRes.status, 404);
      console.log('   ✓ Google Drive storage, proxy streaming, DB backup & sync delete passed!');
    } finally {
      driveServer.close();
      try { driveDb.close(); } catch {}
      for (const f of [tmpDbDrive, `${tmpDbDrive}-wal`, `${tmpDbDrive}-shm`]) {
        if (fs.existsSync(f)) fs.unlinkSync(f);
      }
    }

    console.log('\nALL END-TO-END TESTS PASSED SUCCESSFULLY!');
  } finally {
    server.close();
    try { db.close(); } catch {}
    for (const f of [tmpDb, `${tmpDb}-wal`, `${tmpDb}-shm`]) {
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }
    const exported = path.join(__dirname, '..', 'exports', 'test-tu-van-giao-duc.html');
    if (fs.existsSync(exported)) fs.unlinkSync(exported);
  }
}

runTests().catch(err => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
