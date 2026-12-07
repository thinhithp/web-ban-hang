(function () {
  function renderHeader() {
    const host = document.getElementById('tl-header-root');
    if (!host) return;

    const currentPath = window.location.pathname || '/';
    const navHtml = window.TL_DATA.navItems.map(item => {
      const isActive = item.href === '/'
        ? currentPath === '/'
        : (currentPath === item.href || currentPath.startsWith(item.href + '/'));
      const megaHtml = item.mega ? `
        <div class="tl-mega-menu">
          ${item.mega.map(col => `
            <div class="tl-mega-col">
              <h4>${col.title}</h4>
              <ul>${col.links.map(l => {
                const text = typeof l === 'string' ? l : l.label;
                const url = typeof l === 'string' ? item.href : l.href;
                return `<li><a href="${url}">${text}</a></li>`;
              }).join('')}</ul>
            </div>
          `).join('')}
        </div>
      ` : '';
      return `<li class="tl-nav-item"><a class="tl-nav-link ${isActive ? 'active' : ''}" href="${item.href}">${item.label}${item.mega ? ' ▾' : ''}</a>${megaHtml}</li>`;
    }).join('');

    host.innerHTML = `
      <div class="tl-announcement">
        <a href="/uu-dai-online">
          <span>ULIFE MEGA SALE: THỜI TRANG • MỸ PHẨM • ĐỒ GIA DỤNG GIẢM ĐẾN 40%</span>
          <span>&lt;&lt; MUA SẮM NGAY &gt;&gt;</span>
        </a>
      </div>
      <header class="tl-sticky-header">
        <div class="tl-header-top">
          <div class="tl-container tl-header-top-inner">
            <a class="tl-logo" href="/" title="Ulife.vn - Mua sắm đa ngành & Trải nghiệm Du lịch">
              <img src="/assets/ulife-logo.svg" alt="Ulife - Thời trang, Mỹ phẩm, Đồ gia dụng & Tour du lịch" />
            </a>
            <form class="tl-search-form" id="tl-search-form">
              <input type="text" id="tl-search-input" placeholder="Tìm thời trang, mỹ phẩm, đồ gia dụng, tour du lịch..." autocomplete="off" />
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
              <a class="tl-action-link" href="/blog" title="U life: Tour, Blog Du lịch & Ảnh đẹp">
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
            <ul class="tl-nav-list">${navHtml}</ul>
          </div>
        </nav>
      </header>
    `;

    const form = document.getElementById('tl-search-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const q = (document.getElementById('tl-search-input')?.value || '').trim();
        window.location.href = `/tim-kiem?q=${encodeURIComponent(q)}`;
      });
    }
    window.updateCartBadge();
  }

  function renderFooter() {
    const host = document.getElementById('tl-footer-root');
    if (!host) return;
    host.innerHTML = `
      <footer class="tl-footer">
        <div class="tl-container tl-footer-main">
          <div class="tl-footer-grid">
            <div class="tl-footer-col">
              <h3>U LIFE</h3>
              <ul>
                <li><a href="/san-pham/tour-du-lich">Tour du lịch trọn gói U life</a></li>
                <li><a href="/san-pham/giao-duc">Khóa học &amp; Tư vấn Giáo dục</a></li>
                <li><a href="/blog">Blog Du Lịch (SSR SEO/GEO)</a></li>
                <li><a href="/anh-dep">Bộ sưu tập Ảnh đẹp &amp; Lookbook</a></li>
                <li><a href="/tin-tuc">Tin tức &amp; Sự kiện Ulife</a></li>
              </ul>
              <div class="tl-social-block">
                <h3>Kết nối với ULIFE</h3>
                <div class="tl-social-row">
                  <a class="tl-social-icon" style="background:#111" href="#tiktok" title="TikTok Ulife">TT</a>
                  <a class="tl-social-icon" style="background:#1877F2" href="#fb" title="Facebook Ulife">f</a>
                  <a class="tl-social-icon" style="background:#0068FF" href="#zalo" title="Zalo OA Ulife">Zalo</a>
                  <a class="tl-social-icon" style="background:#FF0000" href="#yt" title="YouTube Ulife">▶</a>
                  <a href="/blog" style="font-size:11px;font-weight:700;color:#C92127;line-height:1.2">Ulife<br>Travel</a>
                </div>
              </div>
            </div>
            <div class="tl-footer-col">
              <h3>SẢN PHẨM</h3>
              <ul>
                <li><a href="/san-pham/quan-ao">Thời trang Thu Đông &amp; Chống nắng</a></li>
                <li><a href="/san-pham/my-pham">Mỹ phẩm &amp; Chăm sóc da Nhật Bản</a></li>
                <li><a href="/san-pham/gia-dung">Đồ gia dụng &amp; Tiện ích sống xanh</a></li>
                <li><a href="/san-pham">Danh mục phân cấp SSR</a></li>
                <li><a href="/uu-dai-online">Ưu đãi Hot Online</a></li>
              </ul>
            </div>
            <div class="tl-footer-col">
              <h3>CHÍNH SÁCH &amp; HỖ TRỢ</h3>
              <ul>
                <li><a href="/gio-hang">Giỏ hàng &amp; Phương thức thanh toán</a></li>
                <li><a href="/tra-cuu-don-hang">Tra cứu đơn hàng &amp; Booking Tour</a></li>
                <li><a href="/cua-hang">Hệ thống cửa hàng Ulife</a></li>
                <li><a href="/blog">Hướng dẫn chọn đồ &amp; Đặt tour</a></li>
                <li><a href="/tin-tuc">Chính sách đổi trả &amp; bảo mật</a></li>
              </ul>
            </div>
            <div class="tl-footer-col">
              <h3>LIÊN HỆ ULIFE</h3>
              <ul>
                <li>Tư vấn mua hàng &amp; Tour: <strong>024 7308 2882</strong></li>
                <li>Khiếu nại và bảo hành: <strong>024 7300 6999</strong></li>
                <li>Email: cskh@ulife.vn</li>
                <li>Thời gian hỗ trợ: 8h30 – 21h30 hàng ngày.</li>
              </ul>
            </div>
            <div class="tl-footer-col">
              <h3>ĐĂNG KÝ NHẬN TIN TỪ ULIFE</h3>
              <form class="tl-newsletter-form" id="tl-newsletter-form">
                <input type="email" placeholder="Nhập địa chỉ Email" required />
                <button type="submit">Đăng ký</button>
              </form>
              <div class="tl-app-promo">
                Cài App Ulife nhận <span>Ưu đãi 50% Sinh Nhật</span><br />
                Tích Điểm Mua Sắm &amp; Đặt Tour
              </div>
              <div class="tl-qr-apps">
                <img class="qr" src="/assets/qrcode.jpg" alt="QR Tải App Ulife" />
                <div class="tl-store-badges">
                  <img src="/assets/app_store.svg" alt="App Store" />
                  <img src="/assets/google_play.svg" alt="Google Play" />
                </div>
              </div>
              <div class="tl-payment-title">Chúng tôi kết nối thanh toán qua</div>
              <div class="tl-payment-row">
                <img src="/assets/cod.svg" alt="Thanh toán khi nhận hàng COD" />
                <img src="/assets/vnpay.svg" alt="VNPAY QR" />
              </div>
            </div>
          </div>
          <hr class="tl-footer-divider" />
          <div class="tl-footer-legal">
            <div class="tl-footer-legal-info">
              <strong>CÔNG TY CỔ PHẦN THƯƠNG MẠI &amp; TRẢI NGHIỆM ULIFE</strong>
              Địa chỉ: Tầng 6, số 96 Thái Hà, Phường Đống Đa, Thành phố Hà Nội, Việt Nam.<br />
              Mã số thuế: 0109749326, ngày cấp ĐKKD 29/04/2021. &nbsp;&nbsp; Nơi cấp: Sở kế hoạch và đầu tư thành phố Hà Nội.<br />
              Điện thoại: 024.7300.6999 &nbsp;&nbsp; Email: cskh@ulife.vn
            </div>
            <div class="tl-bct-badge">
              <img src="/assets/bocongthuong.png" alt="Đã thông báo Bộ Công Thương" />
            </div>
          </div>
        </div>
        <div class="tl-footer-bottom">
          <div class="tl-container tl-footer-bottom-inner">
            <img src="/assets/ulife-logo-white.svg" alt="Ulife.site" />
            <div class="tl-footer-copy">
              <div>Copyright © 2014-2026 Ulife.site All Rights Reserved.</div>
              <div>Nội dung và hình ảnh trên website do con người sáng tạo, có thể được hỗ trợ bởi AI.</div>
            </div>
          </div>
        </div>
      </footer>
      <button class="tl-floating-contact" type="button" onclick="window.TL_HELPERS.showToast('Hotline hỗ trợ Ulife: 024 7308 2882 (Zalo OA Ulife)')">
        <span>Zalo</span>
        <span>Hotline</span>
      </button>
    `;

    const nf = document.getElementById('tl-newsletter-form');
    if (nf) {
      nf.addEventListener('submit', (e) => {
        e.preventDefault();
        window.TL_HELPERS.showToast('Đăng ký nhận ưu đãi Ulife thành công!');
        nf.reset();
      });
    }
  }

  window.updateCartBadge = function () {
    const el = document.getElementById('tl-cart-count');
    if (!el) return;
    const total = window.TL_HELPERS.getCart().reduce((s, x) => s + (x.qty || 1), 0);
    el.textContent = String(total);
  };

  window.renderProductCard = function (p) {
    const card = document.createElement('article');
    card.className = 'tl-product-card';
    const priceStr = p.priceDisplay || window.TL_HELPERS.formatVND(p.salePrice);
    const compareStr = p.comparePrice && p.comparePrice > p.salePrice ? window.TL_HELPERS.formatVND(p.comparePrice) : '';

    const prodUrl = p.ssrUrl || (p.slug ? `/san-pham/chi-tiet/${p.slug}` : `/san-pham/chi-tiet/${p.id}`);
    const resolveImg = (u) => (!u ? '/assets/hero_ulife_1.jpg' : (/^(https?:\/\/|data:|\/)/i.test(u) ? u : '/' + u));

    card.innerHTML = `
      <a class="tl-card-img" href="${prodUrl}" title="${p.name}">
        <img src="${resolveImg(p.mainImg)}" alt="${p.name}" loading="lazy" />
      </a>
      <div class="tl-swatch-list">
        ${(p.swatches || []).map((sw, idx) => `
          <button class="tl-swatch-dot ${idx === 0 ? 'active' : ''}" type="button" title="${sw.name}" data-img="${resolveImg(sw.img)}">
            <img src="${resolveImg(sw.thumb)}" alt="${sw.name}" />
          </button>
        `).join('')}
      </div>
      <a class="tl-card-title" href="${prodUrl}">${p.name}</a>
      <div class="tl-card-sale-price">${priceStr}</div>
      <div class="tl-card-compare-row">
        ${compareStr ? `<span class="tl-card-compare-price">${compareStr}</span>` : ''}
        ${p.discountPct ? `<span class="tl-card-discount">-${p.discountPct}%</span>` : ''}
      </div>
      ${p.oldListPrice ? `<div class="tl-card-old-price">Giá niêm yết cũ : ${window.TL_HELPERS.formatVND(p.oldListPrice)}</div>` : ''}
      ${p.onlineExclusive ? `
        <div class="tl-online-badge">
          <img src="/assets/sale-online.svg" alt="" />
          <span>${p.group === 'tour-du-lich' ? 'Ưu đãi Đặt Tour Online' : 'Giá độc quyền Online'}</span>
        </div>
      ` : ''}
      ${p.landingPageSlug ? `<a href="/lp/${p.landingPageSlug}" style="display:inline-block;margin-top:6px;font-size:11.5px;font-weight:700;color:#C92127;background:#FEF2F2;padding:4px 8px;border-radius:4px">✦ Xem Landing Page</a>` : ''}
    `;

    card.querySelectorAll('.tl-swatch-dot').forEach(btn => {
      btn.addEventListener('click', () => {
        card.querySelectorAll('.tl-swatch-dot').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const imgEl = card.querySelector('.tl-card-img img');
        if (imgEl && btn.dataset.img) imgEl.src = btn.dataset.img;
      });
    });

    return card;
  };

  document.addEventListener('DOMContentLoaded', () => {
    renderHeader();
    renderFooter();
  });
})();
