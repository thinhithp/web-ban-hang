# Ulife.vn Full-Stack CMS, Hierarchical Taxonomy & Landing Page Builder (SSR • SEO • GEO)

Hệ thống Web & Quản trị hoàn chỉnh (Backend API + SQLite Database + Server-Side Rendering + Admin CMS + CRM) được tích hợp trực tiếp vào `ulife-ui`.

## 1. Tính năng cốt lõi

- **Cây Danh mục & Tag phân cấp N-cấp (Hierarchical Taxonomy):**
  - Hỗ trợ phân cấp không giới hạn độ sâu cho **Sản phẩm**, **Blog**, **Ảnh Lookbook** và **GEO**, ví dụ: `/san-pham/quan-ao/ao/ao-dai-tay/ao-dai-tay-nam`.
  - Gắn tag ở cấp lá sẽ **tự động hiển thị ở mọi cấp cha**, tự sinh Breadcrumb, Schema `BreadcrumbList` và URL SSR chuẩn SEO.
  - Mỗi nhánh danh mục sản phẩm có thể khai báo **bộ thông số kỹ thuật mẫu** tự kế thừa xuống cấp con.
- **Quản trị Nội dung đầy đủ (CRUD):**
  - **Sản phẩm / Tour / Khóa học:** Giá, biến thể, thư viện ảnh, bài viết chi tiết, bảng thông số kỹ thuật động, SEO/GEO AI Summary, FAQ Schema.
  - **Blog & Tin tức:** Gắn tag phân cấp, liên kết sản phẩm liên quan, hộp tóm tắt chuẩn AI/GEO, FAQ Schema.
  - **Thư viện Media & Lookbook:** Upload ảnh trực tiếp lên `/uploads/`, tái sử dụng trên toàn hệ thống.
- **Trình tạo Landing Page theo mẫu (Ads • SEO • GEO):**
  - **4 Mẫu giao diện dựng sẵn:**
    1. `spa-storytelling` — Storytelling & Tư vấn cao cấp (chuẩn bố cục `spaasia.giaodien.asia`)
    2. `ads-flashsale` — Chạy Ads & Chốt đơn nhanh E-commerce
    3. `edu-travel-consult` — Giáo dục / Khóa học / Tư vấn 1-1
    4. `seo-geo-deep` — Chuyên sâu SEO/GEO & So sánh kỹ thuật
  - **Bật / Ẩn linh hoạt từng kênh chuyển đổi:** Giỏ hàng, Form đăng ký tư vấn (tùy chỉnh từng trường Email/Chi nhánh/Gói/Ngày hẹn), Chat Zalo, Chat Messenger, Gọi Hotline, Gửi Email, Thanh liên hệ nổi (Floating Bar).
  - **Live SSR Preview (Desktop & Mobile)**, xuất bản URL riêng `/lp/<slug>` và **Xuất HTML tĩnh** 1 click (`exports/<slug>.html`).
- **SSR Chuẩn SEO & GEO thật:**
  - HTML render đầy đủ từ server cho `/lp/:slug`, `/san-pham/...`, `/blog/...`.
  - Tích hợp sẵn Meta OpenGraph, JSON-LD (`Product`, `Course`, `Offer`, `FAQPage`, `Article`, `BreadcrumbList`, `LocalBusiness`), `/sitemap.xml`, `/robots.txt` và `/llms.txt` (GEO).
- **Quản lý Đơn hàng & Lead Tư vấn (CRM):**
  - Thu nhận tự động từ Form Landing Page (kèm `utm_source`, `utm_medium`, `utm_campaign`) và Giỏ hàng `cart.html`.
  - Pipeline trạng thái (`Mới nhận` → `Đã liên hệ` → `Tiềm năng` → `Đã chốt` → `Hủy`), phân công nhân viên, ghi chú chăm sóc và xuất CSV.
- **Phân quyền Nhân viên (RBAC) & Audit Log:**
  - `super_admin` (Quản trị tối cao), `editor` (Biên tập & xuất bản), `author` (Đăng bài nháp/chờ duyệt), `sales` (Xử lý đơn/lead CRM).

## 2. Yêu cầu môi trường & Khởi chạy

- **Node.js ≥ 22.5.0** (sử dụng module tích hợp sẵn `node:sqlite`).
- Tùy chọn tạo file `.env` từ `.env.example` (hệ thống tự động nạp `.env` khi khởi động). Trên môi trường Production cần đặt `NODE_ENV=production` và đổi `JWT_SECRET` sang chuỗi ngẫu nhiên mạnh.

```powershell
npm install
npm start
```

Mở trình duyệt:
- Website chính (đồng bộ live từ CMS): `http://localhost:3080/`
- Trang quản trị CMS: `http://localhost:3080/admin`
- Landing Page mẫu SpaAsia (Tour Nhật Bản): `http://localhost:3080/lp/tour-nhat-ban-mua-la-do`
- Landing Page mẫu Giáo dục (Tư vấn): `http://localhost:3080/lp/khoa-hoc-tieng-nhat-du-hoc`
- Landing Page mẫu Chạy Ads (Quần áo): `http://localhost:3080/lp/ao-khoac-chan-bong-ulife`
- SSR Tag 5 cấp: `http://localhost:3080/san-pham/quan-ao/ao/ao-dai-tay/ao-dai-tay-nam`

## 3. Tài khoản thử nghiệm phân quyền (RBAC)

| Vai trò | Username | Mật khẩu | Quyền chính |
|---|---|---|---|
| Super Admin | `admin` | `Admin@123` | Toàn quyền + quản lý nhân viên & cài đặt |
| Biên tập viên | `editor` | `Editor@123` | CRUD & xuất bản Danh mục, Sản phẩm, Blog, LP, Media |
| Nhân viên đăng bài | `author` | `Author@123` | Tạo & sửa bài/sản phẩm/LP ở trạng thái Nháp / Chờ duyệt |
| Tư vấn & CSKH | `sales` | `Sales@123` | Xem, xử lý, phân công & xuất CSV Đơn hàng / Lead |

## 4. Chạy kiểm thử tự động

```powershell
npm test
```
