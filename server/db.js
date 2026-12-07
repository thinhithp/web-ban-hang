const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { DatabaseSync } = require('node:sqlite');
const { hashPassword } = require('./auth');
const { createTaxonomyService, slugify } = require('./taxonomy');

const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const UPLOADS_DIR = path.join(ROOT_DIR, 'uploads');
const EXPORTS_DIR = path.join(ROOT_DIR, 'exports');

function ensureDirs() {
  for (const dir of [DATA_DIR, UPLOADS_DIR, EXPORTS_DIR]) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  }
}

function loadLegacyStorefrontData() {
  const dataJsPath = path.join(ROOT_DIR, 'scripts', 'data.js');
  if (!fs.existsSync(dataJsPath)) return null;
  try {
    const code = fs.readFileSync(dataJsPath, 'utf8');
    const sandbox = { window: {} };
    vm.createContext(sandbox);
    vm.runInContext(code, sandbox);
    return sandbox.window.TL_DATA || null;
  } catch (err) {
    console.warn('Warning: could not parse scripts/data.js for seeding:', err.message);
    return null;
  }
}

function initDatabase(customDbPath) {
  ensureDirs();
  const dbPath = customDbPath || process.env.DB_PATH || path.join(DATA_DIR, 'ulife-cms.db');
  const resolved = path.isAbsolute(dbPath) ? dbPath : path.resolve(ROOT_DIR, dbPath);
  const parentDir = path.dirname(resolved);
  if (!fs.existsSync(parentDir)) fs.mkdirSync(parentDir, { recursive: true });

  const db = new DatabaseSync(resolved);
  db._dbPath = resolved;
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  createTables(db);
  migrateSchema(db);
  seedInitialData(db);
  return db;
}

function migrateSchema(db) {
  const mediaCols = db.prepare('PRAGMA table_info(media)').all().map(c => c.name);
  if (!mediaCols.includes('drive_file_id')) {
    db.exec("ALTER TABLE media ADD COLUMN drive_file_id TEXT DEFAULT '';");
  }
}

function createTables(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'author',
      is_active INTEGER NOT NULL DEFAULT 1,
      last_login_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      username TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT,
      summary TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS taxonomies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      scope TEXT NOT NULL DEFAULT 'product',
      parent_id INTEGER REFERENCES taxonomies(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      slug TEXT NOT NULL,
      path TEXT NOT NULL,
      depth INTEGER NOT NULL DEFAULT 0,
      description TEXT DEFAULT '',
      icon TEXT DEFAULT '',
      image_url TEXT DEFAULT '',
      spec_template_json TEXT DEFAULT '[]',
      seo_title TEXT DEFAULT '',
      seo_description TEXT DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(scope, path)
    );
    CREATE INDEX IF NOT EXISTS idx_taxonomies_scope_path ON taxonomies(scope, path);
    CREATE INDEX IF NOT EXISTS idx_taxonomies_parent ON taxonomies(parent_id);

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      sku TEXT DEFAULT '',
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      tagline TEXT DEFAULT '',
      product_type TEXT NOT NULL DEFAULT 'physical',
      sale_price REAL NOT NULL DEFAULT 0,
      compare_price REAL NOT NULL DEFAULT 0,
      discount_pct INTEGER NOT NULL DEFAULT 0,
      online_exclusive INTEGER NOT NULL DEFAULT 0,
      stock_status TEXT NOT NULL DEFAULT 'in_stock',
      sold_count INTEGER NOT NULL DEFAULT 0,
      rating REAL NOT NULL DEFAULT 5,
      review_count INTEGER NOT NULL DEFAULT 0,
      main_img TEXT DEFAULT '',
      gallery_json TEXT DEFAULT '[]',
      swatches_json TEXT DEFAULT '[]',
      sizes_json TEXT DEFAULT '[]',
      material TEXT DEFAULT '',
      short_description TEXT DEFAULT '',
      detail_html TEXT DEFAULT '',
      specs_json TEXT DEFAULT '[]',
      geo_tags_json TEXT DEFAULT '[]',
      seo_title TEXT DEFAULT '',
      seo_description TEXT DEFAULT '',
      seo_keywords TEXT DEFAULT '',
      ai_summary TEXT DEFAULT '',
      faqs_json TEXT DEFAULT '[]',
      cta_config_json TEXT DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'published',
      author_id INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_products_status ON products(status);

    CREATE TABLE IF NOT EXISTS posts (
      id TEXT PRIMARY KEY,
      post_type TEXT NOT NULL DEFAULT 'blog',
      title TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      cover_img TEXT DEFAULT '',
      excerpt TEXT DEFAULT '',
      content_html TEXT DEFAULT '',
      read_time TEXT DEFAULT '5 phút đọc',
      geo_region TEXT DEFAULT '',
      ai_summary TEXT DEFAULT '',
      faqs_json TEXT DEFAULT '[]',
      related_product_ids_json TEXT DEFAULT '[]',
      seo_title TEXT DEFAULT '',
      seo_description TEXT DEFAULT '',
      seo_keywords TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'published',
      author_id INTEGER REFERENCES users(id),
      published_at TEXT DEFAULT CURRENT_TIMESTAMP,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_posts_type_status ON posts(post_type, status);

    CREATE TABLE IF NOT EXISTS media (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      filename TEXT NOT NULL,
      url TEXT NOT NULL UNIQUE,
      mime_type TEXT DEFAULT 'image/jpeg',
      size_bytes INTEGER DEFAULT 0,
      alt_text TEXT DEFAULT '',
      caption TEXT DEFAULT '',
      source TEXT NOT NULL DEFAULT 'upload',
      drive_file_id TEXT DEFAULT '',
      uploaded_by INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS gallery_items (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      location TEXT DEFAULT '',
      season TEXT DEFAULT '',
      ratio TEXT DEFAULT 'tall',
      img TEXT NOT NULL,
      caption TEXT DEFAULT '',
      seo_keywords TEXT DEFAULT '',
      tagged_product_ids_json TEXT DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'published',
      author_id INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS entity_tags (
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      taxonomy_id INTEGER NOT NULL REFERENCES taxonomies(id) ON DELETE CASCADE,
      is_primary INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (entity_type, entity_id, taxonomy_id)
    );
    CREATE INDEX IF NOT EXISTS idx_entity_tags_lookup ON entity_tags(entity_type, taxonomy_id);
    CREATE INDEX IF NOT EXISTS idx_entity_tags_entity ON entity_tags(entity_type, entity_id);

    CREATE TABLE IF NOT EXISTS landing_pages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      product_id TEXT REFERENCES products(id) ON DELETE SET NULL,
      template_id TEXT NOT NULL DEFAULT 'spa-storytelling',
      status TEXT NOT NULL DEFAULT 'draft',
      theme_json TEXT DEFAULT '{}',
      sections_json TEXT DEFAULT '[]',
      conversion_json TEXT DEFAULT '{}',
      seo_json TEXT DEFAULT '{}',
      view_count INTEGER NOT NULL DEFAULT 0,
      lead_count INTEGER NOT NULL DEFAULT 0,
      author_id INTEGER REFERENCES users(id),
      published_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_lp_status ON landing_pages(status);

    CREATE TABLE IF NOT EXISTS leads_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      record_type TEXT NOT NULL DEFAULT 'lead',
      status TEXT NOT NULL DEFAULT 'new',
      customer_name TEXT NOT NULL,
      customer_phone TEXT NOT NULL,
      customer_email TEXT DEFAULT '',
      channel TEXT NOT NULL DEFAULT 'landing_form',
      landing_page_id INTEGER REFERENCES landing_pages(id) ON DELETE SET NULL,
      landing_page_slug TEXT DEFAULT '',
      product_id TEXT DEFAULT '',
      product_name TEXT DEFAULT '',
      selected_package TEXT DEFAULT '',
      branch TEXT DEFAULT '',
      preferred_date TEXT DEFAULT '',
      quantity INTEGER NOT NULL DEFAULT 1,
      total_amount REAL NOT NULL DEFAULT 0,
      items_json TEXT DEFAULT '[]',
      note TEXT DEFAULT '',
      utm_source TEXT DEFAULT '',
      utm_medium TEXT DEFAULT '',
      utm_campaign TEXT DEFAULT '',
      referrer_url TEXT DEFAULT '',
      assigned_to INTEGER REFERENCES users(id) ON DELETE SET NULL,
      internal_notes TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_leads_status_type ON leads_orders(record_type, status);

    CREATE TABLE IF NOT EXISTS site_settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);
}

function seedInitialData(db) {
  const userCount = db.prepare('SELECT COUNT(*) as c FROM users').get().c;
  if (userCount > 0) return; // Already seeded

  // 1. Seed default RBAC users
  const insertUser = db.prepare(`
    INSERT INTO users (username, email, full_name, password_hash, role, is_active)
    VALUES (?, ?, ?, ?, ?, 1)
  `);
  const adminId = insertUser.run('admin', 'admin@ulife.vn', 'Nguyễn Quản Trị', hashPassword('Admin@123'), 'super_admin').lastInsertRowid;
  const editorId = insertUser.run('editor', 'editor@ulife.vn', 'Trần Biên Tập', hashPassword('Editor@123'), 'editor').lastInsertRowid;
  const authorId = insertUser.run('author', 'author@ulife.vn', 'Lê Đăng Bài', hashPassword('Author@123'), 'author').lastInsertRowid;
  const salesId = insertUser.run('sales', 'sales@ulife.vn', 'Phạm Tư Vấn', hashPassword('Sales@123'), 'sales').lastInsertRowid;

  // 2. Seed Site Settings
  const defaultSettings = {
    brandName: 'Ulife.vn',
    tagline: 'Thời trang • Mỹ phẩm • Đồ gia dụng • Tour du lịch & Giáo dục',
    hotline: '024 7308 2882',
    supportPhone: '024.7300.6999',
    email: 'cskh@ulife.vn',
    zaloUrl: 'https://zalo.me/02473082882',
    messengerUrl: 'https://m.me/ulife.vn',
    address: 'Tầng 6, số 96 Thái Hà, Phường Đống Đa, Thành phố Hà Nội',
    siteUrl: process.env.SITE_URL || 'http://localhost:3080'
  };
  db.prepare('INSERT OR REPLACE INTO site_settings (key, value_json) VALUES (?, ?)')
    .run('general', JSON.stringify(defaultSettings));

  // 3. Seed Hierarchical N-level Taxonomy Tree
  const tax = createTaxonomyService(db);
  const t = {};

  // Product scope: Sanpham -> quanao -> ao -> aodaitay -> aodaitaynam ...
  t.sanPham = tax.createNode({ scope: 'product', name: 'Sản phẩm', slug: 'san-pham', description: 'Tất cả sản phẩm, tour và khóa học Ulife', sort_order: 1 });
  t.quanAo = tax.createNode({
    scope: 'product', parent_id: t.sanPham.id, name: 'Quần áo & Thời trang', slug: 'quan-ao',
    spec_template: ['Chất liệu', 'Kiểu dáng (Form)', 'Công nghệ vải', 'Độ dày / Giữ ấm', 'Xuất xứ', 'Hướng dẫn giặt'],
    sort_order: 1
  });
  t.ao = tax.createNode({ scope: 'product', parent_id: t.quanAo.id, name: 'Áo', slug: 'ao', sort_order: 1 });
  t.aoDaiTay = tax.createNode({ scope: 'product', parent_id: t.ao.id, name: 'Áo dài tay', slug: 'ao-dai-tay', sort_order: 1 });
  t.aoDaiTayNam = tax.createNode({
    scope: 'product', parent_id: t.aoDaiTay.id, name: 'Áo dài tay nam', slug: 'ao-dai-tay-nam',
    description: 'Các dòng áo dài tay, áo giữ nhiệt, áo thun dài tay dành cho nam giới',
    spec_template: ['Cổ áo', 'Tay áo', 'Độ co giãn'],
    sort_order: 1
  });
  t.aoDaiTayNu = tax.createNode({ scope: 'product', parent_id: t.aoDaiTay.id, name: 'Áo dài tay nữ', slug: 'ao-dai-tay-nu', sort_order: 2 });
  t.aoPhao = tax.createNode({ scope: 'product', parent_id: t.ao.id, name: 'Áo khoác lông vũ & phao', slug: 'ao-phao', sort_order: 2 });
  t.longCuu = tax.createNode({ scope: 'product', parent_id: t.ao.id, name: 'Áo khoác lông cừu', slug: 'long-cuu', sort_order: 3 });
  t.chongNang = tax.createNode({ scope: 'product', parent_id: t.ao.id, name: 'Áo chống nắng UPF50+', slug: 'chong-nang', sort_order: 4 });
  t.giuNhiet = tax.createNode({ scope: 'product', parent_id: t.ao.id, name: 'Áo giữ nhiệt WarmMax', slug: 'giu-nhiet', sort_order: 5 });
  t.doLot = tax.createNode({ scope: 'product', parent_id: t.quanAo.id, name: 'Đồ lót', slug: 'do-lot', sort_order: 2 });
  t.giayDep = tax.createNode({ scope: 'product', parent_id: t.quanAo.id, name: 'Giày dép thể thao', slug: 'giay-dep', sort_order: 3 });

  t.myPham = tax.createNode({
    scope: 'product', parent_id: t.sanPham.id, name: 'Mỹ phẩm & Skincare', slug: 'my-pham',
    spec_template: ['Thành phần nổi bật', 'Dung tích', 'Loại da phù hợp', 'Chỉ số SPF/PA', 'Xuất xứ', 'Hạn sử dụng'],
    sort_order: 2
  });
  t.chongNangDa = tax.createNode({ scope: 'product', parent_id: t.myPham.id, name: 'Chống nắng & Bảo vệ da', slug: 'chong-nang-da', sort_order: 1 });
  t.serum = tax.createNode({ scope: 'product', parent_id: t.myPham.id, name: 'Serum & Dưỡng ẩm', slug: 'serum-duong-am', sort_order: 2 });

  t.giaDung = tax.createNode({
    scope: 'product', parent_id: t.sanPham.id, name: 'Đồ gia dụng & Sống xanh', slug: 'gia-dung',
    spec_template: ['Chất liệu', 'Kích thước / Dung tích', 'Tính năng nổi bật', 'Bảo hành'],
    sort_order: 3
  });
  t.sucKhoe = tax.createNode({ scope: 'product', parent_id: t.giaDung.id, name: 'Sức khỏe & Thư giãn', slug: 'suc-khoe', sort_order: 1 });

  t.tour = tax.createNode({
    scope: 'product', parent_id: t.sanPham.id, name: 'Tour du lịch', slug: 'tour-du-lich',
    spec_template: ['Thời lượng', 'Điểm khởi hành', 'Hãng bay / Phương tiện', 'Tiêu chuẩn khách sạn', 'Lịch khởi hành', 'Dịch vụ bao gồm'],
    sort_order: 4
  });
  t.tourTrongNuoc = tax.createNode({ scope: 'product', parent_id: t.tour.id, name: 'Tour du lịch trong nước', slug: 'tour-trong-nuoc', sort_order: 1 });
  t.tourNuocNgoai = tax.createNode({ scope: 'product', parent_id: t.tour.id, name: 'Tour du lịch nước ngoài', slug: 'tour-nuoc-ngoai', sort_order: 2 });

  t.giaoDuc = tax.createNode({
    scope: 'product', parent_id: t.sanPham.id, name: 'Giáo dục & Khóa học', slug: 'giao-duc',
    spec_template: ['Thời lượng đào tạo', 'Hình thức học', 'Sĩ số lớp', 'Giảng viên', 'Đầu ra cam kết', 'Chứng chỉ'],
    sort_order: 5
  });
  t.ngoaiNgu = tax.createNode({ scope: 'product', parent_id: t.giaoDuc.id, name: 'Ngoại ngữ & Du học', slug: 'ngoai-ngu-du-hoc', sort_order: 1 });

  // Blog scope
  t.blogRoot = tax.createNode({ scope: 'blog', name: 'Blog Ulife', slug: 'blog', sort_order: 1 });
  t.blogCamNang = tax.createNode({ scope: 'blog', parent_id: t.blogRoot.id, name: 'Cẩm nang & Kinh nghiệm', slug: 'cam-nang', sort_order: 1 });
  t.blogNhatBan = tax.createNode({ scope: 'blog', parent_id: t.blogCamNang.id, name: 'Du lịch Nhật Bản', slug: 'nhat-ban', sort_order: 1 });
  t.blogKyoto = tax.createNode({ scope: 'blog', parent_id: t.blogNhatBan.id, name: 'Kyoto & Tokyo', slug: 'kyoto', sort_order: 1 });
  t.blogTrongNuoc = tax.createNode({ scope: 'blog', parent_id: t.blogCamNang.id, name: 'Du lịch trong nước', slug: 'trong-nuoc', sort_order: 2 });
  t.blogDaLat = tax.createNode({ scope: 'blog', parent_id: t.blogTrongNuoc.id, name: 'Đà Lạt', slug: 'da-lat', sort_order: 1 });
  t.blogPhuQuoc = tax.createNode({ scope: 'blog', parent_id: t.blogTrongNuoc.id, name: 'Phú Quốc', slug: 'phu-quoc', sort_order: 2 });
  t.blogSapa = tax.createNode({ scope: 'blog', parent_id: t.blogTrongNuoc.id, name: 'Sa Pa', slug: 'sa-pa', sort_order: 3 });
  t.blogPhoiDo = tax.createNode({ scope: 'blog', parent_id: t.blogRoot.id, name: 'Phối đồ du lịch', slug: 'phoi-do', sort_order: 2 });
  t.blogPhoiDoDong = tax.createNode({ scope: 'blog', parent_id: t.blogPhoiDo.id, name: 'Phối đồ mùa đông', slug: 'mua-dong', sort_order: 1 });
  t.blogGiaoDuc = tax.createNode({ scope: 'blog', parent_id: t.blogRoot.id, name: 'Tư vấn Giáo dục & Du học', slug: 'giao-duc', sort_order: 3 });

  // Gallery scope
  t.galRoot = tax.createNode({ scope: 'gallery', name: 'Thư viện Ảnh đẹp', slug: 'anh-dep', sort_order: 1 });
  t.galLookbook = tax.createNode({ scope: 'gallery', parent_id: t.galRoot.id, name: 'Lookbook Du lịch', slug: 'lookbook-du-lich', sort_order: 1 });
  t.galTour = tax.createNode({ scope: 'gallery', parent_id: t.galRoot.id, name: 'Tour & Thiên nhiên', slug: 'tour-thien-nhien', sort_order: 2 });
  t.galMyPham = tax.createNode({ scope: 'gallery', parent_id: t.galRoot.id, name: 'Mỹ phẩm & Skincare', slug: 'my-pham-skincare', sort_order: 3 });
  t.galGiaDung = tax.createNode({ scope: 'gallery', parent_id: t.galRoot.id, name: 'Nhà cửa & Gia dụng', slug: 'nha-cua-gia-dung', sort_order: 4 });

  // GEO scope
  t.geoRoot = tax.createNode({ scope: 'geo', name: 'Khu vực địa lý (GEO)', slug: 'geo', sort_order: 1 });
  t.geoHaNoi = tax.createNode({ scope: 'geo', parent_id: t.geoRoot.id, name: 'Hà Nội', slug: 'ha-noi', sort_order: 1 });
  t.geoHcm = tax.createNode({ scope: 'geo', parent_id: t.geoRoot.id, name: 'TP. Hồ Chí Minh', slug: 'tp-hcm', sort_order: 2 });
  t.geoDaLat = tax.createNode({ scope: 'geo', parent_id: t.geoRoot.id, name: 'Đà Lạt', slug: 'da-lat', sort_order: 3 });
  t.geoSapa = tax.createNode({ scope: 'geo', parent_id: t.geoRoot.id, name: 'Sa Pa', slug: 'sa-pa', sort_order: 4 });
  t.geoPhuQuoc = tax.createNode({ scope: 'geo', parent_id: t.geoRoot.id, name: 'Phú Quốc', slug: 'phu-quoc', sort_order: 5 });
  t.geoNhatBan = tax.createNode({ scope: 'geo', parent_id: t.geoRoot.id, name: 'Nhật Bản', slug: 'nhat-ban', sort_order: 6 });

  const geoTagMap = {
    'Hà Nội': t.geoHaNoi.id,
    'TP. Hồ Chí Minh': t.geoHcm.id,
    'Đà Lạt': t.geoDaLat.id,
    'Sa Pa': t.geoSapa.id,
    'Phú Quốc': t.geoPhuQuoc.id,
    'Nhật Bản': t.geoNhatBan.id,
    'Kyoto': t.geoNhatBan.id,
    'Tokyo': t.geoNhatBan.id
  };

  // 4. Index existing ulife-ui/assets into Media Library
  const assetsDir = path.join(ROOT_DIR, 'assets');
  if (fs.existsSync(assetsDir)) {
    const insertMedia = db.prepare(`
      INSERT OR IGNORE INTO media (filename, url, mime_type, size_bytes, alt_text, source, uploaded_by)
      VALUES (?, ?, ?, ?, ?, 'asset', ?)
    `);
    for (const fname of fs.readdirSync(assetsDir)) {
      const full = path.join(assetsDir, fname);
      const stat = fs.statSync(full);
      if (!stat.isFile()) continue;
      const ext = path.extname(fname).toLowerCase();
      const mime = ext === '.png' ? 'image/png' : ext === '.svg' ? 'image/svg+xml' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
      insertMedia.run(fname, `assets/${fname}`, mime, stat.size, fname.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '), adminId);
    }
  }

  // 5. Seed Products from legacy scripts/data.js + extra hierarchical examples
  const legacy = loadLegacyStorefrontData();
  const catToTaxId = {
    'ao-phao': t.aoPhao.id,
    'long-cuu': t.longCuu.id,
    'chong-nang': t.chongNang.id,
    'giu-nhiet': t.giuNhiet.id,
    'do-lot': t.doLot.id,
    'giay-dep': t.giayDep.id,
    'my-pham': t.myPham.id,
    'gia-dung': t.giaDung.id,
    'suc-khoe': t.sucKhoe.id,
    'tour-trong-nuoc': t.tourTrongNuoc.id,
    'tour-nuoc-ngoai': t.tourNuocNgoai.id,
    'thoi-trang': t.quanAo.id
  };

  const insertProduct = db.prepare(`
    INSERT OR IGNORE INTO products (
      id, sku, name, slug, tagline, product_type, sale_price, compare_price, discount_pct,
      online_exclusive, sold_count, rating, review_count, main_img, gallery_json,
      swatches_json, sizes_json, material, short_description, detail_html, specs_json,
      geo_tags_json, seo_title, seo_description, seo_keywords, ai_summary, faqs_json,
      cta_config_json, status, author_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', ?)
  `);

  const usedProductSlugs = new Set();
  if (legacy && Array.isArray(legacy.products)) {
    for (const p of legacy.products) {
      let baseSlug = slugify(p.name);
      if (usedProductSlugs.has(baseSlug)) baseSlug = `${baseSlug}-${slugify(p.id)}`;
      usedProductSlugs.add(baseSlug);

      const isTour = p.group === 'tour-du-lich';
      const specs = isTour
        ? [
            { group: 'Thông tin Tour', label: 'Điểm đến', value: (p.geoTags || []).join(', ') },
            { group: 'Thông tin Tour', label: 'Điểm khởi hành', value: (p.sizes || []).join(' / ') },
            { group: 'Thông tin Tour', label: 'Bao gồm', value: p.material || '' }
          ]
        : [
            { group: 'Thông số sản phẩm', label: 'Mã SKU', value: p.sku || p.id },
            { group: 'Thông số sản phẩm', label: 'Chất liệu / Thành phần', value: p.material || '' },
            { group: 'Thông số sản phẩm', label: 'Kích thước / Phiên bản', value: (p.sizes || []).join(', ') }
          ];

      const detailHtml = `<p>${p.description || ''}</p><h3>Điểm nổi bật</h3><ul><li>${p.tagline || 'Thiết kế tối ưu bởi Ulife.vn'}</li><li>${p.material || 'Chất lượng kiểm định nghiêm ngặt'}</li></ul>`;

      insertProduct.run(
        String(p.id),
        p.sku || '',
        p.name,
        baseSlug,
        p.tagline || '',
        isTour ? 'tour' : 'physical',
        Number(p.salePrice || 0),
        Number(p.comparePrice || 0),
        Number(p.discountPct || 0),
        p.onlineExclusive ? 1 : 0,
        Number(p.soldCount || 0),
        Number(p.rating || 5),
        Number(p.reviewCount || 0),
        p.mainImg || '',
        JSON.stringify(p.gallery || []),
        JSON.stringify(p.swatches || []),
        JSON.stringify(p.sizes || []),
        p.material || '',
        p.description || '',
        detailHtml,
        JSON.stringify(specs),
        JSON.stringify(p.geoTags || []),
        `${p.name} | Ulife.vn`,
        p.description || p.tagline || '',
        `${p.name}, ulife, ${(p.geoTags || []).join(', ')}`,
        `${p.name} có giá ưu đãi ${Number(p.salePrice || 0).toLocaleString('vi-VN')}đ tại Ulife.vn. ${p.tagline || ''} ${p.material || ''}`,
        JSON.stringify([
          { q: `${p.name} phù hợp với nhu cầu nào?`, a: p.description || p.tagline || 'Phù hợp sử dụng hàng ngày và du lịch.' }
        ]),
        JSON.stringify({
          showCart: !isTour,
          showLeadForm: isTour,
          showZalo: true,
          showMessenger: true,
          showPhone: true,
          showEmail: isTour
        }),
        adminId
      );

      const tagIds = [];
      const primaryTax = catToTaxId[p.category] || catToTaxId[p.group] || t.sanPham.id;
      tagIds.push(primaryTax);
      for (const gt of (p.geoTags || [])) {
        if (geoTagMap[gt]) tagIds.push(geoTagMap[gt]);
      }
      tax.setEntityTags('product', String(p.id), tagIds);
    }
  }

  // Add explicit example product matching user's 5-level tag: san-pham -> quan-ao -> ao -> ao-dai-tay -> ao-dai-tay-nam
  insertProduct.run(
    'UL-NAM-DT01',
    'UL-ADT-NAM-01',
    'Áo dài tay nam giữ nhiệt cổ tròn WarmMax Ulife',
    'ao-dai-tay-nam-giu-nhiet-warmmax-ulife',
    'Co giãn 4 chiều • Giữ nhiệt chủ động +4°C • Không xù lông',
    'physical',
    299000,
    420000,
    29,
    1,
    628,
    5,
    42,
    'assets/fav_2.jpg',
    JSON.stringify(['assets/fav_2.jpg', 'assets/fav_3.jpg']),
    JSON.stringify([
      { name: 'Đen Than', thumb: 'assets/fav_2.jpg', img: 'assets/fav_2.jpg' },
      { name: 'Be Kem', thumb: 'assets/fav_3.jpg', img: 'assets/fav_3.jpg' }
    ]),
    JSON.stringify(['Size M', 'Size L', 'Size XL', 'Size 2XL']),
    '62% Acrylic sinh nhiệt, 30% Rayon mềm mịn, 8% Spandex co giãn 4 chiều',
    'Áo dài tay nam WarmMax thiết kế ôm gọn chuẩn form châu Á, mặc lót bên trong áo vest/áo khoác hoặc mặc đơn đều lịch sự và ấm áp.',
    '<p><strong>Áo dài tay nam WarmMax Ulife</strong> ứng dụng công nghệ sợi rỗng giữ nhiệt chuẩn Nhật, giúp khóa ấm tự nhiên từ cơ thể nhưng vẫn thoáng khí, không bí mồ hôi.</p><ul><li>Giữ ấm tương đương 2 lớp áo cotton thông thường.</li><li>Co giãn 4 chiều thoải mái vận động, đi làm hoặc đi du lịch vùng lạnh.</li><li>Đường may phẳng chống cọ xát da.</li></ul>',
    JSON.stringify([
      { group: 'Chất liệu & Công nghệ', label: 'Chất liệu', value: '62% Acrylic, 30% Rayon, 8% Spandex' },
      { group: 'Chất liệu & Công nghệ', label: 'Công nghệ vải', value: 'WarmMax sinh nhiệt +4°C' },
      { group: 'Thiết kế', label: 'Kiểu dáng (Form)', value: 'Slim-fit ôm nhẹ nam tính' },
      { group: 'Thiết kế', label: 'Cổ áo / Tay áo', value: 'Cổ tròn / Dài tay bo nhẹ' },
      { group: 'Bảo quản', label: 'Hướng dẫn giặt', value: 'Giặt máy chế độ nhẹ, không dùng chất tẩy mạnh' }
    ]),
    JSON.stringify(['Hà Nội', 'Đà Lạt', 'Sa Pa']),
    'Áo dài tay nam giữ nhiệt WarmMax Ulife Chính Hãng',
    'Mua áo dài tay nam giữ nhiệt WarmMax Ulife co giãn 4 chiều, giữ ấm vượt trội cho mùa đông Hà Nội, Đà Lạt, Sa Pa.',
    'áo dài tay nam, áo giữ nhiệt nam, áo dài tay nam ulife',
    'Áo dài tay nam giữ nhiệt WarmMax Ulife (299.000đ) thuộc dòng Quần áo > Áo > Áo dài tay > Áo dài tay nam. Chất liệu Acrylic-Rayon-Spandex giữ ấm +4°C, đủ size M-2XL.',
    JSON.stringify([
      { q: 'Áo dài tay nam WarmMax có mặc lót trong áo sơ mi được không?', a: 'Rất phù hợp nhờ vải mỏng nhẹ, ôm gọn cơ thể và cổ tròn vừa vặn.' }
    ]),
    JSON.stringify({ showCart: true, showLeadForm: false, showZalo: true, showMessenger: true, showPhone: true, showEmail: false }),
    adminId
  );
  tax.setEntityTags('product', 'UL-NAM-DT01', [t.aoDaiTayNam.id, t.geoHaNoi.id, t.geoDaLat.id]);

  // Add Education Course example for flexible consultation landing page
  insertProduct.run(
    'UL-EDU-JP01',
    'UL-ACADEMY-N5N3',
    'Khóa học Tiếng Nhật Giao Tiếp & Luyện Thi JLPT N5–N3 (Kèm Tư vấn Du học)',
    'khoa-hoc-tieng-nhat-giao-tiep-jlpt-ulife',
    'Lộ trình cá nhân hóa 1-1 • Giảng viên bản xứ • Cam kết đầu ra bằng văn bản',
    'course',
    6900000,
    9500000,
    27,
    1,
    315,
    5,
    58,
    'assets/blog_kyoto.jpg',
    JSON.stringify(['assets/blog_kyoto.jpg', 'assets/tour_japan.jpg']),
    JSON.stringify([{ name: 'Lớp Online Tương Tác', thumb: 'assets/blog_kyoto.jpg', img: 'assets/blog_kyoto.jpg' }]),
    JSON.stringify(['Gói N5 Cơ Bản (3 tháng)', 'Gói N5-N4 Giao Tiếp (6 tháng)', 'Gói Du Học Toàn Diện N5-N3']),
    'Học trực tiếp tại Hà Nội/TP.HCM hoặc Online qua Zoom với sĩ số tối đa 12 học viên/lớp.',
    'Chương trình đào tạo Tiếng Nhật thực chiến kết hợp tư vấn định hướng du học – việc làm tại Nhật Bản cùng đội ngũ giảng viên chuẩn JLPT N1 và người bản xứ.',
    '<p>Khóa học được thiết kế dành riêng cho người mới bắt đầu hoặc chuẩn bị hồ sơ du học Nhật Bản, tập trung 60% thời lượng phản xạ giao tiếp thực tế và 40% luyện đề JLPT chuẩn cấu trúc mới.</p>',
    JSON.stringify([
      { group: 'Chương trình học', label: 'Thời lượng đào tạo', value: '3 – 9 tháng (3 buổi/tuần)' },
      { group: 'Chương trình học', label: 'Hình thức học', value: 'Offline Hà Nội / TP.HCM hoặc Online Zoom' },
      { group: 'Chương trình học', label: 'Sĩ số lớp', value: 'Tối đa 12 học viên (kèm gia sư 1-1)' },
      { group: 'Đầu ra', label: 'Cam kết', value: 'Đạt chứng chỉ JLPT N5/N4/N3 & hỗ trợ hồ sơ học bổng' }
    ]),
    JSON.stringify(['Hà Nội', 'TP. Hồ Chí Minh', 'Nhật Bản']),
    'Khóa học Tiếng Nhật Giao Tiếp & Du Học JLPT N5-N3 | Ulife Academy',
    'Đăng ký tư vấn miễn phí khóa học Tiếng Nhật giao tiếp, luyện thi JLPT N5-N3 và định hướng du học Nhật Bản tại Ulife Academy.',
    'khóa học tiếng nhật, luyện thi jlpt, tư vấn du học nhật bản, ulife academy',
    'Khóa học Tiếng Nhật Giao Tiếp & Luyện Thi JLPT N5-N3 tại Ulife Academy (từ 6.900.000đ), học Offline Hà Nội/TP.HCM hoặc Online, sĩ số 12 học viên, cam kết đầu ra và hỗ trợ tư vấn 1-1 qua Zalo/Hotline.',
    JSON.stringify([
      { q: 'Người chưa biết gì về tiếng Nhật có học được không?', a: 'Hoàn toàn được. Lộ trình bắt đầu từ bảng chữ cái Hiragana/Katakana và luyện phản xạ ngay tuần đầu tiên.' },
      { q: 'Học viên có được kiểm tra trình độ và học thử trước khi đăng ký không?', a: 'Có, Ulife Academy tặng 01 buổi đánh giá năng lực 1-1 và tư vấn lộ trình miễn phí.' }
    ]),
    JSON.stringify({ showCart: false, showLeadForm: true, showZalo: true, showMessenger: true, showPhone: true, showEmail: true }),
    editorId
  );
  tax.setEntityTags('product', 'UL-EDU-JP01', [t.ngoaiNgu.id, t.geoHaNoi.id, t.geoHcm.id, t.geoNhatBan.id]);

  // 6. Seed Blog & News posts from legacy scripts/data.js
  const insertPost = db.prepare(`
    INSERT OR IGNORE INTO posts (
      id, post_type, title, slug, cover_img, excerpt, content_html, read_time,
      geo_region, ai_summary, faqs_json, related_product_ids_json,
      seo_title, seo_description, seo_keywords, status, author_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', ?)
  `);

  if (legacy && Array.isArray(legacy.travelBlogs)) {
    for (const b of legacy.travelBlogs) {
      const contentHtml = Array.isArray(b.content)
        ? b.content.map(p => `<p>${p}</p>`).join('\n')
        : String(b.content || '');
      insertPost.run(
        b.id, 'blog', b.title, slugify(b.id), b.img || '', b.excerpt || '',
        contentHtml, b.readTime || '5 phút đọc', b.geoRegion || '',
        b.summaryForAI || '', JSON.stringify(b.faqs || []),
        JSON.stringify(b.relatedProductIds || []),
        `${b.title} | Blog Ulife.vn`, b.excerpt || '',
        `${b.category || ''}, ${b.geoRegion || ''}, ulife`, editorId
      );
      const bTags = [];
      if (b.topic === 'phoi-do') bTags.push(t.blogPhoiDoDong.id);
      else bTags.push(t.blogCamNang.id);
      if (b.geoRegion && b.geoRegion.includes('Kyoto')) bTags.push(t.blogKyoto.id, t.geoNhatBan.id);
      if (b.geoRegion && b.geoRegion.includes('Đà Lạt')) bTags.push(t.blogDaLat.id, t.geoDaLat.id);
      if (b.geoRegion && b.geoRegion.includes('Phú Quốc')) bTags.push(t.blogPhuQuoc.id, t.geoPhuQuoc.id);
      if (b.geoRegion && b.geoRegion.includes('Sa Pa')) bTags.push(t.blogSapa.id, t.geoSapa.id);
      tax.setEntityTags('post', b.id, bTags);
    }
  }

  if (legacy && Array.isArray(legacy.news)) {
    for (const n of legacy.news) {
      insertPost.run(
        n.id, 'news', n.title, slugify(n.id), n.img || '', n.excerpt || '',
        `<p>${n.excerpt || ''}</p>`, '3 phút đọc', 'Toàn quốc',
        n.excerpt || '', '[]', '[]',
        `${n.title} | Tin tức Ulife.vn`, n.excerpt || '', n.tag || 'ulife', authorId
      );
      tax.setEntityTags('post', n.id, [t.blogRoot.id]);
    }
  }

  // 7. Seed Gallery items from legacy scripts/data.js
  const insertGal = db.prepare(`
    INSERT OR IGNORE INTO gallery_items (
      id, title, location, season, ratio, img, caption, seo_keywords, tagged_product_ids_json, status, author_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', ?)
  `);
  const galCatMap = {
    'Lookbook Du lịch': t.galLookbook.id,
    'Tour & Thiên nhiên': t.galTour.id,
    'Mỹ phẩm & Skincare': t.galMyPham.id,
    'Nhà cửa & Gia dụng': t.galGiaDung.id
  };
  if (legacy && Array.isArray(legacy.galleryItems)) {
    for (const g of legacy.galleryItems) {
      insertGal.run(
        g.id, g.title, g.location || '', g.season || '', g.ratio || 'tall',
        g.img, g.caption || '', g.seoKeywords || '',
        JSON.stringify(g.taggedProductIds || []), editorId
      );
      const gTags = [galCatMap[g.category] || t.galRoot.id];
      tax.setEntityTags('gallery', g.id, gTags);
    }
  }

  // 8. Seed 3 Production Landing Pages showcasing templates & conversion toggles
  const insertLp = db.prepare(`
    INSERT INTO landing_pages (
      title, slug, product_id, template_id, status, theme_json, sections_json, conversion_json, seo_json, view_count, lead_count, author_id, published_at
    ) VALUES (?, ?, ?, ?, 'published', ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
  `);

  // LP 1: SpaAsia Storytelling style for Tour Nhật Bản (Consultation + Zalo + Messenger + Hotline + Email)
  const lp1Id = insertLp.run(
    'Tour Nhật Bản Mùa Lá Đỏ 5N4Đ — Hành Trình Đẳng Cấp Ulife Travel',
    'tour-nhat-ban-mua-la-do',
    'UL-TOUR-JP',
    'spa-storytelling',
    JSON.stringify({ primary: '#8B4527', accent: '#C92127', bgCream: '#F7F0E4', dark: '#2C1B12' }),
    JSON.stringify([
      {
        id: 'hero', type: 'hero', enabled: true, title: 'Hero Banner',
        data: {
          badge: 'ƯU ĐÃI ĐẶT SỚM GIẢM 15%',
          heading: 'Hành Trình Nhật Bản Mùa Lá Đỏ 5N4Đ — Tokyo • Phú Sĩ • Kyoto',
          subtitle: 'Bay thẳng Vietnam Airlines • Khách sạn 4* trung tâm • Tắm Onsen truyền thống & Tặng bộ áo giữ ấm Ulife.',
          image: 'assets/tour_japan.jpg',
          ctaPrimary: 'Đăng ký tư vấn lịch trình',
          ctaSecondary: 'Xem bảng giá & lịch bay'
        }
      },
      {
        id: 'story_video', type: 'story_video', enabled: true, title: 'Giới thiệu & Video Trải nghiệm',
        data: {
          eyebrow: 'ULIFE TRAVEL SIGNATURE',
          heading: 'Trải nghiệm mùa thu lá phong chuẩn bản địa — Không chạy sô, không shopping ép buộc',
          description: 'Mỗi đoàn tối đa 22 khách, thiết kế giờ nghỉ hợp lý để bạn thong thả check-in Chùa Chureito, dạo phố cổ Arashiyama Kyoto và thưởng thức bò Kobe, cua tuyết Hokkaido chuẩn vị.',
          videoUrl: 'https://www.youtube.com/embed/WLIv7HnZ_fE',
          posterImg: 'assets/blog_kyoto.jpg',
          highlights: [
            { title: 'Bay thẳng Vietnam Airlines', desc: 'Hành lý 46kg ký gửi, giờ bay đẹp tối ưu trọn vẹn 5 ngày tham quan.', img: 'assets/tour_japan.jpg' },
            { title: 'Khách sạn 4* & Tắm Onsen', desc: 'Nghỉ dưỡng chuẩn Nhật cạnh chân núi Phú Sĩ, bữa tối Kaiseki truyền thống.', img: 'assets/blog_kyoto.jpg' },
            { title: 'Tỷ lệ đậu Visa 99,2%', desc: 'Đội ngũ chuyên viên hồ sơ xử lý trọn gói, hỗ trợ hoàn cọc nếu trượt visa.', img: 'assets/hero_ulife_1.jpg' }
          ]
        }
      },
      {
        id: 'pricing_tabs', type: 'pricing_tabs', enabled: true, title: 'Bảng gói Tour & Lịch khởi hành',
        data: {
          heading: 'Lựa chọn hành trình & Gói dịch vụ phù hợp',
          subtitle: 'Giá trọn gói đã bao gồm vé máy bay khứ hồi, visa, khách sạn 4*, ăn uống & bảo hiểm 1 tỷ đồng',
          packages: [
            { tab: 'Khởi hành Hà Nội', name: 'Tour Cung Đường Vàng 5N4Đ (Tiêu Chuẩn)', price: '28.990.000đ', oldPrice: '33.990.000đ', duration: '5 Ngày 4 Đêm', features: ['Bay thẳng Vietnam Airlines', 'Khách sạn 4* Tokyo - Phú Sĩ - Kyoto', 'Tặng 01 Áo khoác giữ ấm Ulife'], badge: 'Bán chạy nhất' },
            { tab: 'Khởi hành Hà Nội', name: 'Tour Kansai Chuyên Sâu 4N3Đ (Kyoto - Osaka)', price: '24.990.000đ', oldPrice: '29.500.000đ', duration: '4 Ngày 3 Đêm', features: ['Trải nghiệm tàu Shinkansen', 'Rừng phong Arashiyama & Chùa Vàng', 'Tặng SIM 5G tốc độ cao'], badge: 'Tiết kiệm' },
            { tab: 'Khởi hành TP.HCM', name: 'Tour Lá Đỏ VIP 6N5Đ (Nghỉ dưỡng Onsen 5*)', price: '34.500.000đ', oldPrice: '39.900.000đ', duration: '6 Ngày 5 Đêm', features: ['Đoàn riêng tối đa 16 khách', '1 đêm Ryokan 5* ăn tối Kaiseki', 'Xe đưa đón sân bay riêng'], badge: 'Cao cấp' }
          ]
        }
      },
      {
        id: 'experts_team', type: 'experts_team', enabled: true, title: 'Đội ngũ Chuyên viên & HDV',
        data: {
          eyebrow: 'PHỤC VỤ TẬN TÂM SUỐT TUYẾN',
          heading: 'Đội ngũ Hướng dẫn viên & Chuyên viên Visa giàu kinh nghiệm',
          members: [
            { name: 'Nguyễn Minh Quân', role: 'Trưởng đoàn tuyến Nhật Bản (9 năm KN)', img: 'assets/fav_2.jpg', quote: 'Am hiểu văn hóa, ẩm thực và từng khung giờ chụp ảnh lá đỏ đẹp nhất.' },
            { name: 'Trần Thảo Vy', role: 'Chuyên viên Visa Đại sứ quán Nhật', img: 'assets/online_0.JPG', quote: 'Đồng hành chuẩn bị hồ sơ cá nhân & gia đình với tỷ lệ đậu trên 99%.' },
            { name: 'Lê Hoàng Nam', role: 'Điều hành Tour & CSKH 24/7', img: 'assets/fav_3.jpg', quote: 'Hỗ trợ mọi phát sinh trước, trong và sau chuyến đi chỉ sau 5 phút.' }
          ]
        }
      },
      {
        id: 'reviews', type: 'reviews', enabled: true, title: 'Cảm nhận khách hàng',
        data: {
          heading: 'Cảm nhận thực tế từ khách hàng đã đi cùng Ulife Travel',
          subtitle: 'Đánh giá 4.9/5 từ hơn 1.200 lượt khách tuyến Nhật Bản',
          items: [
            { author: 'Chị Thu Hà (Hà Nội)', rating: 5, text: 'Lịch trình cực kỳ hợp lý cho gia đình có bố mẹ lớn tuổi. Khách sạn sạch đẹp, đồ ăn ngon và HDV chụp ảnh siêu có tâm!', img: 'assets/blog_kyoto.jpg' },
            { author: 'Anh Quốc Bảo (TP.HCM)', rating: 5, text: 'Mình đăng ký qua Zalo được hỗ trợ làm visa nhanh gọn trong 7 ngày. Tặng kèm áo khoác nhẹ của Ulife mặc ở Phú Sĩ ấm lắm.', img: 'assets/tour_japan.jpg' },
            { author: 'Gia đình anh Minh Đức', rating: 5, text: 'Không bị dẫn vào các shop mua sắm bắt buộc như nhiều bên khác. Rất đáng tiền, mùa hoa anh đào năm sau sẽ đi tiếp!', img: 'assets/hero_ulife_1.jpg' }
          ]
        }
      },
      {
        id: 'ai_geo_summary', type: 'ai_geo_summary', enabled: true, title: 'Tóm tắt chuẩn GEO & AI Overviews',
        data: {
          heading: 'Thông tin nhanh về Tour Nhật Bản Mùa Lá Đỏ Ulife (Quick Facts)',
          summary: 'Tour Nhật Bản 5N4Đ (Tokyo – Núi Phú Sĩ – Kyoto – Osaka) do Ulife Travel tổ chức có giá trọn gói từ 28.990.000đ, bay thẳng Vietnam Airlines từ Hà Nội và TP.HCM, đã bao gồm Visa, khách sạn 4*, tắm Onsen và bảo hiểm du lịch 1 tỷ VNĐ.',
          facts: [
            { label: 'Thời điểm lá đỏ đẹp nhất', value: 'Giữa tháng 10 đến đầu tháng 12 hàng năm' },
            { label: 'Khởi hành', value: 'Hà Nội (Nội Bài) & TP.HCM (Tân Sơn Nhất)' },
            { label: 'Giá ưu đãi trọn gói', value: '28.990.000đ (Giảm 15% khi đặt sớm)' },
            { label: 'Kênh tư vấn 1-1', value: 'Hotline 024 7308 2882 • Zalo OA • Messenger • Email' }
          ]
        }
      },
      {
        id: 'faq', type: 'faq', enabled: true, title: 'Câu hỏi thường gặp (FAQ Schema)',
        data: {
          heading: 'Giải đáp thắc mắc trước khi đặt Tour',
          items: [
            { q: 'Thủ tục xin Visa Nhật Bản cần những giấy tờ gì và mất bao lâu?', a: 'Chỉ cần hộ chiếu còn hạn trên 6 tháng, ảnh thẻ, giấy tờ công việc và chứng minh tài chính cơ bản. Thời gian xét duyệt 7–10 ngày làm việc.' },
            { q: 'Nếu không may trượt Visa thì có được hoàn cọc không?', a: 'Ulife hoàn lại 100% tiền cọc tour (chỉ trừ lệ phí nộp trực tiếp Đại sứ quán theo hóa đơn).' },
            { q: 'Nhóm gia đình từ 4 người có ưu đãi thêm không?', a: 'Giảm ngay 500.000đ/khách và tặng kèm combo giữ ấm Ulife khi đăng ký nhóm từ 4 khách trở lên.' }
          ]
        }
      },
      {
        id: 'lead_form', type: 'lead_form', enabled: true, title: 'Form Đăng ký tư vấn / Đặt lịch',
        data: {
          heading: 'YÊU CẦU TƯ VẤN LỊCH TRÌNH & BÁO GIÁ CHI TIẾT',
          subtitle: 'Để lại thông tin, chuyên viên Ulife Travel sẽ gửi lịch trình file PDF và gọi tư vấn trong 15 phút.'
        }
      }
    ]),
    JSON.stringify({
      showCart: false,
      showLeadForm: true,
      showZalo: true,
      zaloUrl: 'https://zalo.me/02473082882',
      showMessenger: true,
      messengerUrl: 'https://m.me/ulife.vn',
      showPhone: true,
      phoneNumber: '02473082882',
      showEmail: true,
      emailAddress: 'cskh@ulife.vn',
      showFloatingBar: true,
      formConfig: {
        submitText: 'NHẬN LỊCH TRÌNH & TƯ VẤN NGAY',
        showEmailField: true,
        showBranchField: true,
        showDateField: true,
        showPackageField: true,
        showNoteField: true,
        branches: ['Văn phòng Hà Nội (96 Thái Hà)', 'Văn phòng TP.HCM (312 Nguyễn Trãi)', 'Tư vấn Online toàn quốc'],
        packages: ['Tour Cung Đường Vàng 5N4Đ (28.990.000đ)', 'Tour Kansai 4N3Đ (24.990.000đ)', 'Tour Lá Đỏ VIP 6N5Đ (34.500.000đ)']
      }
    }),
    JSON.stringify({
      metaTitle: 'Tour Nhật Bản Mùa Lá Đỏ 5N4Đ Trọn Gói Giá Tốt | Ulife Travel',
      metaDescription: 'Đặt Tour Nhật Bản Mùa Lá Đỏ Tokyo - Phú Sĩ - Kyoto bay thẳng Vietnam Airlines, khách sạn 4*, tỷ lệ đậu Visa 99%. Tư vấn 1-1 qua Zalo, Messenger, Hotline.',
      keywords: 'tour nhật bản mùa lá đỏ, tour nhật bản 5n4đ, tour tokyo kyoto phú sĩ, ulife travel',
      ogImage: 'assets/tour_japan.jpg',
      geoRegion: 'Hà Nội, TP. Hồ Chí Minh, Nhật Bản (Tokyo, Kyoto, Phú Sĩ)',
      geoAddress: 'Số 96 Thái Hà, Đống Đa, Hà Nội',
      aiSummary: 'Tour Nhật Bản Mùa Lá Đỏ 5N4Đ Ulife Travel giá 28.990.000đ trọn gói bay thẳng Vietnam Airlines, khách sạn 4*, tỷ lệ đậu Visa 99,2%.',
      fbPixelId: '',
      ga4Id: '',
      tiktokPixelId: ''
    }),
    1284, 39, adminId
  ).lastInsertRowid;

  // LP 2: Flash Sale / Ads Product Landing Page (Add-to-Cart + Quick Order Form + Zalo + Hotline)
  const lp2Id = insertLp.run(
    'Áo Khoác Chần Bông Nữ Siêu Nhẹ Ulife — Ưu Đãi Độc Quyền Online -30%',
    'ao-khoac-chan-bong-ulife',
    '40006646',
    'ads-flashsale',
    JSON.stringify({ primary: '#C92127', accent: '#FE4500', bgCream: '#F7F0E4', dark: '#1A1A1A' }),
    JSON.stringify([
      {
        id: 'hero', type: 'hero', enabled: true, title: 'Hero Chốt Đơn',
        data: {
          badge: 'FLASH SALE ONLINE -30% • CHỈ 699.300Đ',
          heading: 'Áo Khoác Chần Bông Nữ Cổ Cao Siêu Nhẹ — Gấp Gọn Trong Lòng Bàn Tay',
          subtitle: 'Trọng lượng chỉ 280g • Trượt nước nhẹ • Giữ ấm vượt trội khi đi làm & du lịch Đà Lạt, Sa Pa, Nhật Bản.',
          image: 'assets/online_0.JPG',
          ctaPrimary: 'Đặt mua ưu đãi ngay',
          ctaSecondary: 'Xem thông số & bảng size'
        }
      },
      {
        id: 'specs_table', type: 'specs_table', enabled: true, title: 'Thông số kỹ thuật chi tiết',
        data: {
          heading: 'Thông số kỹ thuật & Chất liệu chuẩn Nhật',
          specs: [
            { group: 'Chất liệu', label: 'Vải ngoài', value: '100% Nylon Micro-ripstop trượt nước, cản gió' },
            { group: 'Chất liệu', label: 'Lớp bông giữ nhiệt', value: 'Bông chần siêu nhẹ không dồn bông khi giặt máy' },
            { group: 'Thiết kế', label: 'Trọng lượng', value: '~280g (kèm túi rút gấp gọn tiện xếp vali)' },
            { group: 'Thiết kế', label: 'Màu sắc / Size', value: 'Hồng Phấn, Be Kem, Đen • Size S – 2XL' }
          ]
        }
      },
      {
        id: 'pricing_tabs', type: 'pricing_tabs', enabled: true, title: 'Combo Tiết Kiệm',
        data: {
          heading: 'Chọn gói ưu đãi Online — Miễn phí vận chuyển toàn quốc',
          subtitle: 'Đổi trả linh hoạt trong 15 ngày • Kiểm tra hàng trước khi thanh toán',
          packages: [
            { tab: 'Mua lẻ', name: '01 Áo Khoác Chần Bông Ulife', price: '699.300đ', oldPrice: '999.000đ', duration: 'Tiết kiệm 30%', features: ['Tặng túi gấp gọn đồng màu', 'Freeship đơn từ 499k', 'Đổi size miễn phí 15 ngày'], badge: 'Phổ biến' },
            { tab: 'Combo Tiết Kiệm', name: 'Combo 02 Áo (Tự chọn màu & size)', price: '1.290.000đ', oldPrice: '1.998.000đ', duration: 'Chỉ 645k/áo', features: ['Giảm thêm 108.000đ', 'Tặng 01 Áo giữ nhiệt WarmMax trị giá 249k', 'Freeship hỏa tốc'], badge: 'Hời nhất' }
          ]
        }
      },
      {
        id: 'reviews', type: 'reviews', enabled: true, title: 'Đánh giá người mua',
        data: {
          heading: 'Hơn 390+ khách hàng chấm 5 sao trên toàn quốc',
          subtitle: 'Ảnh thật 100% từ khách mua mặc đi Đà Lạt & Nhật Bản',
          items: [
            { author: 'Ngọc Anh (Đống Đa, HN)', rating: 5, text: 'Áo cầm lên nhẹ bất ngờ mà mặc ấm cực kỳ. Màu hồng phấn tôn da, chụp ảnh giữa rừng thông Đà Lạt siêu xinh!', img: 'assets/online_0.JPG' },
            { author: 'Minh Thư (Q.3, TP.HCM)', rating: 5, text: 'Mình mua combo 2 chiếc Be Kem và Đen mang đi Kyoto. Gấp gọn nhét balo không tốn diện tích tí nào.', img: 'assets/fav_3.jpg' }
          ]
        }
      },
      {
        id: 'ai_geo_summary', type: 'ai_geo_summary', enabled: true, title: 'Tóm tắt nhanh (GEO)',
        data: {
          heading: 'Tóm tắt nhanh sản phẩm',
          summary: 'Áo khoác chần bông nữ cổ cao siêu nhẹ Ulife (mã 40006646) giá ưu đãi Online 699.300đ (giảm 30% từ 999.000đ). Trọng lượng 280g, vải Nylon trượt nước, kèm túi gấp gọn, phù hợp thời tiết 10°C–20°C tại Hà Nội, Đà Lạt, Sa Pa.',
          facts: [
            { label: 'Giá bán ưu đãi', value: '699.300đ (Giá gốc 999.000đ)' },
            { label: 'Nhiệt độ phù hợp', value: '10°C – 20°C (Thu Đông & Du lịch vùng cao)' },
            { label: 'Chính sách đổi trả', value: 'Đổi trả miễn phí 15 ngày trên toàn hệ thống Ulife' }
          ]
        }
      },
      {
        id: 'faq', type: 'faq', enabled: true, title: 'FAQ sản phẩm',
        data: {
          heading: 'Câu hỏi thường gặp',
          items: [
            { q: 'Áo có giặt máy được không, có bị xô bông không?', a: 'Giặt máy thoải mái ở chế độ nhẹ nhờ cấu trúc chần ô khóa bông cố định.' },
            { q: 'Cao 1m58 nặng 50kg mặc size nào đẹp?', a: 'Size M vừa vặn tôn dáng; nếu bạn muốn mặc thêm áo len dày bên trong hãy chọn Size L.' }
          ]
        }
      },
      {
        id: 'lead_form', type: 'lead_form', enabled: true, title: 'Đặt hàng nhanh 30 giây',
        data: {
          heading: 'ĐẶT HÀNG NHANH — KIỂM TRA HÀNG TRƯỚC KHI THANH TOÁN',
          subtitle: 'Điền thông tin nhận hàng hoặc nhấn nút "Thêm vào giỏ hàng" ở trên để thanh toán ngay.'
        }
      }
    ]),
    JSON.stringify({
      showCart: true,
      showLeadForm: true,
      showZalo: true,
      zaloUrl: 'https://zalo.me/02473082882',
      showMessenger: true,
      messengerUrl: 'https://m.me/ulife.vn',
      showPhone: true,
      phoneNumber: '02473082882',
      showEmail: false,
      emailAddress: 'cskh@ulife.vn',
      showFloatingBar: true,
      formConfig: {
        submitText: 'ĐẶT HÀNG NGAY (-30%)',
        showEmailField: false,
        showBranchField: false,
        showDateField: false,
        showPackageField: true,
        showNoteField: true,
        branches: [],
        packages: ['01 Áo Khoác Chần Bông (699.300đ)', 'Combo 02 Áo Tiết Kiệm (1.290.000đ)']
      }
    }),
    JSON.stringify({
      metaTitle: 'Áo Khoác Chần Bông Nữ Siêu Nhẹ Ulife -30% | Mua Chính Hãng',
      metaDescription: 'Áo khoác chần bông nữ cổ cao siêu nhẹ 280g Ulife trượt nước, kèm túi gấp gọn. Giá Online chỉ 699.300đ, miễn phí giao hàng.',
      keywords: 'áo khoác chần bông nữ, áo phao siêu nhẹ ulife, áo khoác đi đà lạt',
      ogImage: 'assets/online_0.JPG',
      geoRegion: 'Hà Nội, TP.HCM, Đà Lạt, Sa Pa',
      geoAddress: '96 Thái Hà, Đống Đa, Hà Nội',
      aiSummary: 'Áo khoác chần bông nữ siêu nhẹ Ulife giá 699.300đ, nặng 280g, trượt nước, gấp gọn tiện đi du lịch.',
      fbPixelId: '', ga4Id: '', tiktokPixelId: ''
    }),
    942, 27, editorId
  ).lastInsertRowid;

  // LP 3: Education & Consultation Landing Page (Cart HIDDEN, Lead Form + Zalo + Messenger + Hotline + Email ON)
  insertLp.run(
    'Khóa học Tiếng Nhật Giao Tiếp & Luyện Thi JLPT N5–N3 — Ulife Academy',
    'khoa-hoc-tieng-nhat-du-hoc',
    'UL-EDU-JP01',
    'edu-travel-consult',
    JSON.stringify({ primary: '#1E3A5F', accent: '#C92127', bgCream: '#F4F7FB', dark: '#0F172A' }),
    JSON.stringify([
      {
        id: 'hero', type: 'hero', enabled: true, title: 'Hero Giáo dục',
        data: {
          badge: 'TẶNG 01 BUỔI TEST TRÌNH ĐỘ & LỘ TRÌNH 1-1 MIỄN PHÍ',
          heading: 'Chinh Phục Tiếng Nhật Giao Tiếp & JLPT N5–N3 Trong 6 Tháng',
          subtitle: 'Lớp tối đa 12 học viên • 60% thời lượng thực hành phản xạ cùng giảng viên bản xứ • Hỗ trợ hồ sơ học bổng du học Nhật Bản.',
          image: 'assets/blog_kyoto.jpg',
          ctaPrimary: 'Đăng ký tư vấn & học thử miễn phí',
          ctaSecondary: 'Xem lộ trình đào tạo'
        }
      },
      {
        id: 'specs_table', type: 'specs_table', enabled: true, title: 'Lộ trình & Thông tin khóa học',
        data: {
          heading: 'Lộ trình đào tạo chuẩn quốc tế (Từ số 0 đến N3)',
          specs: [
            { group: 'Giai đoạn 1 (Tháng 1-3)', label: 'Nền tảng & JLPT N5', value: 'Thành thạo bảng chữ cái, 800 từ vựng, giao tiếp tình huống cơ bản hàng ngày' },
            { group: 'Giai đoạn 2 (Tháng 4-6)', label: 'Giao tiếp thực chiến & N4', value: 'Phản xạ nghe nói cùng giáo viên Nhật, 1.500 từ vựng & ngữ pháp trung sơ cấp' },
            { group: 'Giai đoạn 3 (Tháng 7-9)', label: 'Luyện thi N3 & Hồ sơ Du học', value: 'Luyện đề chuẩn JLPT, phỏng vấn trường Nhật & kỹ năng sống tại Nhật' }
          ]
        }
      },
      {
        id: 'pricing_tabs', type: 'pricing_tabs', enabled: true, title: 'Học phí & Học bổng',
        data: {
          heading: 'Các gói lộ trình & Ưu đãi học bổng tháng này',
          subtitle: 'Hỗ trợ chia nhỏ học phí 0% lãi suất • Cam kết học lại miễn phí nếu chưa đạt đầu ra',
          packages: [
            { tab: 'Học phí ưu đãi', name: 'Lộ trình N5 Cơ Bản (3 tháng)', price: '4.500.000đ', oldPrice: '5.800.000đ', duration: '36 buổi học', features: ['Tặng trọn bộ giáo trình Minna', 'Kèm 1-1 sửa phát âm', 'Bảo lưu miễn phí 6 tháng'], badge: 'Người mới' },
            { tab: 'Học phí ưu đãi', name: 'Lộ trình Giao Tiếp N5–N4 (6 tháng)', price: '6.900.000đ', oldPrice: '9.500.000đ', duration: '72 buổi học', features: ['Cam kết đầu ra JLPT N4', 'Câu lạc bộ nói chuyện người Nhật', 'Tư vấn định hướng việc làm'], badge: 'Phổ biến nhất' },
            { tab: 'Học phí ưu đãi', name: 'Trọn gói Du Học N5–N3 + Hồ Sơ', price: '14.900.000đ', oldPrice: '19.500.000đ', duration: '9 tháng', features: ['Luyện phỏng vấn trường Nhật 1-1', 'Hỗ trợ săn học bổng 30–50%', 'Đồng hành thủ tục COE & Visa'], badge: 'Toàn diện' }
          ]
        }
      },
      {
        id: 'experts_team', type: 'experts_team', enabled: true, title: 'Đội ngũ Giảng viên',
        data: {
          eyebrow: 'GIẢNG VIÊN CHUẨN N1 & BẢN XỨ',
          heading: 'Học trực tiếp cùng các chuyên gia đào tạo tiếng Nhật',
          members: [
            { name: 'ThS. Kenji Takahashi', role: 'Giảng viên bản xứ — 10 năm dạy JLPT', img: 'assets/fav_2.jpg', quote: 'Giúp học viên Việt Nam xóa bỏ nỗi sợ phát âm và nói tự nhiên ngay tháng đầu.' },
            { name: 'Cô Nguyễn Phương Linh', role: 'JLPT N1 (178/180) — Cựu du học sinh Waseda', img: 'assets/online_0.JPG', quote: 'Chuyên gia luyện đề N4-N3 và hướng dẫn săn học bổng chính phủ Nhật.' }
          ]
        }
      },
      {
        id: 'ai_geo_summary', type: 'ai_geo_summary', enabled: true, title: 'Tóm tắt nhanh (GEO)',
        data: {
          heading: 'Thông tin chính về Khóa học Tiếng Nhật Ulife Academy',
          summary: 'Ulife Academy đào tạo Tiếng Nhật giao tiếp và luyện thi JLPT N5–N3 tại Hà Nội, TP.HCM và Online Zoom. Học phí từ 4.500.000đ, sĩ số tối đa 12 học viên, có tư vấn 1-1 qua Zalo, Messenger, Hotline và Email.',
          facts: [
            { label: 'Cơ sở đào tạo', value: 'Hà Nội (96 Thái Hà) • TP.HCM (312 Nguyễn Trãi) • Online' },
            { label: 'Học phí ưu đãi', value: 'Từ 4.500.000đ – 14.900.000đ (Trả góp 0%)' },
            { label: 'Tư vấn miễn phí', value: 'Đăng ký form hoặc nhắn trực tiếp Zalo / Messenger / Gọi Hotline' }
          ]
        }
      },
      {
        id: 'faq', type: 'faq', enabled: true, title: 'Câu hỏi thường gặp',
        data: {
          heading: 'Câu hỏi phụ huynh & học viên hay hỏi',
          items: [
            { q: 'Lịch học có linh hoạt cho sinh viên và người đi làm không?', a: 'Có đầy đủ ca tối 19h30–21h30 và ca cuối tuần, đồng thời lưu video buổi học để xem lại.' },
            { q: 'Tôi muốn được tư vấn trực tiếp qua Zalo hoặc gọi điện trước được không?', a: 'Được, bạn có thể bấm nút Chat Zalo, Messenger hoặc Gọi Hotline nổi bên góc phải màn hình bất kỳ lúc nào.' }
          ]
        }
      },
      {
        id: 'lead_form', type: 'lead_form', enabled: true, title: 'Form Đăng ký tư vấn học thử',
        data: {
          heading: 'ĐĂNG KÝ TƯ VẤN LỘ TRÌNH & HỌC THỬ 1-1 MIỄN PHÍ',
          subtitle: 'Cố vấn học tập sẽ liên hệ qua Điện thoại / Zalo / Email theo khung giờ thuận tiện của bạn.'
        }
      }
    ]),
    JSON.stringify({
      showCart: false,
      showLeadForm: true,
      showZalo: true,
      zaloUrl: 'https://zalo.me/02473082882',
      showMessenger: true,
      messengerUrl: 'https://m.me/ulife.vn',
      showPhone: true,
      phoneNumber: '02473082882',
      showEmail: true,
      emailAddress: 'cskh@ulife.vn',
      showFloatingBar: true,
      formConfig: {
        submitText: 'ĐĂNG KÝ TƯ VẤN MIỄN PHÍ',
        showEmailField: true,
        showBranchField: true,
        showDateField: true,
        showPackageField: true,
        showNoteField: true,
        branches: ['Cơ sở Hà Nội (96 Thái Hà)', 'Cơ sở TP.HCM (312 Nguyễn Trãi)', 'Học Online Zoom'],
        packages: ['Lộ trình N5 Cơ Bản (4.500.000đ)', 'Lộ trình Giao Tiếp N5-N4 (6.900.000đ)', 'Trọn gói Du Học N5-N3 (14.900.000đ)']
      }
    }),
    JSON.stringify({
      metaTitle: 'Khóa Học Tiếng Nhật Giao Tiếp & JLPT N5-N3 | Ulife Academy',
      metaDescription: 'Học tiếng Nhật giao tiếp cùng giảng viên bản xứ, luyện thi JLPT N5-N3 và tư vấn du học Nhật Bản. Đăng ký test trình độ miễn phí ngay.',
      keywords: 'khóa học tiếng nhật, học tiếng nhật giao tiếp, luyện thi jlpt, tư vấn du học nhật',
      ogImage: 'assets/blog_kyoto.jpg',
      geoRegion: 'Hà Nội, TP. Hồ Chí Minh, Toàn quốc (Online)',
      geoAddress: 'Số 96 Thái Hà, Đống Đa, Hà Nội',
      aiSummary: 'Khóa học Tiếng Nhật N5-N3 tại Ulife Academy có lớp Offline Hà Nội/TP.HCM và Online, học phí từ 4.5 triệu, cam kết đầu ra.',
      fbPixelId: '', ga4Id: '', tiktokPixelId: ''
    }),
    615, 18, editorId
  );

  // 9. Seed sample Leads & Orders for CRM demo
  const insertLead = db.prepare(`
    INSERT INTO leads_orders (
      code, record_type, status, customer_name, customer_phone, customer_email, channel,
      landing_page_id, landing_page_slug, product_id, product_name, selected_package,
      branch, preferred_date, quantity, total_amount, note, utm_source, utm_campaign, assigned_to
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertLead.run(
    'UL-LEAD-001', 'lead', 'new', 'Nguyễn Thị Minh Châu', '0912345678', 'minhchau@gmail.com',
    'landing_form', lp1Id, 'tour-nhat-ban-mua-la-do', 'UL-TOUR-JP',
    'Tour Nhật Bản Mùa Lá Đỏ 5N4Đ', 'Tour Cung Đường Vàng 5N4Đ (28.990.000đ)',
    'Văn phòng Hà Nội (96 Thái Hà)', '2026-11-15', 4, 115960000,
    'Gia đình 4 người muốn hỏi thủ tục visa sớm và tư vấn qua Zalo.', 'facebook', 'tour-nhat-thu-2026', salesId
  );
  insertLead.run(
    'UL-ORD-002', 'order', 'contacted', 'Trần Quốc Hưng', '0987654321', 'hungtran@gmail.com',
    'landing_form', lp2Id, 'ao-khoac-chan-bong-ulife', '40006646',
    'Áo khoác chần bông nữ cổ cao siêu nhẹ Ulife', 'Combo 02 Áo Tiết Kiệm (1.290.000đ)',
    '', '', 1, 1290000,
    '1 áo Hồng Phấn size M + 1 áo Đen size L, giao giờ hành chính.', 'tiktok', 'flashsale-ao-phao', salesId
  );
  insertLead.run(
    'UL-LEAD-003', 'lead', 'qualified', 'Lê Hoàng Gia Huy', '0933221100', 'giahuy.edu@gmail.com',
    'landing_form', null, 'khoa-hoc-tieng-nhat-du-hoc', 'UL-EDU-JP01',
    'Khóa học Tiếng Nhật Giao Tiếp & Luyện Thi JLPT N5–N3', 'Trọn gói Du Học N5-N3 (14.900.000đ)',
    'Học Online Zoom', '2026-12-15', 1, 14900000,
    'Muốn đặt lịch test trình độ tối thứ 5 lúc 20h.', 'google', 'seo-khoa-hoc-tieng-nhat', salesId
  );

  // Initial audit log
  db.prepare(`
    INSERT INTO audit_logs (user_id, username, action, entity_type, entity_id, summary)
    VALUES (?, 'admin', 'system_init', 'database', 'v1', 'Khởi tạo hệ thống Ulife CMS & đồng bộ dữ liệu ban đầu')
  `).run(adminId);
}

module.exports = {
  ROOT_DIR,
  DATA_DIR,
  UPLOADS_DIR,
  EXPORTS_DIR,
  initDatabase
};
