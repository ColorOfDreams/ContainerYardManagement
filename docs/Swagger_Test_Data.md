# Dữ liệu test trên Swagger

Tài liệu này cung cấp tài khoản, ID và nội dung dán sẵn để thử toàn bộ API tại [http://localhost:3001/docs](http://localhost:3001/docs). Dữ liệu tương ứng do script [seed-swagger.js](../app/backend/Management/db/seed-swagger.js) nạp vào database.

## 1. Nạp dữ liệu

Chạy ở thư mục gốc của dự án:

```bash
docker compose up -d --build
docker compose exec management-service npm run db:seed
docker compose exec management-service npm run db:seed:swagger
```

Nếu hệ thống đang chạy dưới tên project khác, thêm `-p <tên project>` vào các lệnh trên.

Mỗi API đổi trạng thái chỉ chạy được một lần trên cùng một bản ghi (ví dụ đã gate-in thì không gate-in lại được). Muốn thử lại từ đầu, chạy lại lệnh `db:seed:swagger`. Script đưa bộ dữ liệu test về ban đầu, xoá những gì phát sinh quanh các bản ghi test và không đụng tới dữ liệu khác.

## 2. Đăng nhập và Authorize

1. Mở `POST /auth/login`, bấm Try it out, dán nội dung dưới đây rồi bấm Execute.

```json
{ "email": "swagger@example.local", "password": "Passw0rd1" }
```

2. Copy giá trị `accessToken` trong kết quả, không lấy dấu ngoặc kép.
3. Bấm nút Authorize ở góc trên bên phải, dán token (không gõ chữ `Bearer`), bấm Authorize rồi Close.

Token hết hạn sau 15 phút. Gặp lỗi 401 thì đăng nhập lại.

| Tài khoản (mật khẩu `Passw0rd1`) | Dùng để |
|---|---|
| `swagger@example.local` | Toàn quyền, dùng cho mọi API |
| `swagger.viewer@example.local` | Chỉ xem hợp đồng, thử lỗi 403 |
| `swagger.target@example.local` | Bản ghi để thử xem, sửa, xoá người dùng |
| `swagger.reset@example.local` | Thử quên và đặt lại mật khẩu |

## 3. Bảng ID

Phần đầu của ID cho biết loại dữ liệu, số cuối là số thứ tự.

| Dữ liệu | ID | Trạng thái ban đầu |
|---|---|---|
| Kho Test A | `10000000-0000-4000-8000-000000000001` | đang chứa 4 lượt lưu bãi |
| Kho Test B | `10000000-0000-4000-8000-000000000002` | trống, đích để chuyển kho |
| Xe 99C-00001 | `20000000-0000-4000-8000-000000000001` | AVAILABLE |
| Xe 99C-00002 | `20000000-0000-4000-8000-000000000002` | AVAILABLE |
| Xe 99C-00003 | `20000000-0000-4000-8000-000000000003` | MAINTENANCE |
| Hợp đồng 1 | `30000000-0000-4000-8000-000000000001` | Active, đơn giá 100, miễn phí 5 ngày, phụ phí 0.1 |
| Hợp đồng 2 | `30000000-0000-4000-8000-000000000002` | Draft |
| Hợp đồng 3 | `30000000-0000-4000-8000-000000000003` | Active |
| Khách hàng | `c0000000-0000-4000-8000-000000000001` | chỉ là mã, không có bảng riêng |
| Container TSTU0000011 | `40000000-0000-4000-8000-000000000011` | AVAILABLE, chưa vào lô hàng |
| Container TSTU0000012 | `40000000-0000-4000-8000-000000000012` | AVAILABLE |
| Container TSTU0000013 | `40000000-0000-4000-8000-000000000013` | MAINTENANCE |
| Container TSTU0000014 | `40000000-0000-4000-8000-000000000014` | AVAILABLE |
| Lô hàng 1 | `50000000-0000-4000-8000-000000000001` | Planned |
| Lô hàng 2 | `50000000-0000-4000-8000-000000000002` | Arrived |
| Lô hàng 3 | `50000000-0000-4000-8000-000000000003` | In Transit |
| Container trong lô 4 | `60000000-0000-4000-8000-000000000004` | đã có hàng hoá |
| Container trong lô 10 | `60000000-0000-4000-8000-000000000010` | chưa có lượt lưu bãi |
| Lượt lưu bãi 1 | `70000000-0000-4000-8000-000000000001` | PLANNED, để gate-in |
| Lượt lưu bãi 2 | `70000000-0000-4000-8000-000000000002` | PLANNED, để huỷ |
| Lượt lưu bãi 4 | `70000000-0000-4000-8000-000000000004` | ARRIVED, để kiểm tra Gate-in |
| Lượt lưu bãi 5 | `70000000-0000-4000-8000-000000000005` | IN_YARD 20 ngày, để chuyển kho |
| Lượt lưu bãi 6 | `70000000-0000-4000-8000-000000000006` | IN_YARD, để chuyển sang STAGING |
| Lượt lưu bãi 7 | `70000000-0000-4000-8000-000000000007` | STAGING, để gate-out |
| Lượt lưu bãi 8 | `70000000-0000-4000-8000-000000000008` | DEPARTED, để đóng và tính phí |
| Lượt lưu bãi 9 | `70000000-0000-4000-8000-000000000009` | IN_YARD, đang bị hải quan giữ |
| Sự cố 1 | `90000000-0000-4000-8000-000000000001` | Customs Hold, Open |
| Hoá đơn 1 | `a0000000-0000-4000-8000-000000000001` | Storage Fee 1000, Unpaid |
| Hoá đơn 2 | `a0000000-0000-4000-8000-000000000002` | Deposit 500, Paid |
| Người dùng Target | `d0000000-0000-4000-8000-000000000003` | đang hoạt động |
| Vai trò SWAGGER_ROLE | `e0000000-0000-4000-8000-000000000002` | chưa gán cho ai |
| Quyền swagger:test | `f0000000-0000-4000-8000-000000000001` | chưa gán cho vai trò nào |

## 4. Giá trị dán sẵn cho từng API

Làm theo thứ tự từ trên xuống thì mọi API đều trả đúng mã ghi sau mũi tên. Dòng chữ đơn (ví dụ `warehouseId`) là tên ô trên Swagger, khối bên dưới là giá trị dán vào ô đó. Khối `json` dán vào ô Request body. API không có khối nào thì chỉ cần bấm Execute.

### 4.1. Kiểm tra hệ thống và xác thực

#### `GET /health` → 200

#### `POST /auth/login` → 200

```json
{ "email": "swagger@example.local", "password": "Passw0rd1" }
```

#### `POST /auth/refresh` → 200

Mỗi refresh token chỉ dùng được một lần. Kết quả trả về cặp token mới.

```json
{ "refreshToken": "<refreshToken lấy từ bước đăng nhập>" }
```

#### `POST /auth/forgot-password` → 204

Hệ thống chưa gửi email thật, token được ghi ra log. Lấy token bằng lệnh `docker compose logs management-service` (dòng có chữ `[DEV] Reset password token`).

```json
{ "email": "swagger.reset@example.local" }
```

#### `POST /auth/reset-password` → 204

```json
{ "token": "<token lấy từ log>", "newPassword": "NewPassw0rd1" }
```

### 4.2. Kho

#### `POST /warehouses` → 201

```json
{ "name": "Kho Test Moi", "address": "Hai Phong", "capacity": 80 }
```

#### `GET /warehouses` → 200

#### `GET /warehouses/{warehouseId}` → 200

`warehouseId`

```
10000000-0000-4000-8000-000000000001
```

#### `PATCH /warehouses/{warehouseId}` → 200

`warehouseId`

```
10000000-0000-4000-8000-000000000001
```

```json
{ "address": "Cat Lai, Thu Duc, TP.HCM", "capacity": 120 }
```

#### `GET /warehouses/{warehouseId}/occupancy` → 200

Kết quả ban đầu: `occupied` bằng 4.

`warehouseId`

```
10000000-0000-4000-8000-000000000001
```

### 4.3. Phương tiện

#### `POST /vehicles` → 201

```json
{ "plateNumber": "99C-90001", "vehicleType": "Xe tải", "capacity": 20000 }
```

#### `GET /vehicles` → 200

`status`

```
AVAILABLE
```

#### `GET /vehicles/{vehicleId}` → 200

`vehicleId`

```
20000000-0000-4000-8000-000000000001
```

#### `PATCH /vehicles/{vehicleId}` → 200

`vehicleId`

```
20000000-0000-4000-8000-000000000001
```

```json
{ "vehicleType": "Xe đầu kéo", "capacity": 32000 }
```

#### `POST /vehicles/{vehicleId}/maintenance` → 201

`vehicleId`

```
20000000-0000-4000-8000-000000000002
```

#### `POST /vehicles/{vehicleId}/available` → 201

`vehicleId`

```
20000000-0000-4000-8000-000000000003
```

### 4.4. Container

#### `POST /containers` → 201

```json
{ "containerCode": "TSTU9000001", "containerType": "Reefer", "sizeTypeCode": "40RF", "tareWeight": 4200, "maxGrossWeight": 32500 }
```

#### `GET /containers` → 200

#### `GET /containers/{containerId}` → 200

`containerId`

```
40000000-0000-4000-8000-000000000011
```

#### `PATCH /containers/{containerId}` → 200

`containerId`

```
40000000-0000-4000-8000-000000000011
```

```json
{ "containerType": "Open Top", "maxPayload": 28000 }
```

#### `POST /containers/{containerId}/maintenance` → 201

`containerId`

```
40000000-0000-4000-8000-000000000012
```

#### `POST /containers/{containerId}/available` → 201

`containerId`

```
40000000-0000-4000-8000-000000000013
```

#### `POST /containers/{containerId}/damage` → 201

`containerId`

```
40000000-0000-4000-8000-000000000014
```

### 4.5. Hợp đồng

#### `POST /contracts` → 201

```json
{
  "warehouseId": "10000000-0000-4000-8000-000000000001",
  "customerId": "c0000000-0000-4000-8000-000000000001",
  "effectiveDate": "2026-01-01",
  "expiryDate": "2027-12-31",
  "unitPrice": 150,
  "freeTimeDays": 7,
  "surchargeRate": 0.05,
  "paymentTerms": "Net 30"
}
```

#### `GET /contracts` → 200

#### `GET /contracts/{contractId}` → 200

`contractId`

```
30000000-0000-4000-8000-000000000001
```

#### `PATCH /contracts/{contractId}` → 200

`contractId`

```
30000000-0000-4000-8000-000000000002
```

```json
{ "unitPrice": 130, "paymentTerms": "Net 45" }
```

#### `POST /contracts/{contractId}/activate` → 201

Draft chuyển sang Active.

`contractId`

```
30000000-0000-4000-8000-000000000002
```

#### `POST /contracts/{contractId}/terminate` → 201

Active chuyển sang Terminated.

`contractId`

```
30000000-0000-4000-8000-000000000003
```

### 4.6. Lô hàng và hàng hoá

#### `POST /shipments` → 201

Chỉ tạo được lô hàng cho hợp đồng đang Active.

```json
{
  "contractId": "30000000-0000-4000-8000-000000000001",
  "shipper": "Dai Duong Export",
  "consignee": "An Binh Corp",
  "carrier": "MSC",
  "origin": "Busan",
  "loadingPort": "Busan",
  "dischargePort": "Cai Mep",
  "vessel": "MSC 202",
  "voyage": "V202S"
}
```

#### `GET /shipments` → 200

#### `GET /shipments/{shipmentId}` → 200

`shipmentId`

```
50000000-0000-4000-8000-000000000001
```

#### `PATCH /shipments/{shipmentId}` → 200

`shipmentId`

```
50000000-0000-4000-8000-000000000001
```

```json
{ "vessel": "Maersk 303", "voyage": "V303E" }
```

#### `POST /shipments/{shipmentId}/containers` → 201

`shipmentId`

```
50000000-0000-4000-8000-000000000001
```

```json
{ "containerId": "40000000-0000-4000-8000-000000000011", "sealNumber": "SL-TEST-11", "sealType": "Bolt Seal", "grossWeightActual": 17500 }
```

#### `GET /shipments/{shipmentId}/containers` → 200

`shipmentId`

```
50000000-0000-4000-8000-000000000001
```

#### `POST /shipments/{shipmentId}/depart` → 201

Planned chuyển sang In Transit.

`shipmentId`

```
50000000-0000-4000-8000-000000000001
```

#### `GET /shipment-containers/{shipmentContainerId}/cargo` → 200

`shipmentContainerId`

```
60000000-0000-4000-8000-000000000004
```

#### `POST /shipment-containers/{shipmentContainerId}/cargo` → 201

`shipmentContainerId`

```
60000000-0000-4000-8000-000000000010
```

```json
{ "cargoType": "Frozen Food", "weight": 15000, "volume": 50, "isHazardous": false, "temperatureMin": -18, "temperatureMax": -10 }
```

### 4.7. Lượt lưu bãi và kiểm tra

#### `POST /yard-visits` → 201

```json
{ "shipmentContainerId": "60000000-0000-4000-8000-000000000010", "eta": "2026-12-01T08:00:00Z", "etd": "2026-12-10T08:00:00Z" }
```

#### `GET /yard-visits` → 200

#### `GET /yard-visits/{yardVisitId}` → 200

`yardVisitId`

```
70000000-0000-4000-8000-000000000004
```

#### `PATCH /yard-visits/{yardVisitId}` → 200

`yardVisitId`

```
70000000-0000-4000-8000-000000000001
```

```json
{ "eta": "2026-12-02T08:00:00Z", "etd": "2026-12-12T08:00:00Z" }
```

#### `POST /yard-visits/{yardVisitId}/cancel` → 201

PLANNED chuyển sang CANCELLED.

`yardVisitId`

```
70000000-0000-4000-8000-000000000002
```

#### `POST /yard-visits/{yardVisitId}/gate-in` → 201

PLANNED chuyển sang ARRIVED, lô hàng 3 chuyển sang Arrived.

`yardVisitId`

```
70000000-0000-4000-8000-000000000001
```

#### `POST /yard-visits/{yardVisitId}/inspections` → 201

Kiểm tra Gate-in đạt: lượt 4 chuyển từ ARRIVED sang IN_YARD, vào Kho Test A.

`yardVisitId`

```
70000000-0000-4000-8000-000000000004
```

```json
{
  "inspectionType": "GateIn",
  "sealCheck": true,
  "result": "Pass",
  "warehouseId": "10000000-0000-4000-8000-000000000001",
  "vehicleId": "20000000-0000-4000-8000-000000000001"
}
```

#### `GET /yard-visits/{yardVisitId}/inspections` → 200

`yardVisitId`

```
70000000-0000-4000-8000-000000000008
```

### 4.8. Di chuyển trong bãi, xuất bãi

#### `GET /movements` → 200

Swagger bắt nhập cả hai ô.

`yard_visit_id`

```
70000000-0000-4000-8000-000000000005
```

`warehouse_id`

```
10000000-0000-4000-8000-000000000001
```

#### `POST /movements/relocate` → 201

```json
{
  "yardVisitId": "70000000-0000-4000-8000-000000000005",
  "toWarehouseId": "10000000-0000-4000-8000-000000000002",
  "reason": "Sắp xếp lại bãi",
  "vehicleId": "20000000-0000-4000-8000-000000000001"
}
```

#### `POST /yard-visits/{yardVisitId}/stage` → 201

IN_YARD chuyển sang STAGING.

`yardVisitId`

```
70000000-0000-4000-8000-000000000006
```

Trước khi gate-out lượt 7 phải có kiểm tra loại Gate-out. Mở lại `POST /yard-visits/{yardVisitId}/inspections` và dùng:

#### `POST /yard-visits/{yardVisitId}/inspections` → 201

`yardVisitId`

```
70000000-0000-4000-8000-000000000007
```

```json
{ "inspectionType": "GateOut", "sealCheck": true, "result": "Pass" }
```

#### `POST /yard-visits/{yardVisitId}/gate-out` → 201

STAGING chuyển sang DEPARTED.

`yardVisitId`

```
70000000-0000-4000-8000-000000000007
```

#### `POST /yard-visits/{yardVisitId}/close` → 201

DEPARTED chuyển sang CLOSED.

`yardVisitId`

```
70000000-0000-4000-8000-000000000008
```

### 4.9. Sự cố

#### `GET /events` → 200

Swagger bắt nhập cả ba ô.

`yard_visit_id`

```
70000000-0000-4000-8000-000000000009
```

`event_type`

```
CustomsHold
```

`resolution_status`

```
Open
```

#### `POST /events` → 201

```json
{ "yardVisitId": "70000000-0000-4000-8000-000000000005", "eventType": "OwnerRequest", "description": "Chủ hàng yêu cầu kiểm tra", "requestedBy": "Nguyen Van A" }
```

#### `POST /yard-visits/{yardVisitId}/stage` → 409

Lượt 9 đang bị hải quan giữ nên bị chặn.

`yardVisitId`

```
70000000-0000-4000-8000-000000000009
```

#### `POST /events/{eventId}/resolve` → 201

`eventId`

```
90000000-0000-4000-8000-000000000001
```

#### `POST /yard-visits/{yardVisitId}/stage` → 201

Gỡ giữ xong thì chuyển được.

`yardVisitId`

```
70000000-0000-4000-8000-000000000009
```

### 4.10. Hoá đơn và thanh toán

#### `GET /invoices` → 200

Swagger bắt nhập cả ba ô.

`contract_id`

```
30000000-0000-4000-8000-000000000001
```

`payment_status`

```
Unpaid
```

`invoice_type`

```
StorageFee
```

#### `POST /invoices` → 201

Hệ thống tự tính phí cho lượt 8: lưu 14 ngày, quá hạn 9 ngày, tổng 14 × 100 + 9 × 100 × 0.1 = 1490.

```json
{ "contractId": "30000000-0000-4000-8000-000000000001", "yardVisitId": "70000000-0000-4000-8000-000000000008", "invoiceType": "FinalSettlement" }
```

#### `GET /invoices/{invoiceId}` → 200

`invoiceId`

```
a0000000-0000-4000-8000-000000000001
```

#### `POST /invoices/{invoiceId}/payments` → 201

Hoá đơn 1 chuyển sang Partial.

`invoiceId`

```
a0000000-0000-4000-8000-000000000001
```

```json
{ "amountPaid": 400, "paymentMethod": "BankTransfer", "paymentDate": "2026-11-27T10:00:00Z", "note": "Thanh toán đợt 1" }
```

#### `GET /invoices/{invoiceId}/payments` → 200

`invoiceId`

```
a0000000-0000-4000-8000-000000000001
```

### 4.11. Báo cáo

#### `GET /reports/overdue-containers` → 200

Danh sách có lượt 5 và 6.

#### `GET /reports/yard-visit-schedule` → 200

`from`

```
2020-01-01
```

`to`

```
2035-12-31
```

#### `GET /reports/revenue` → 200

Nếu làm đúng thứ tự: đã lập 2990, đã thu 900, còn phải thu 2090.

`contract_id`

```
30000000-0000-4000-8000-000000000001
```

`from`

```
2020-01-01
```

`to`

```
2035-12-31
```

### 4.12. Quản trị người dùng

#### `POST /users` → 201

```json
{ "email": "swagger.new@example.local", "password": "Passw0rd1", "displayName": "Nguoi Dung Moi", "roleCodes": ["SWAGGER_VIEWER"] }
```

#### `GET /users` → 200

#### `GET /users/{userId}` → 200

`userId`

```
d0000000-0000-4000-8000-000000000003
```

#### `PATCH /users/{userId}` → 200

`userId`

```
d0000000-0000-4000-8000-000000000003
```

```json
{ "displayName": "Target Da Sua", "roleCodes": ["SWAGGER_VIEWER"] }
```

#### `DELETE /users/{userId}` → 200

Chỉ vô hiệu hoá tài khoản (`is_active` bằng false).

`userId`

```
d0000000-0000-4000-8000-000000000003
```

### 4.13. Vai trò

#### `POST /roles` → 201

```json
{ "code": "SWAGGER_NEW", "name": "Vai tro moi", "permissionCodes": ["contract:read", "warehouse:read"] }
```

#### `GET /roles` → 200

#### `GET /roles/{roleId}` → 200

`roleId`

```
e0000000-0000-4000-8000-000000000002
```

#### `PATCH /roles/{roleId}` → 200

Danh sách `permissionCodes` thay thế toàn bộ quyền cũ.

`roleId`

```
e0000000-0000-4000-8000-000000000002
```

```json
{ "name": "Vai tro da sua", "permissionCodes": ["contract:read"] }
```

#### `DELETE /roles/{roleId}` → 200

`roleId`

```
e0000000-0000-4000-8000-000000000002
```

### 4.14. Quyền

#### `POST /permissions` → 201

```json
{ "code": "swagger:new", "name": "Quyen moi" }
```

#### `GET /permissions` → 200

#### `GET /permissions/{permissionId}` → 200

`permissionId`

```
f0000000-0000-4000-8000-000000000001
```

#### `PATCH /permissions/{permissionId}` → 200

Không gửi `code` vì mã quyền không được đổi.

`permissionId`

```
f0000000-0000-4000-8000-000000000001
```

```json
{ "name": "Quyen da sua" }
```

#### `DELETE /permissions/{permissionId}` → 200

`permissionId`

```
f0000000-0000-4000-8000-000000000001
```

### 4.15. Đăng xuất

#### `POST /auth/logout` → 204

Cần đang Authorize. Sau bước này refresh token không dùng được nữa.

```json
{ "refreshToken": "<refreshToken mới nhất>" }
```

## 5. Thử các trường hợp lỗi

Làm sau phần 4.

#### `GET /warehouses` → 401

Bấm Authorize rồi Logout để bỏ token, sau đó gọi API.

#### `GET /warehouses` → 403

Đăng nhập bằng `swagger.viewer@example.local`, Authorize bằng token mới rồi gọi. Xong thì đổi lại token của `swagger@example.local`.

#### `GET /warehouses/{warehouseId}` → 404

`warehouseId`

```
99999999-0000-4000-8000-000000000000
```

#### `POST /containers` → 409

Trùng mã container.

```json
{ "containerCode": "TSTU0000001", "containerType": "Dry Van", "sizeTypeCode": "40HC" }
```

#### `POST /yard-visits/{yardVisitId}/close` → 409

Lượt 6 chưa rời bãi nên không đóng được.

`yardVisitId`

```
70000000-0000-4000-8000-000000000006
```

#### `POST /invoices/{invoiceId}/payments` → 400

Số tiền vượt tổng hoá đơn.

`invoiceId`

```
a0000000-0000-4000-8000-000000000001
```

```json
{ "amountPaid": 999999, "paymentMethod": "Cash", "paymentDate": "2026-11-27T10:00:00Z" }
```

## 6. Lưu ý

- ID phải đúng dạng UUID. Nhập chuỗi bất kỳ (ví dụ `abc`) hiện trả về lỗi 500 thay vì 400, vì API chưa kiểm tra định dạng tham số trên đường dẫn.
- Các ô lọc của `GET /vehicles`, `/movements`, `/events`, `/invoices` và `/reports` được Swagger đánh dấu bắt buộc, dù API không bắt buộc. Muốn gọi không lọc thì dùng Postman hoặc `curl`.
- Các API `terminate`, `cancel`, `gate-in`, `gate-out`, `resolve` không có ô Request body trên Swagger. Bấm Execute là đủ.
- `GET /users`, `/roles`, `/permissions` chỉ trả 20 bản ghi đầu.
- Mật khẩu trong tài liệu chỉ dành cho môi trường dev, không nạp bộ dữ liệu này lên hệ thống thật.
