# Tài liệu API — Container Yard Management

Tài liệu này mô tả API **đang chạy thật** của Management Service, viết lại từ code (controller, DTO, service). Bản thiết kế ban đầu nằm ở `API_Kho_bai_Container_v1.yaml`; khi hai bên khác nhau thì tài liệu này mới là đúng.

Muốn thử API ngay trên trình duyệt thì mở Swagger UI tại `http://localhost:3001/docs`.

## 1. Bắt đầu nhanh

- **Base URL:** `http://localhost:3001` (đổi cổng bằng `MANAGEMENT_SERVICE_PORT`)
- **Định dạng:** JSON cho cả request và response (`Content-Type: application/json`)
- **Xác thực:** JWT Bearer, gửi kèm header `Authorization: Bearer <accessToken>`
- **Công cụ thử:** Swagger UI `/docs`, OpenAPI JSON `/docs-json`, Postman collection ở `postman/`

```bash
# 1. Đăng nhập, lấy token
curl -X POST http://localhost:3001/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin2@example.local","password":"Passw0rd1"}'
# -> { "accessToken": "...", "refreshToken": "..." }

# 2. Gọi API có bảo vệ
curl http://localhost:3001/warehouses -H "Authorization: Bearer <accessToken>"
```

## 2. Quy ước chung

Phần này nói rõ từng quy ước là gì **và vì sao có nó**, để người gọi API biết cần làm gì khi gặp.

| Nội dung | Quy ước | Để làm gì / người gọi API cần lưu ý |
|---|---|---|
| Tên field trong **request** | `camelCase` — ví dụ `warehouseId`, `freeTimeDays` | Body được kiểm tra bằng DTO (khuôn dữ liệu đầu vào) viết theo `camelCase`. Gửi `warehouse_id` sẽ bị từ chối. |
| Tên field trong **response** | `snake_case` — ví dụ `warehouse_id`, `free_time_days` | Response là **dòng DB trả thẳng ra**, không qua bước đổi tên. Hệ quả: dữ liệu nhận về và dữ liệu gửi đi khác kiểu tên, client tự đổi tên khi hiển thị hoặc khi gửi lại (ví dụ form "Sửa" phải đọc `free_time_days` rồi gửi `freeTimeDays`). |
| Tên tham số trên **query string** | `snake_case` — ví dụ `?yard_visit_id=...` | Tên tham số lọc khớp với tên cột DB; không viết `yardVisitId` trên URL. |
| ID | UUID | ID do database tự sinh (`gen_random_uuid`), nên không đoán được và không đụng nhau khi nhiều nơi cùng tạo dữ liệu. Không dùng ID để suy ra thứ tự tạo — muốn sắp xếp hãy dùng `created_at`. |
| Ngày giờ | ISO 8601, ví dụ `2026-11-01T08:00:00Z`. Field kiểu ngày (`effectiveDate`) dùng `2026-11-01` | Một định dạng duy nhất, có múi giờ, không bị hiểu nhầm giữa `01/11` và `11/01`. Số ngày lưu bãi và phí được tính từ các mốc giờ này nên cần chính xác. |
| Số tiền, số thập phân | Response trả về dạng **chuỗi** (`"100000.00"`) | Postgres trả kiểu DECIMAL dạng chuỗi để **không mất độ chính xác** như số thực. Khi cần cộng/trừ ở client phải đổi sang số (`Number(...)`) và chỉ làm ở bước hiển thị; đừng gửi ngược chuỗi này vào chỗ cần số. |
| Field thừa trong body | Bị từ chối với lỗi `400` (không âm thầm bỏ qua) | Phát hiện ngay lỗi gõ sai tên field. Nếu bỏ qua im lặng, người dùng sẽ tưởng dữ liệu đã lưu trong khi thực tế đã bị bỏ. |
| Đổi trạng thái | Chỉ qua endpoint riêng (`/activate`, `/gate-in`…), `PATCH` không có field `status` | Mỗi bước chuyển trạng thái phải qua kiểm tra điều kiện (đúng trạng thái trước, đủ giấy tờ…), không cho sửa tuỳ tiện. |
| Phân trang | **Chưa có** — các API danh sách trả toàn bộ dòng | Cần biết để tránh bất ngờ: dữ liệu lớn thì phản hồi nặng. Giao diện web vì vậy chỉ vẽ tối đa 200 dòng và có ô tìm kiếm để lọc. |

### Mã trạng thái

Client dựa vào mã này để quyết định xử lý tiếp: `401` thì đăng nhập lại hoặc refresh token, `403` thì báo "không có quyền", `409` thì báo người dùng thao tác sai bước, `400` thì sửa dữ liệu rồi gửi lại.

| Mã | Ý nghĩa | Khi nào gặp |
|---|---|---|
| `200` | Thành công | Login, refresh, các GET, PATCH, DELETE (DELETE trả lại bản ghi vừa xoá) |
| `201` | Đã tạo / đã thực hiện hành động | POST tạo mới và các POST đổi trạng thái (`/activate`, `/gate-in`…) |
| `204` | Thành công, không có nội dung | `forgot-password`, `reset-password`, `logout` |
| `400` | Dữ liệu sai hoặc thiếu | Sai kiểu, thiếu field, field lạ, vi phạm quy tắc nghiệp vụ nhẹ (ví dụ trả quá số tiền hoá đơn) |
| `401` | Chưa đăng nhập hoặc token hết hạn | Thiếu/sai token, sai email–mật khẩu |
| `403` | Đã đăng nhập nhưng không đủ quyền | Thiếu permission của endpoint |
| `404` | Không tìm thấy | ID không tồn tại |
| `409` | Sai trạng thái | Ví dụ activate hợp đồng không còn ở `Draft`, trùng mã container |

### Dạng thông báo lỗi

Lỗi luôn có cùng một dạng để client chỉ cần một đoạn code xử lý chung:

```json
{ "statusCode": 409, "message": "Chỉ Contract đang Draft mới Active được (hiện tại: Active)", "error": "Conflict" }
```

- `message` là câu tiếng Việt nêu **lý do cụ thể** (kèm trạng thái hiện tại), có thể hiện thẳng cho người dùng.
- Với lỗi `400` do validate, `message` là **mảng** các câu, mỗi câu mô tả một field sai, để hiện hết lỗi cùng lúc thay vì sửa từng lỗi một.

## 3. Phân quyền (RBAC)

Mỗi endpoint yêu cầu 1 permission (cột *Quyền* ở các bảng dưới) có dạng `<module>:<hành động>`. Người dùng có quyền khi **một trong các role của họ** được gán permission đó. Permission được kiểm tra từ database ở mỗi request, nên đổi quyền có hiệu lực ngay, không cần đăng nhập lại.

- Role `ADMIN` có toàn bộ permission.
- Dữ liệu demo (`db:seed:fake`) tạo thêm 5 role `DISPATCHER`, `OPERATOR`, `INSPECTOR`, `ACCOUNTANT`, `VIEWER`, nhưng hiện **mới chỉ được gán `contract:read`** (riêng `DISPATCHER` thêm `contract:create`). Muốn các role này làm được việc khác thì gán thêm permission qua `PATCH /roles/{roleId}`.
- Mật khẩu: tối thiểu 6 ký tự, có ít nhất 1 chữ in hoa và 1 chữ số.

## 4. Xác thực (`/auth`)

Các endpoint này **không cần token**, trừ `logout`.

| Method | Đường dẫn | Mô tả | Body | Kết quả |
|---|---|---|---|---|
| POST | `/auth/login` | Đăng nhập | `email`, `password` | `200` `{accessToken, refreshToken}` |
| POST | `/auth/refresh` | Đổi lấy cặp token mới | `refreshToken` | `200` `{accessToken, refreshToken}` |
| POST | `/auth/logout` | Thu hồi refresh token (cần token) | `refreshToken` | `204` |
| POST | `/auth/forgot-password` | Xin token đặt lại mật khẩu | `email` | `204` (luôn `204`, kể cả email không tồn tại) |
| POST | `/auth/reset-password` | Đặt mật khẩu mới | `token`, `newPassword` | `204` |

Cần biết:

- `accessToken` sống **15 phút** (đổi bằng `JWT_ACCESS_TTL`), `refreshToken` sống **7 ngày** (`JWT_REFRESH_TTL_DAYS`).
- Mỗi `refreshToken` chỉ dùng **một lần**: gọi `/auth/refresh` xong thì token cũ bị thu hồi, phải dùng token mới trả về.
- Hệ thống chưa gửi email thật. Token đặt lại mật khẩu được **in ra log** của service (`docker compose logs management-service`). Token có hiệu lực 1 giờ; đổi mật khẩu xong thì mọi refresh token cũ bị thu hồi.

## 5. Danh sách endpoint

Ký hiệu: **B** = body (request), **Q** = query string. Mọi endpoint ở mục này cần header `Authorization`.

### 5.1 Kiểm tra hệ thống

| Method | Đường dẫn | Mô tả |
|---|---|---|
| GET | `/health` | Không cần token. Trả `{status:"ok", service, timestamp, dbTime}` — có truy vấn DB nên dùng được cho healthcheck |

### 5.2 Kho — Warehouse

| Method | Đường dẫn | Quyền | Mô tả |
|---|---|---|---|
| POST | `/warehouses` | `warehouse:create` | Tạo kho. **B:** `name`*, `address`, `capacity`* (số nguyên ≥ 1) |
| GET | `/warehouses` | `warehouse:read` | Danh sách, sắp xếp theo tên |
| GET | `/warehouses/{warehouseId}` | `warehouse:read` | Chi tiết |
| PATCH | `/warehouses/{warehouseId}` | `warehouse:update` | Sửa (mọi field đều tuỳ chọn) |
| GET | `/warehouses/{warehouseId}/occupancy` | `warehouse:read` | Mức lấp đầy: `{warehouse_id, capacity, occupied, occupancy_rate}`. `occupied` = số Yard Visit đang `IN_YARD`/`STAGING` tại kho |

### 5.3 Hợp đồng — Contract

| Method | Đường dẫn | Quyền | Mô tả |
|---|---|---|---|
| POST | `/contracts` | `contract:create` | Tạo hợp đồng, luôn bắt đầu ở `Draft`. **B:** `warehouseId`*, `customerId`* (UUID), `effectiveDate`*, `expiryDate`*, `unitPrice`*, `freeTimeDays`*, `surchargeRate`*, `paymentTerms` |
| GET | `/contracts` | `contract:read` | Danh sách |
| GET | `/contracts/{contractId}` | `contract:read` | Chi tiết |
| PATCH | `/contracts/{contractId}` | `contract:update` | Chỉ sửa điều khoản: `unitPrice`, `freeTimeDays`, `surchargeRate`, `paymentTerms`, `expiryDate`. **Không** sửa được `status` |
| POST | `/contracts/{contractId}/activate` | `contract:activate` | `Draft` → `Active`. Sai trạng thái: `409` |
| POST | `/contracts/{contractId}/terminate` | `contract:terminate` | `Active` → `Terminated`. **B:** `reason`. Sai trạng thái: `409` |

> `customerId` chỉ là một UUID, hệ thống **chưa có bảng khách hàng**. `surchargeRate` là hệ số nhân dùng khi tính phụ phí quá hạn (xem mục 7).

### 5.4 Container

| Method | Đường dẫn | Quyền | Mô tả |
|---|---|---|---|
| POST | `/containers` | `container:create` | **B:** `containerCode`* (không được trùng, nếu trùng `409`), `containerType`*, `sizeTypeCode`*, `tareWeight`, `maxGrossWeight`, `maxPayload`, `capacity` |
| GET | `/containers` | `container:read` | Danh sách |
| GET | `/containers/{containerId}` | `container:read` | Chi tiết |
| PATCH | `/containers/{containerId}` | `container:update` | Sửa thông tin mô tả (không đổi được `status`, `containerCode`) |
| POST | `/containers/{containerId}/maintenance` | `container:update` | `AVAILABLE` → `MAINTENANCE` |
| POST | `/containers/{containerId}/available` | `container:update` | `MAINTENANCE` → `AVAILABLE` |
| POST | `/containers/{containerId}/damage` | `container:update` | Bất kỳ → `DAMAGED` |

`DAMAGED` là **trạng thái cuối**, không quay lại được.

### 5.5 Phương tiện — Vehicle

| Method | Đường dẫn | Quyền | Mô tả |
|---|---|---|---|
| POST | `/vehicles` | `vehicle:create` | **B:** `plateNumber`* (không được trùng), `vehicleType`*, `capacity` |
| GET | `/vehicles` | `vehicle:read` | Danh sách. **Q:** `status` (`AVAILABLE`, `IN_USE`, `MAINTENANCE`) |
| GET | `/vehicles/{vehicleId}` | `vehicle:read` | Chi tiết |
| PATCH | `/vehicles/{vehicleId}` | `vehicle:update` | Sửa `vehicleType`, `capacity` |
| POST | `/vehicles/{vehicleId}/maintenance` | `vehicle:update` | → `MAINTENANCE` |
| POST | `/vehicles/{vehicleId}/available` | `vehicle:update` | `MAINTENANCE` → `AVAILABLE` |

### 5.6 Lô hàng — Shipment, container trong lô, hàng hoá

| Method | Đường dẫn | Quyền | Mô tả |
|---|---|---|---|
| POST | `/shipments` | `shipment:create` | Tạo lô hàng. Hợp đồng phải **`Active`**, nếu không `409`. **B:** `contractId`*, `shipper`*, `consignee`*, `carrier`*, `origin`, `loadingPort`, `dischargePort`, `vessel`, `voyage` |
| GET | `/shipments` | `shipment:read` | Danh sách |
| GET | `/shipments/{shipmentId}` | `shipment:read` | Chi tiết |
| PATCH | `/shipments/{shipmentId}` | `shipment:update` | Sửa `shipper`, `consignee`, `carrier`, `loadingPort`, `dischargePort`, `vessel`, `voyage` |
| POST | `/shipments/{shipmentId}/depart` | `shipment:update` | `Planned` → `In Transit` |
| GET | `/shipments/{shipmentId}/containers` | `shipment:read` | Các container trong lô (bảng `shipment_container`) |
| POST | `/shipments/{shipmentId}/containers` | `shipment:update` | Thêm container vào lô. **B:** `containerId`*, `sealNumber`*, `sealType`*, `grossWeightActual`. `409` nếu container đang có Yard Visit chưa kết thúc ở lô khác |
| GET | `/shipment-containers/{shipmentContainerId}/cargo` | `shipment:read` | Hàng hoá trong container |
| POST | `/shipment-containers/{shipmentContainerId}/cargo` | `shipment:update` | **B:** `cargoType`*, `weight`*, `volume`, `isHazardous`, `temperatureMin/Max`, `humidityMin/Max`, `specialHandling` |

`Shipment.status` đổi theo Yard Visit: `Planned` → `In Transit` (gọi `depart`) → `Arrived` (khi container đầu tiên gate-in) → `Completed` (khi mọi container của lô đã `CLOSED`).

### 5.7 Lượt lưu bãi — Yard Visit

Đây là trung tâm của hệ thống: mỗi lần một container vào bãi là một Yard Visit.

| Method | Đường dẫn | Quyền | Mô tả |
|---|---|---|---|
| POST | `/yard-visits` | `yardvisit:create` | Tạo lượt (trạng thái `PLANNED`). **B:** `shipmentContainerId`*, `eta`*, `etd`. Tự chụp `free_time_days_snapshot` từ hợp đồng tại thời điểm tạo |
| GET | `/yard-visits` | `yardvisit:read` | Danh sách, mới nhất trước |
| GET | `/yard-visits/{yardVisitId}` | `yardvisit:read` | Chi tiết |
| PATCH | `/yard-visits/{yardVisitId}` | `yardvisit:update` | Đổi lịch: `eta`, `etd`. `409` nếu đã ở trạng thái cuối |
| POST | `/yard-visits/{yardVisitId}/cancel` | `yardvisit:update` | `PLANNED` → `CANCELLED`. **B:** `reason` |
| POST | `/yard-visits/{yardVisitId}/gate-in` | `yardvisit:update` | `PLANNED` → `ARRIVED`, ghi `ata`. **B:** `ata` (tuỳ chọn, mặc định bây giờ) |
| POST | `/yard-visits/{yardVisitId}/stage` | `yardvisit:update` | `IN_YARD` → `STAGING`. `409` nếu còn Event `Customs Hold` chưa giải quyết |
| POST | `/yard-visits/{yardVisitId}/gate-out` | `yardvisit:update` | `STAGING` → `DEPARTED`, ghi `atd`, giải phóng kho. Cần **đã có Inspection Gate-out**. **B:** `atd`, `vehicleId` (đều tuỳ chọn) |
| POST | `/yard-visits/{yardVisitId}/close` | `yardvisit:update` | `DEPARTED` → `CLOSED` |

### 5.8 Kiểm tra — Inspection

| Method | Đường dẫn | Quyền | Mô tả |
|---|---|---|---|
| GET | `/yard-visits/{yardVisitId}/inspections` | `inspection:read` | Các lần kiểm tra của lượt này |
| POST | `/yard-visits/{yardVisitId}/inspections` | `inspection:create` | Tạo biên bản kiểm tra (xem bên dưới) |

**B:** `inspectionType`* (`GateIn` \| `GateOut` \| `AdHoc`), `sealCheck`* (boolean), `result`* (`Pass` \| `Fail`), `failReason` (`seal_mismatch` \| `physical_damage_minor` \| `physical_damage_severe` \| `other`), `damageNotes`, `warehouseId`, `vehicleId`.

Kết quả kiểm tra **tự động kéo theo** các thay đổi khác:

| Loại | Kết quả | Điều kiện | Hệ thống tự làm |
|---|---|---|---|
| `GateIn` | `Pass` | Yard Visit đang `ARRIVED`; **bắt buộc `warehouseId`**, kho phải còn chỗ | → `IN_YARD`, gán kho, tạo Movement `Gate-in` |
| `GateIn` | `Fail` | Yard Visit đang `ARRIVED` | → `REJECTED`, tạo Event `Rejected` |
| `GateOut` | `Pass` / `Fail` | Yard Visit đang `STAGING` | `Fail` tạo Event `Dispute` nhưng **không chặn** Gate-out |
| bất kỳ | `Fail` + `physical_damage_minor` | | Container → `MAINTENANCE` |
| bất kỳ | `Fail` + `physical_damage_severe` | | Container → `DAMAGED` |

Người kiểm tra (`inspected_by`) được lấy từ token, không truyền trong body.

### 5.9 Di chuyển — Movement

| Method | Đường dẫn | Quyền | Mô tả |
|---|---|---|---|
| GET | `/movements` | `movement:read` | Lịch sử di chuyển. **Q:** `yard_visit_id`, `warehouse_id` (khớp kho đi hoặc kho đến) |
| POST | `/movements/relocate` | `movement:create` | Chuyển container sang kho khác. **B:** `yardVisitId`*, `toWarehouseId`*, `reason`*, `vehicleId`. Chỉ khi Yard Visit đang `IN_YARD` và kho đích còn chỗ, nếu không `409` |

Các Movement `Gate-in`, `Gate-out`, `Rehandle` (khi `stage`) do hệ thống tự tạo, không có API tạo tay.

### 5.10 Sự cố — Event

| Method | Đường dẫn | Quyền | Mô tả |
|---|---|---|---|
| GET | `/events` | `event:read` | **Q:** `yard_visit_id`, `event_type`, `resolution_status` (`Open` \| `Resolved`) |
| POST | `/events` | `event:create` | **B:** `yardVisitId`*, `eventType`* (`CustomsHold` \| `Rejected` \| `Dispute` \| `DamageDuringMovement` \| `OwnerRequest`), `description`, `requestedBy`. Mặc định `Open` |
| POST | `/events/{eventId}/resolve` | `event:resolve` | Đóng sự cố. **B:** `resolutionNote` (nối vào mô tả). `409` nếu đã `Resolved` |

### 5.11 Hoá đơn & thanh toán — Invoice, Payment

| Method | Đường dẫn | Quyền | Mô tả |
|---|---|---|---|
| GET | `/invoices` | `invoice:read` | **Q:** `contract_id`, `payment_status` (`Unpaid` \| `Partial` \| `Paid`), `invoice_type` |
| POST | `/invoices` | `invoice:create` | Tạo hoá đơn (xem bên dưới) |
| GET | `/invoices/{invoiceId}` | `invoice:read` | Chi tiết |
| GET | `/invoices/{invoiceId}/payments` | `payment:read` | Các lần thanh toán |
| POST | `/invoices/{invoiceId}/payments` | `payment:create` | **B:** `amountPaid`* (> 0), `paymentMethod`* (`BankTransfer` \| `Cash` \| `Card`), `paymentDate`*, `note` |

**Tạo hoá đơn** — **B:** `contractId`*, `invoiceType`* (`Deposit` \| `StorageFee` \| `FinalSettlement` \| `Other`), `yardVisitId`, `totalAmount`:

- `StorageFee` / `FinalSettlement`: **bắt buộc `yardVisitId`**, hệ thống **tự tính** tiền (công thức ở mục 7), bỏ qua `totalAmount` nếu có gửi.
- `Deposit` / `Other`: **bắt buộc `totalAmount`**, dùng đúng số đó.

**Thanh toán:** tổng các lần trả không được vượt `total_amount` (nếu vượt: `400`). `payment_status` của hoá đơn tự cập nhật: chưa trả → `Unpaid`, trả một phần → `Partial`, đủ → `Paid`.

### 5.12 Báo cáo — Reports

Cần quyền `report:read`.

| Method | Đường dẫn | Mô tả |
|---|---|---|
| GET | `/reports/overdue-containers` | Các Yard Visit đang `IN_YARD`/`STAGING` mà số ngày đã ở bãi vượt `free_time_days_snapshot` |
| GET | `/reports/yard-visit-schedule` | Lịch Yard Visit theo `eta`, tăng dần. **Q:** `from`, `to` |
| GET | `/reports/revenue` | Doanh thu. **Q:** `contract_id`, `from`, `to` (lọc theo ngày lập hoá đơn). Trả `{totalInvoiced, totalPaid, totalReceivable, byContract:[...]}` (field của báo cáo này là camelCase) |

### 5.13 Quản trị người dùng, role, permission

Dành cho Admin. Có đủ 5 thao tác `POST` / `GET` (danh sách) / `GET` (chi tiết) / `PATCH` / `DELETE` cho mỗi nhóm.

| Nhóm | Đường dẫn gốc | Quyền | Body tạo | Body sửa |
|---|---|---|---|---|
| User | `/users`, `/users/{userId}` | `user:create/read/update/delete` | `email`*, `password`*, `displayName`, `roleCodes[]` | `displayName`, `password`, `isActive`, `roleCodes[]` |
| Role | `/roles`, `/roles/{roleId}` | `role:create/read/update/delete` | `code`* (CHỮ_HOA_GẠCH_DƯỚI), `name`*, `description`, `permissionCodes[]` | như tạo, mọi field tuỳ chọn |
| Permission | `/permissions`, `/permissions/{permissionId}` | `permission:create/read/update/delete` | `code`* (dạng `module:action`), `name`*, `description` | như tạo, mọi field tuỳ chọn |

Quy tắc của `DELETE`:

- **User:** chỉ *vô hiệu hoá* (`is_active = false`), không xoá khỏi DB. User bị vô hiệu hoá không đăng nhập được.
- **Role:** từ chối (`400`) nếu là role hệ thống (như `ADMIN`) hoặc đang được gán cho user nào đó.
- **Permission:** từ chối (`400`) nếu đang được gán cho role nào đó.

## 6. Vòng đời một container trong bãi

Đây là luồng chính của hệ thống, theo thứ tự các lời gọi API:

```
Contract (Draft) ──activate──▶ Active
        │
        ▼
Shipment (Planned) ──depart──▶ In Transit ──(container đầu tiên gate-in)──▶ Arrived ──(mọi container CLOSED)──▶ Completed
        │
        ▼  thêm container + hàng hoá vào lô
Yard Visit:
  PLANNED ──gate-in──▶ ARRIVED ──inspection GateIn Pass + warehouseId──▶ IN_YARD
     │                    └──inspection GateIn Fail──▶ REJECTED
     └──cancel──▶ CANCELLED
  IN_YARD ──(relocate: đổi kho, vẫn IN_YARD)
  IN_YARD ──stage──▶ STAGING ──inspection GateOut + gate-out──▶ DEPARTED ──close──▶ CLOSED
                                                                    │
                                                                    ▼
                                                  Invoice (StorageFee) ──payments──▶ Paid
```

Ví dụ chạy trọn một lượt (rút gọn, `$T` là access token):

```bash
H='-H "Content-Type: application/json" -H "Authorization: Bearer $T"'

# Chuẩn bị: kho, hợp đồng, container
POST /warehouses   {"name":"Kho A","capacity":50}
POST /contracts    {"warehouseId":"<wh>","customerId":"<uuid>","effectiveDate":"2026-01-01","expiryDate":"2027-01-01",
                    "unitPrice":100000,"freeTimeDays":3,"surchargeRate":0.5}
POST /contracts/<contract>/activate
POST /containers   {"containerCode":"MSCU1234567","containerType":"Dry Van","sizeTypeCode":"40HC"}

# Lô hàng
POST /shipments                       {"contractId":"<contract>","shipper":"ACME","consignee":"Beta","carrier":"MSC"}
POST /shipments/<shipment>/containers {"containerId":"<container>","sealNumber":"S001","sealType":"Bolt"}
POST /shipments/<shipment>/depart

# Vào bãi
POST /yard-visits                     {"shipmentContainerId":"<sc>","eta":"2026-11-01T08:00:00Z"}
POST /yard-visits/<yv>/gate-in        {}
POST /yard-visits/<yv>/inspections    {"inspectionType":"GateIn","sealCheck":true,"result":"Pass","warehouseId":"<wh>"}

# Ra bãi
POST /yard-visits/<yv>/stage
POST /yard-visits/<yv>/inspections    {"inspectionType":"GateOut","sealCheck":true,"result":"Pass"}
POST /yard-visits/<yv>/gate-out       {}
POST /yard-visits/<yv>/close

# Thu tiền
POST /invoices                        {"contractId":"<contract>","yardVisitId":"<yv>","invoiceType":"StorageFee"}
POST /invoices/<invoice>/payments     {"amountPaid":300000,"paymentMethod":"BankTransfer","paymentDate":"2026-11-05T10:00:00Z"}
```

## 7. Cách tính phí lưu bãi

Áp dụng khi tạo hoá đơn `StorageFee` hoặc `FinalSettlement`:

```
ngày bắt đầu        = ata (giờ đến thực tế), nếu chưa có thì dùng eta
ngày kết thúc       = atd (giờ rời thực tế), nếu chưa có thì dùng thời điểm hiện tại
actual_storage_duration = làm tròn LÊN số ngày giữa hai mốc, tối thiểu 1
overdue_days        = max(0, actual_storage_duration − free_time_days_snapshot)
base_storage_fee    = unit_price × actual_storage_duration
surcharge_amount    = overdue_days × unit_price × surcharge_rate
total_amount        = base_storage_fee + surcharge_amount
```

Ví dụ: đơn giá 100.000/ngày, free time 3 ngày, hệ số phụ phí 0,5, container ở 5 ngày → phí lưu bãi 500.000, quá hạn 2 ngày, phụ phí 2 × 100.000 × 0,5 = 100.000, tổng **600.000**.

`free_time_days_snapshot` được chụp lúc tạo Yard Visit, nên sửa hợp đồng về sau không làm đổi các lượt đã tạo.

## 8. Những điều dễ nhầm

1. **Tên enum khi gửi khác khi nhận.** Gửi lên: `GateIn`, `StorageFee`, `CustomsHold`, `BankTransfer` (viết liền). Nhận về: `Gate-in`, `Storage Fee`, `Customs Hold`, `Bank Transfer` (đúng như lưu trong DB). Riêng `?payment_status=` và `?resolution_status=` dùng đúng giá trị DB (`Unpaid`, `Open`…).
2. **Đổi trạng thái phải qua endpoint riêng.** `PATCH` không đổi được `status` của hợp đồng, container, vehicle, yard visit.
3. **Tạo Shipment cần hợp đồng `Active`**; **Gate-out cần có Inspection Gate-out trước**; **Stage bị chặn bởi Customs Hold chưa giải quyết**; **Gate-in Pass phải chọn kho còn chỗ**.
4. **`reason` khi huỷ/chấm dứt chưa được lưu** vào DB (nhận để kiểm tra, chưa ghi audit).
5. **Chưa có:** phân trang, bộ lọc cho danh sách Contract/Container/Shipment/Yard Visit, báo cáo `warehouse-occupancy` (dùng `GET /warehouses/{id}/occupancy` thay thế) và `my-containers` (chưa có liên kết user–khách hàng).
6. **Thiết kế ban đầu khác thực tế.** `API_Kho_bai_Container_v1.yaml` còn mô tả cả Yard Optimize Service (slot allocation) đã bị gộp bỏ; hãy dựa vào tài liệu này hoặc `/docs-json`.
