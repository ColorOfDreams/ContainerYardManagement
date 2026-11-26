# Kịch bản báo cáo — Hệ thống quản lý kho bãi container

**Thời lượng:** khoảng 10–12 phút · **7 phần** · mỗi phần có *Nói* (ý chính, đọc thoải mái bằng lời của bạn) và *Chiếu* (màn hình cần mở).

| # | Phần | Thời gian |
|---|---|---|
| 1 | Giới thiệu bài toán | 1 phút |
| 2 | Những gì đã làm được | 1,5 phút |
| 3 | Cơ sở dữ liệu | 1,5 phút |
| 4 | Các bảng chính | 1,5 phút |
| 5 | API | 2 phút |
| 6 | Code | 1,5 phút |
| 7 | Demo giao diện + kết luận | 3 phút |

---

## Chuẩn bị trước giờ báo cáo (5 phút, làm trước)

```bash
cp .env.example .env                                   # nếu chưa có
docker compose up -d --build                           # Postgres + Redis + Management Service
docker compose exec management-service npm run db:seed
docker compose exec management-service npm run db:seed:fake   # dữ liệu demo
```

Mở sẵn 4 thứ để chuyển cửa sổ cho nhanh:

1. Giao diện: mở file `app/frontend/Managemnet/index.html` bằng trình duyệt (hoặc `python -m http.server 5500` trong thư mục đó rồi vào `http://localhost:5500`). Ô *API server* để `http://localhost:3001`.
2. Swagger: `http://localhost:3001/docs`
3. File `db/init/002-magement.sql` trong editor
4. Thư mục `app/backend/Management/src` trong editor

Đăng nhập thử một lần trước: `admin2@example.local` / `Passw0rd1`.

---

## 1. Giới thiệu bài toán (1 phút)

**Chiếu:** slide tiêu đề, hoặc trang Tổng quan của UI.

**Nói:**

- Cảng và bãi container có hàng trăm container ra vào mỗi ngày. Nếu quản lý bằng Excel thì rất khó trả lời ba câu hỏi: *container nào đang ở kho nào, container nào đã quá hạn miễn phí lưu bãi, và khách hàng phải trả bao nhiêu tiền.*
- Mỗi container đi qua một quy trình có nhiều bước: nhận lô hàng theo hợp đồng → xe đến cổng → kiểm tra → xếp vào kho → chờ xuất → rời bãi → tính tiền → thu tiền. Làm sai thứ tự (ví dụ cho xe ra khi chưa kiểm tra) sẽ gây tranh chấp.
- Mục tiêu của đồ án: xây một hệ thống backend **theo dõi trọn vòng đời một container trong bãi**, tự **ép đúng thứ tự nghiệp vụ**, tự **tính phí lưu bãi**, và có **phân quyền** theo vai trò.

---

## 2. Những gì đã làm được (1,5 phút)

**Chiếu:** một slide liệt kê, hoặc Swagger kéo xuống cho thấy danh sách nhóm API.

**Nói:**

- **Quản lý danh mục:** kho, hợp đồng, container, phương tiện.
- **Quản lý lô hàng:** lô hàng (shipment), container trong lô, hàng hoá.
- **Vòng đời lưu bãi (phần chính):** đặt lịch → xe đến (gate-in) → kiểm tra → vào kho → chuyển kho → staging → kiểm tra gate-out → xe rời bãi (gate-out) → đóng. Mỗi bước có điều kiện; sai trạng thái hệ thống báo lỗi `409`.
- **Kiểm tra và sự cố:** kiểm tra đạt/không đạt kéo theo hành động tự động: không đạt khi vào thì từ chối container, hư nặng thì đánh dấu container `DAMAGED`; có thể ghi sự cố như giữ hàng hải quan, tranh chấp.
- **Tài chính:** lập hoá đơn, **tự tính phí lưu bãi và phụ phí quá hạn**, ghi nhận thanh toán nhiều lần, báo cáo doanh thu và container quá hạn.
- **Bảo mật:** đăng nhập JWT có refresh token, quên mật khẩu, phân quyền **RBAC** (người dùng – vai trò – quyền) lưu trong database.
- **Hạ tầng:** đóng gói Docker Compose, tài liệu Swagger tự sinh, Postman collection, script sinh dữ liệu demo.
- **Giao diện web đơn giản** để thao tác toàn bộ luồng trên.

Con số để nhấn mạnh: **78 endpoint · 20 bảng · 44 quyền · 6 vai trò mẫu.**

---

## 3. Cơ sở dữ liệu (1,5 phút)

**Chiếu:** sơ đồ dưới đây (vẽ lại lên slide) hoặc file ERD `docs/SRS_ERD_Kho_bai_Container _v1.drawio`.

```
Warehouse ──< Contract ──< Shipment ──< ShipmentContainer >── Container
    │            │                            │  └──< Cargo
    │            │                            │
    │            └──< Invoice ──< Payment     └──< YardVisit ──< Inspection
    │                    │                           │ ├──< Movement >── Vehicle
    └────────────────────┼───────────────────────────┘ └──< Event
                         └── (hoá đơn gắn với YardVisit)
```

**Nói:**

- Dùng **PostgreSQL 16**, một schema duy nhất tên `management`. Script tạo bảng nằm ở `db/init/` và **tự chạy** ở lần khởi động đầu tiên của Postgres, nên không cần migration thủ công.
- Có thể đọc sơ đồ từ trái sang phải theo đúng nghiệp vụ: **Hợp đồng** của một kho sinh ra **Lô hàng**; lô hàng chứa nhiều **Container** (bảng nối `shipment_container` lưu số seal, trọng lượng); mỗi container trong lô có một hoặc nhiều **Lượt lưu bãi (Yard Visit)**. Từ Yard Visit phát sinh **Kiểm tra, Di chuyển, Sự cố, Hoá đơn**.
- Trạng thái dùng kiểu **ENUM của Postgres** (14 kiểu), nên database tự chặn giá trị sai.
- Có **index** cho các cột hay lọc (trạng thái, ngày, khoá ngoại) và **khoá ngoại** ở mọi quan hệ.
- Điểm thiết kế đáng nói: `free_time_days_snapshot` trong Yard Visit **chụp lại** số ngày miễn phí từ hợp đồng lúc tạo lượt. Sau này hợp đồng đổi điều khoản cũng không làm sai hoá đơn cũ.

---

## 4. Các bảng chính (1,5 phút)

**Chiếu:** bảng dưới đây (đưa lên slide), có thể mở `002-magement.sql` để chỉ vào bảng `yard_visit`.

**Nghiệp vụ — 13 bảng**

| Bảng | Vai trò | Cột đáng chú ý |
|---|---|---|
| `warehouse` | Kho | `capacity` (số lượt lưu bãi tối đa cùng lúc) |
| `contract` | Hợp đồng thuê kho | `unit_price`, `free_time_days`, `surcharge_rate`, `status` (Draft/Active/Expired/Terminated) |
| `container` | Danh mục container | `container_code` (duy nhất), `status` (AVAILABLE/MAINTENANCE/DAMAGED) |
| `vehicle` | Phương tiện | `plate_number` (duy nhất), `status` |
| `shipment` | Lô hàng | `shipper`, `consignee`, `carrier`, tàu/chuyến, `status` |
| `shipment_container` | Container thuộc lô | `seal_number`, `gross_weight_actual` |
| `cargo` | Hàng hoá trong container | `weight`, `is_hazardous`, nhiệt độ/độ ẩm |
| **`yard_visit`** | **Một lượt lưu bãi — bảng trung tâm** | `eta/etd/ata/atd`, `current_warehouse_id`, `free_time_days_snapshot`, `status` |
| `inspection` | Biên bản kiểm tra | `inspection_type`, `result`, `fail_reason` |
| `movement` | Lịch sử di chuyển | `movement_type`, kho đi/đến, `vehicle_id` |
| `event` | Sự cố | `event_type`, `resolution_status` |
| `invoice` | Hoá đơn | phí cơ bản, phụ phí, `total_amount`, `payment_status` |
| `payment` | Các lần thanh toán | `amount_paid`, `payment_method` |

**Phân quyền — 7 bảng:** `user`, `role`, `permission`, `user_role`, `role_permission` (hai bảng nối nhiều–nhiều), `refresh_token`, `password_reset_token`.

**Nói:**

- Bảng trung tâm là `yard_visit`; **trạng thái của nó chạy theo một đường thẳng**: `PLANNED → ARRIVED → IN_YARD → STAGING → DEPARTED → CLOSED`, và hai nhánh rẽ `CANCELLED`, `REJECTED`.
- Phân quyền theo mô hình chuẩn: người dùng có nhiều vai trò, vai trò có nhiều quyền. Mật khẩu và token đều **lưu dạng băm (bcrypt)**, không lưu nguyên văn.

---

## 5. API (2 phút)

**Chiếu:** Swagger `http://localhost:3001/docs`, kéo qua các nhóm; sau đó mở tài liệu `docs/API_Guide.md` mục 5.7 (Yard Visit).

**Nói:**

- API kiểu **REST, dữ liệu JSON**, xác thực bằng **JWT Bearer**. Có **78 endpoint** chia theo nhóm: auth, kho, hợp đồng, container, phương tiện, lô hàng, yard visit, kiểm tra, di chuyển, sự cố, hoá đơn, báo cáo, quản trị người dùng.
- Hai loại endpoint:
  - **CRUD thông thường:** `GET /contracts`, `POST /contracts`, `PATCH /contracts/{id}`…
  - **Endpoint hành động:** `POST /contracts/{id}/activate`, `POST /yard-visits/{id}/gate-in`, `/stage`, `/gate-out`… Trạng thái **không** sửa bằng `PATCH`, chỉ đổi qua các endpoint này để mỗi bước đều qua kiểm tra điều kiện.
- Mã lỗi có ý nghĩa: `400` dữ liệu sai, `401` chưa đăng nhập, `403` thiếu quyền, `404` không tìm thấy, **`409` sai trạng thái** (ví dụ gate-out khi chưa kiểm tra).

**Làm trực tiếp trên Swagger (30 giây):** bấm *Authorize* sau khi lấy token từ `POST /auth/login`, gọi `GET /warehouses`, rồi gọi `POST /yard-visits/{id}/gate-out` với một lượt đang `PLANNED` để cho thấy lỗi `409` với thông báo tiếng Việt rõ ràng.

**Ví dụ nên nhắc – tính phí tự động:** hợp đồng 100.000đ/ngày, miễn phí 3 ngày, hệ số phụ phí 0,5. Container nằm 5 ngày → phí cơ bản 500.000, quá hạn 2 ngày, phụ phí 100.000, **tổng 600.000**. Chỉ cần gọi `POST /invoices` với loại `StorageFee`.

---

## 6. Code (1,5 phút)

**Chiếu:** cây thư mục `app/backend/Management/src`, rồi mở `yard-visit/yard-visit.service.ts` ở hàm `gateOut`.

**Nói:**

- **Công nghệ:** NestJS (TypeScript), PostgreSQL qua thư viện `pg`, JWT + Passport, class-validator, Swagger, Docker.
- **Một service duy nhất**, chia theo module nghiệp vụ. Mỗi module có cùng ba lớp:
  - `controller` — khai báo đường dẫn và quyền cần có
  - `service` — viết nghiệp vụ và câu lệnh SQL
  - `dto` — mô tả và kiểm tra dữ liệu đầu vào
- **Ba lớp bảo vệ** mỗi request: `JwtAuthGuard` (đã đăng nhập chưa) → `PermissionsGuard` (có quyền không, tra từ database) → `ValidationPipe` (body có hợp lệ không, field lạ bị từ chối).
- **Ép đúng nghiệp vụ nằm ở service.** Ví dụ ở `gateOut`: chỉ cho chạy khi trạng thái là `STAGING` **và** đã có biên bản kiểm tra gate-out; nếu không thì ném lỗi `409`.
- **Giao dịch (transaction):** những thao tác ghi nhiều bảng như gate-out (tạo Movement + đổi trạng thái + trả kho) chạy trong một transaction để không bị dở dang.
- **Kiểm tra tác động dây chuyền** nằm ở `inspection.service.ts`: biên bản `GateIn` đạt → tự đưa lượt vào kho và ghi Movement; không đạt → tự từ chối và tạo sự cố; hư nặng → container `DAMAGED`.

---

## 7. Demo giao diện và kết luận (3 phút)

**Chiếu:** giao diện web (`index.html`).

**Nói ngắn:** "Đây là giao diện web đơn giản, viết bằng HTML/JavaScript thuần, gọi thẳng vào API vừa giới thiệu. Em sẽ chạy một container qua trọn vòng đời."

**Kịch bản demo (làm theo đúng thứ tự):**

| Bước | Thao tác trên UI | Điều cần nói |
|---|---|---|
| 1 | Đăng nhập `admin2@example.local` → mở **Tổng quan** | Số kho, container, lượt lưu bãi theo trạng thái; thanh lấp đầy từng kho; doanh thu và container quá hạn |
| 2 | Mở **Lượt lưu bãi**, chọn một dòng `PLANNED` (nếu không có thì bấm *+ Thêm mới*: chọn shipment → chọn container) | Một lượt lưu bãi vừa được lên lịch |
| 3 | Bấm **Gate-in (xe đến)** → trạng thái thành `ARRIVED` | Xe tới cổng, chưa được vào kho khi chưa kiểm tra |
| 4 | Bấm **Kiểm tra Gate-in**, chọn *Pass* + một kho → `IN_YARD` | Kiểm tra đạt thì **tự** gán kho và ghi lịch sử di chuyển |
| 5 | Bấm **Chi tiết** | Xem biên bản kiểm tra và lịch sử di chuyển vừa sinh ra |
| 6 | Bấm **Staging**, sau đó thử bấm **Gate-out** ngay | Hệ thống **từ chối** vì chưa có kiểm tra gate-out (thông báo lỗi đỏ hiện ở cuối màn hình) |
| 7 | Bấm **Kiểm tra Gate-out** (Pass) → **Gate-out** → **Đóng (Close)** | Qua đủ các bước thì container rời bãi, lượt lưu bãi `CLOSED` |
| 8 | Mở **Hoá đơn** → *+ Thêm mới*: loại `StorageFee (tự tính)`, chọn hợp đồng và lượt vừa đóng | Tiền lưu bãi **tự tính**, không nhập tay |
| 9 | Bấm **Thanh toán** → *+ Ghi nhận thanh toán*, sửa số tiền (đang mặc định là toàn bộ số còn lại) thành một khoản nhỏ hơn | Trạng thái chuyển `Partial`; trả đủ thì `Paid` |

**Phương án dự phòng nếu demo trực tiếp bị lỗi:** chuyển sang Swagger và gọi các endpoint tương ứng theo mục 6 của `docs/API_Guide.md` (có sẵn chuỗi lời gọi từ đầu đến cuối).

### Kết luận (30 giây)

- **Đã làm được:** backend đủ vòng đời container từ hợp đồng đến thu tiền, có kiểm soát trạng thái, tự tính phí, phân quyền RBAC, đóng gói Docker, có tài liệu và giao diện demo.
- **Hạn chế đã biết (nên nói thẳng):** chưa có phân trang và bộ lọc cho một số danh sách; chưa có bảng khách hàng (hiện chỉ lưu `customer_id`); quên mật khẩu mới in token ra log chứ chưa gửi email thật; bản tối ưu vị trí lưu bãi trong thiết kế ban đầu đã được lược bỏ; kiểm thử tự động mới dừng ở bộ Postman; giao diện ở mức đơn giản.
- **Hướng phát triển:** thêm bảng khách hàng và cổng khách xem container của mình, thuật toán gợi ý vị trí lưu bãi, gửi email/thông báo, phân trang và tìm kiếm phía server, kiểm thử tự động.

**Câu kết:** "Em xin cảm ơn thầy cô, em sẵn sàng trả lời câu hỏi."

---

## Câu hỏi có thể gặp (chuẩn bị sẵn)

| Câu hỏi | Gợi ý trả lời |
|---|---|
| Sao không dùng ORM (Prisma, TypeORM)? | Ban đầu dùng Prisma rồi chuyển sang `pg` thuần để viết SQL trực tiếp, kiểm soát câu lệnh và transaction rõ ràng; đổi lại phải tự map tên enum (xem `INVOICE_TYPE_DB` trong `invoice.service.ts`). |
| Sao `PATCH` không đổi được trạng thái? | Để mọi chuyển trạng thái bắt buộc đi qua endpoint có điều kiện, tránh sửa tuỳ tiện làm sai quy trình. |
| Phí lưu bãi tính thế nào? | Số ngày làm tròn lên (tối thiểu 1); phí cơ bản = đơn giá × số ngày; phụ phí = số ngày quá hạn × đơn giá × hệ số phụ phí. Công thức đầy đủ ở mục 7 của `API_Guide.md`. |
| Hai người cùng xếp container vào kho đầy thì sao? | Hiện kiểm tra sức chứa trước khi ghi nhưng chưa khoá hàng; trong trường hợp đồng thời có thể vượt sức chứa một đơn vị. Đây là hạn chế đã biết, có thể xử lý bằng khoá giao dịch hoặc ràng buộc ở database. |
| Bảo mật mật khẩu và token? | Mật khẩu và refresh token lưu băm bcrypt; refresh token dùng một lần (xoay vòng); đổi mật khẩu thì thu hồi toàn bộ phiên cũ. |
| Role demo ngoài Admin dùng được gì? | Hiện mới chỉ có quyền đọc hợp đồng; Admin gán thêm quyền qua `PATCH /roles/{id}`. |
