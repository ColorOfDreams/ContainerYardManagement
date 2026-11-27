# Container Yard Management System

Hệ thống quản lý kho bãi container logistics: quản lý Warehouse, Container, Vehicle, Hợp đồng, Shipment, Gate-in/Gate-out, di chuyển nội bộ, đến Invoice/Payment.

## Kiến trúc

Backend là 1 service duy nhất (Management Service), 1 database Postgres:

- **Management Service** — CRUD nghiệp vụ: Warehouse, Contract, Shipment, Vehicle, Container, Yard Visit, Inspection, Movement, Event, Invoice, Payment.

```mermaid
flowchart TD
    Client["Client (Web / Mobile)"] -->|HTTPS| Mgmt["Management Service<br/>JWT/OAuth2 · Rate limit · CORS"]
    Mgmt -->|read/write| MgmtDB[("Postgres — management schema")]
    Mgmt -->|cache| Redis[("Redis")]
```

> Ghi chú: bản thiết kế trước đây có tách riêng 1 "Yard Optimize Service" để tối ưu vị trí lưu bãi (Slot Allocation) qua Message Broker. Phần này đã được **gộp lại vào Management** ở mức đơn giản (chỉ lưu vị trí, không có thuật toán tối ưu) để phù hợp phạm vi đồ án — xem `docs/` để biết chi tiết đã lược bỏ những gì.

## Tech stack

- Backend: NestJS (1 service), Postgres (1 database, schema `management`)
- Xác thực: JWT, RBAC (role/permission lưu trong DB)
- Cache: Redis (cho danh mục/báo cáo truy vấn nhiều)
- Containerization: Docker / Docker Compose
- API docs: Swagger / OpenAPI

## Cấu trúc thư mục

```
.
├── app/
│   ├── backend/
│   │   └── Management/   # Management Service (NestJS + pg) — Auth/RBAC, Contract, Warehouse, Vehicle...
│   └── frontend/
│       └── Managemnet/   # Giao diện web đơn giản (HTML/JS thuần, không cần build)
├── db/init/               # script SQL tạo schema Postgres (management)
├── docs/                  # tài liệu nội bộ (SRS, ERD, HLD, API spec, API_Guide.md, kịch bản báo cáo...), không push công khai
├── postman/               # collection/environment Postman để test API
├── tests/
├── docker-compose.yml
├── .env.example
└── README.md
```

## Chạy dự án

1. Tạo file cấu hình local (không commit):

   ```bash
   cp .env.example .env
   ```

2. Chạy hạ tầng (Postgres + Redis + Management Service):

   ```bash
   docker compose up -d --build
   ```

3. Schema (`management.*`) được tự tạo ngay từ lần đầu Postgres khởi động, qua các file SQL trong `db/init/` (không cần chạy migration thủ công). Lần chạy đầu tiên cần tạo tài khoản Admin — xem `BOOTSTRAP_ADMIN_EMAIL`/`BOOTSTRAP_ADMIN_PASSWORD` trong `.env`:

   ```bash
   docker compose exec management-service npm run db:seed
   ```

4. (Tuỳ chọn) Sinh sẵn dữ liệu demo/test — hàng ngàn dòng trải đều mọi bảng (Warehouse, Vehicle, Contract, Container, Shipment, Yard Visit, Inspection, Movement, Event, Invoice, Payment...) và 6 tài khoản theo từng role, để có dữ liệu thật ngay khi mở Swagger/Postman thay vì phải tạo tay:

   ```bash
   docker compose exec management-service npm run db:seed:fake
   ```

   Chạy lại nhiều lần sẽ cộng dồn thêm dữ liệu mới (không xoá dữ liệu cũ). Tài khoản demo dùng chung mật khẩu `Passw0rd1`:

   | Email | Role |
   |---|---|
   | `admin2@example.local` | ADMIN (full quyền) |
   | `dispatcher@example.local` | DISPATCHER |
   | `operator@example.local` | OPERATOR |
   | `inspector@example.local` | INSPECTOR |
   | `accountant@example.local` | ACCOUNTANT |
   | `viewer@example.local` | VIEWER |

5. (Tuỳ chọn) Nạp bộ dữ liệu có ID cố định để thử từng API trên Swagger. Tài khoản, ID và nội dung dán sẵn nằm ở [docs/Swagger_Test_Data.md](docs/Swagger_Test_Data.md):

   ```bash
   docker compose exec management-service npm run db:seed:swagger
   ```

   Chạy lại lệnh này để đưa bộ dữ liệu test về trạng thái ban đầu.

### Giao diện web

Giao diện đơn giản nằm ở [app/frontend/Managemnet/](app/frontend/Managemnet/) — HTML/CSS/JS thuần, không cần cài đặt hay build. Service đã bật CORS nên có thể mở thẳng `index.html` bằng trình duyệt, hoặc chạy một web server tĩnh bất kỳ:

```bash
cd app/frontend/Managemnet
python -m http.server 5500      # rồi mở http://localhost:5500
```

Đăng nhập bằng `admin2@example.local` / `Passw0rd1` (sau khi chạy `db:seed:fake`). Ô *API server* ở màn hình đăng nhập mặc định là `http://localhost:3001`. Giao diện gồm Tổng quan, Kho, Hợp đồng, Container, Phương tiện, Lô hàng, Lượt lưu bãi (gate-in → kiểm tra → staging → gate-out → close), Hoá đơn/Thanh toán, Di chuyển, Sự cố, Báo cáo (container quá free time, lịch lưu bãi, doanh thu) và quản trị Người dùng / Vai trò / Quyền. Tài liệu API chi tiết: [docs/API_Guide.md](docs/API_Guide.md).

### Các endpoint chính (Management Service — mặc định cổng `3001`, đổi qua `MANAGEMENT_SERVICE_PORT`)

3 endpoint dưới đây là điểm vào đặc biệt để **kiểm tra/test** service — không phải API nghiệp vụ như các route còn lại:

| Endpoint | Công dụng |
|---|---|
| [http://localhost:3001/health](http://localhost:3001/health) | Health check — service (và kết nối DB) đã sẵn sàng hay chưa; dùng cho Docker healthcheck/CI. |
| [http://localhost:3001/docs](http://localhost:3001/docs) | **Swagger UI** — giao diện xem và thử trực tiếp toàn bộ API (request/response mẫu, thử nhanh không cần Postman). Endpoint cần JWT thì bấm nút "Authorize" và dán access token lấy từ `POST /auth/login`. |
| [http://localhost:3001/docs-json](http://localhost:3001/docs-json) | **OpenAPI spec (JSON)** tự sinh từ code — dùng để import vào Postman (Import → Link), hoặc các công cụ sinh client/API doc khác. Luôn khớp 1-1 với API thật vì lấy trực tiếp từ decorator trong code, không cần đồng bộ tay. |

### Test tự động bằng Postman

[postman/ContainerYardManagement.postman_collection.json](postman/ContainerYardManagement.postman_collection.json) — import vào Postman rồi bấm **Run** (Collection Runner) để chạy tuần tự toàn bộ API hiện có (login → tạo permission/role/user/contract → activate/terminate → refresh/logout), tự lưu token và id giữa các bước, mỗi request có sẵn assertion pass/fail — không cần tự tay gọi và kiểm tra từng endpoint. Chạy ngoài Postman (CI/terminal) bằng [Newman](https://www.npmjs.com/package/newman):

```bash
npx newman run postman/ContainerYardManagement.postman_collection.json
```
