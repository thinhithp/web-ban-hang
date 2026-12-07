# Bộ Prompt & Hướng Dẫn Đóng Gói Giao Diện Ulife.vn Sang Figma

Tài liệu này đi kèm với bộ mã nguồn giao diện chuẩn **Ulife.vn** (Hệ sinh thái Thời trang, Mỹ phẩm, Đồ gia dụng, Tour du lịch & SEO/GEO Content Hub) trong thư mục `c:\Users\nqthinh1\Desktop\Project\figma\ulife-ui\`, bao gồm:
- `index.html` — Trang chủ tập trung quảng cáo sản phẩm (`Announcement Bar`, `Sticky Header + Mega Menu 5 mục`, `Hero Slider 3 slide sản phẩm`, `HÔM NAY MUA GÌ TẠI ULIFE?` 10 danh mục sản phẩm, `SẢN PHẨM ĐƯỢC YÊU THÍCH NHẤT`, `Dual Promo Mỹ phẩm & Gia dụng`, `SẢN PHẨM ƯU ĐÃI ĐỘC QUYỀN ONLINE`, khối phụ `GÓC TRẢI NGHIỆM U LIFE` dẫn sang Tour/Blog/Ảnh đẹp, `CHỨNG NHẬN CHÍNH HÃNG`, `Đối tác thương hiệu`, `4 Value Props`, `About Us Banner`, `Footer`).
- `category.html` — Trang Danh mục đa ngành (PLP): Lọc theo ngành hàng (`Thời trang`, `Mỹ phẩm & Skincare`, `Đồ gia dụng`, `Sức khỏe`) và tách riêng `Tour du lịch trong nước` / `Tour du lịch nước ngoài` dưới menu `U life`.
- `product.html` — Trang Chi tiết sản phẩm / Tour (PDP): Gallery `3:4`, Buy Box (SKU, Rating, Giá sale/gốc/% giảm, Màu/Phiên bản, Size/Lịch khởi hành, Stepper, Modal kích thước), Accordions, Carousel & Đánh giá.
- `blog.html` — Trang **Blog Du Lịch (SEO & GEO Hub)**: Tách riêng 2 tab **Cẩm nang & Kinh nghiệm** và **Phối đồ du lịch**, lọc điểm đến GEO (`Nhật Bản`, `Đà Lạt`, `Phú Quốc`, `Sa Pa`), khối **Tóm tắt chuẩn GEO & AI Overviews**, FAQ Schema và lưới sản phẩm gắn thẳng vào bài viết.
- `gallery.html` — Trang **Ảnh đẹp (Pinterest Masonry Layout)**: Lưới cột so le phong cách Pinterest 5 cột, nút `Lưu` ghim khi hover, thanh lọc/tìm kiếm gắn sticky và modal Lightbox **Shop-the-Pin** gắn thẻ sản phẩm trong ảnh.
- `cart.html`, `news.html` — Giỏ hàng/Thanh toán và Tin tức Ulife.

---

## 1. Prompt Chuẩn Để Đóng Gói / Dựng Lại Toàn Bộ Vào Figma (Dùng cho Antigravity / Figma MCP / Figma Make)

```text
Bạn là Senior Product Designer & Figma Design System Engineer.
Hãy đọc toàn bộ bộ mã nguồn giao diện Ulife.vn trong workspace hiện tại (`styles/tokens.css`, `styles/global.css`, `scripts/data.js`, `scripts/layout.js`, `index.html`, `category.html`, `product.html`, `blog.html`, `gallery.html`, `cart.html`, `news.html`) và dựng thành một Design System + Multi-Page Prototype hoàn chỉnh trên Figma cho hệ sinh thái **Ulife.vn** (khổ Desktop `1440px`, container nội dung `1205px`).

Yêu cầu kỹ thuật Figma:
1. Design Tokens (Variables & Styles):
   - Collection `Ulife Tokens`: `brand/red-primary (#C92127)`, `brand/red-dark (#A80F14)`, `brand/orange-badge (#FE4500)`, `bg/page (#FFFFFF)`, `bg/cream (#F7F0E4)`, `bg/surface (#F7F7F7)`, `bg/footer-dark (#0A0A0A)`, `text/primary (#1A1A1A)`, `text/secondary (#545454)`, `text/muted (#8C8C8C)`, `border/light (#E5E5E5)`.
   - Typography: Font `Be Vietnam Pro` với Text Styles cho Hero Heading (`32px ExtraBold`), Section Heading (`22px Bold`), Product Title (`13px Regular`), Sale Price (`15px Bold #C92127`), Old Price (`12px Strikethrough`), Nav (`13px SemiBold`), Blog/GEO Copy (`14px Regular`).

2. Components (Auto-Layout + Properties + Variants):
   - `Header/Desktop`: Announcement Bar (`40px`, `#C92127`) + Header Top (`63px`, `#F7F0E4`, Logo vector `ULIFE`, Search bar `680×40px`, Giỏ hàng/U life Hub) + Navigation Bar (`56px`, `#FFFFFF`, 5 mục chính gọn gàng: `Trang chủ`, `Sản phẩm ▾` [Thời trang, Mỹ phẩm, Đồ gia dụng, Sức khỏe], `U life ▾` [Tour du lịch, Blog du lịch, Ảnh đẹp], `Ưu đãi Hot`, `Tin tức` + biến thể `MegaMenu/Open`).
   - `ProductCard`: Ảnh `3:4`, Swatches tròn ring `#C92127`, Tên 2 dòng, Giá sale đỏ, Giá gốc gạch ngang + `-XX%`, Badge `Giá độc quyền Online` / `Ưu đãi Đặt Tour Online`.
   - `BlogCard` & `GEOAnswerBox`: Thẻ bài viết kèm badge vị trí `📍 GEO Region`, khối tóm tắt nhanh cho AI/GEO và FAQ.
   - `GalleryCard` & `ShopTheLookModal`: Ảnh `4:3` kèm tag sản phẩm gắn trực tiếp vào giỏ hàng/PDP.
   - `Footer/Desktop`: 5 cột thông tin + form đăng ký + QR App + COD/VNPAY + pháp nhân Ulife + Copyright bar đen `62px`.

3. Các Frame / Page cần tạo trong file Figma:
   - Page `01. Design System & Components`
   - Page `02. Trang Chủ (Homepage - 1440px)`
   - Page `03. Danh Mục Đa Ngành (PLP - 1440px)`
   - Page `04. Chi Tiết Sản Phẩm & Tour (PDP - 1440px)` + 2 overlay modals
   - Page `05. Blog Du Lịch & Thư Viện Ảnh Đẹp SEO/GEO (1440px)`: theo `blog.html` & `gallery.html`
   - Page `06. Trang Con (Cart, News - 1440px)`

4. Nạp toàn bộ hình ảnh từ thư mục `assets/` (bao gồm `ulife-logo.svg`, `ulife-logo-white.svg`, ảnh mỹ phẩm, gia dụng, tour, blog du lịch) lên các frame tương ứng và kiểm tra bằng `get_screenshot`.
```

---

## 2. Cách Đóng Gói & Đưa Vào Figma Nhanh (Không Cần Chờ Hạn Mức Figma MCP)

### Cách A: Import HTML trực tiếp thành layer Figma bằng plugin `html.to.design`
1. Mở terminal tại `c:\Users\nqthinh1\Desktop\Project\figma\ulife-ui` và chạy server tĩnh:
   ```powershell
   python -m http.server 8080
   ```
2. Trong Figma Desktop/Web, mở plugin **`html.to.design`** và import từng URL ở `1440px`:
   - `http://localhost:8080/index.html` (Trang chủ Ulife)
   - `http://localhost:8080/category.html` (Danh mục đa ngành: Thời trang, Mỹ phẩm, Gia dụng, Tour)
   - `http://localhost:8080/product.html?id=UL-TOUR-JP` hoặc `?id=40006646` (Chi tiết Tour / Sản phẩm)
   - `http://localhost:8080/blog.html` (Blog du lịch SEO/GEO)
   - `http://localhost:8080/gallery.html` (Sưu tầm ảnh đẹp Shop-the-Look)
   - `http://localhost:8080/cart.html`, `http://localhost:8080/news.html`

### Cách B: Đóng gói toàn bộ mã nguồn thành file `.zip`
Chạy lệnh PowerShell tại `c:\Users\nqthinh1\Desktop\Project\figma\ulife-ui`:
```powershell
Compress-Archive -Path .\index.html, .\category.html, .\product.html, .\blog.html, .\gallery.html, .\cart.html, .\stores.html, .\news.html, .\tracking.html, .\styles, .\scripts, .\assets, .\FIGMA_PACKAGING_PROMPT.md -DestinationPath .\ulife-ui-package.zip -Force
```
