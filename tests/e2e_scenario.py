"""Kịch bản kiểm thử end-to-end cho Management Service (gọi API thật, không mock).

Yêu cầu: hệ thống đang chạy (docker compose up -d --build), đã chạy
  npm run db:seed        (tạo Admin từ BOOTSTRAP_ADMIN_EMAIL / BOOTSTRAP_ADMIN_PASSWORD)
  npm run db:seed:fake   (tạo tài khoản viewer@example.local ... mật khẩu Passw0rd1)

Chạy:
  python tests/e2e_scenario.py
Biến môi trường (tuỳ chọn): BASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD, E2E_OUT (đường dẫn ghi kết quả JSON).

Kịch bản TẠO dữ liệu mới (kho, container, hợp đồng...) trong cơ sở dữ liệu đang chạy,
nên chỉ chạy trên môi trường dev/test.
"""
import json, sys, urllib.request, urllib.error, datetime as dt, uuid, os

BASE = os.environ.get('BASE_URL', 'http://localhost:3001')
ADMIN_EMAIL = os.environ.get('ADMIN_EMAIL', 'admin@example.local')
ADMIN_PASSWORD = os.environ.get('ADMIN_PASSWORD', 'ChangeMe1')
OUT = os.environ.get('E2E_OUT')
results = []
ctx = {}


def call(method, path, body=None, token=None):
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(BASE + path, data=data, method=method)
    req.add_header('Content-Type', 'application/json')
    if token:
        req.add_header('Authorization', 'Bearer ' + token)
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            raw = r.read().decode()
            return r.status, (json.loads(raw) if raw else None)
    except urllib.error.HTTPError as e:
        raw = e.read().decode()
        try:
            return e.code, json.loads(raw)
        except Exception:
            return e.code, raw


def step(group, desc, method, path, expect, body=None, token=None, check=None, store=None):
    status, data = call(method, path, body, token)
    ok = status == expect
    note = ''
    if ok and check:
        try:
            r = check(data)
            if r is not True and r is not None:
                ok, note = False, f'check: {r}'
        except Exception as ex:  # noqa: BLE001
            ok, note = False, f'check lỗi: {ex}'
    if ok and store:
        ctx.update(store(data))
    msg = data.get('message') if isinstance(data, dict) else None
    if isinstance(msg, list):
        msg = '; '.join(msg)
    results.append({'group': group, 'desc': desc, 'method': method, 'path': path,
                    'expect': expect, 'got': status, 'ok': ok, 'note': note or (msg if status >= 400 else '')})
    print(('PASS' if ok else 'FAIL'), status, method, path, '-', desc, ('| ' + note) if note else '')
    return data


def iso(d):
    return d.strftime('%Y-%m-%dT%H:%M:%S.000Z')


now = dt.datetime.utcnow()
tag = uuid.uuid4().hex[:6].upper()

# ---------- 1. Xác thực ----------
step('Xác thực', 'Đăng nhập Admin', 'POST', '/auth/login', 200,
     {'email': ADMIN_EMAIL, 'password': ADMIN_PASSWORD},
     store=lambda d: {'tok': d['accessToken'], 'refresh': d['refreshToken']})
T = ctx['tok']
step('Xác thực', 'Sai mật khẩu bị từ chối', 'POST', '/auth/login', 401,
     {'email': ADMIN_EMAIL, 'password': 'SaiMatKhau1'})
step('Xác thực', 'Gọi API không kèm token', 'GET', '/warehouses', 401)
step('Xác thực', 'Refresh token: cấp cặp token mới', 'POST', '/auth/refresh', 200,
     {'refreshToken': ctx['refresh']}, store=lambda d: {'tok2': d['accessToken'], 'refresh2': d['refreshToken']})
step('Xác thực', 'Refresh token cũ không dùng lại được (rotation)', 'POST', '/auth/refresh', 401,
     {'refreshToken': ctx['refresh']})

# ---------- 2. Phân quyền / validate ----------
step('Phân quyền', 'Đăng nhập tài khoản VIEWER', 'POST', '/auth/login', 200,
     {'email': 'viewer@example.local', 'password': 'Passw0rd1'}, store=lambda d: {'vtok': d['accessToken']})
step('Phân quyền', 'VIEWER đọc hợp đồng (có contract:read)', 'GET', '/contracts', 200, token=ctx['vtok'])
step('Phân quyền', 'VIEWER tạo kho bị chặn (thiếu warehouse:create)', 'POST', '/warehouses', 403,
     {'name': 'X', 'capacity': 1}, token=ctx['vtok'])
step('Validate', 'Field thừa trong body bị từ chối', 'POST', '/warehouses', 400,
     {'name': 'X', 'capacity': 1, 'status': 'hack'}, token=T)
step('Validate', 'Sức chứa kho phải >= 1', 'POST', '/warehouses', 400, {'name': 'X', 'capacity': 0}, token=T)

# ---------- 3. Danh mục ----------
step('Danh mục', 'Tạo kho A (sức chứa 1)', 'POST', '/warehouses', 201,
     {'name': f'Kho Demo A {tag}', 'address': 'Hưng Yên', 'capacity': 1}, token=T,
     store=lambda d: {'wh1': d['warehouse_id']})
step('Danh mục', 'Tạo kho B (sức chứa 5)', 'POST', '/warehouses', 201,
     {'name': f'Kho Demo B {tag}', 'capacity': 5}, token=T, store=lambda d: {'wh2': d['warehouse_id']})
for i in (1, 2):
    step('Danh mục', f'Tạo container {i}', 'POST', '/containers', 201,
         {'containerCode': f'TST{tag}{i}', 'containerType': 'Dry Van', 'sizeTypeCode': '40HC'}, token=T,
         store=(lambda k: (lambda d: {f'ct{k}': d['container_id']}))(i))
step('Danh mục', 'Trùng mã container bị từ chối', 'POST', '/containers', 409,
     {'containerCode': f'TST{tag}1', 'containerType': 'Dry Van', 'sizeTypeCode': '40HC'}, token=T)

# ---------- 4. Hợp đồng ----------
step('Hợp đồng', 'Tạo hợp đồng (mặc định Draft)', 'POST', '/contracts', 201,
     {'warehouseId': ctx['wh1'], 'customerId': str(uuid.uuid4()), 'effectiveDate': '2026-01-01',
      'expiryDate': '2027-12-31', 'unitPrice': 100000, 'freeTimeDays': 3, 'surchargeRate': 0.5}, token=T,
     check=lambda d: d['status'] == 'Draft' or f"status={d['status']}", store=lambda d: {'ctr': d['contract_id']})
step('Hợp đồng', 'Tạo Shipment khi hợp đồng còn Draft bị chặn', 'POST', '/shipments', 409,
     {'contractId': ctx['ctr'], 'shipper': 'A', 'consignee': 'B', 'carrier': 'C'}, token=T)
step('Hợp đồng', 'Kích hoạt hợp đồng (Draft -> Active)', 'POST', f"/contracts/{ctx['ctr']}/activate", 201, token=T,
     check=lambda d: d['status'] == 'Active' or d['status'])
step('Hợp đồng', 'Kích hoạt lần 2 bị chặn (sai trạng thái)', 'POST', f"/contracts/{ctx['ctr']}/activate", 409, token=T)

# ---------- 5. Lô hàng ----------
step('Lô hàng', 'Tạo Shipment', 'POST', '/shipments', 201,
     {'contractId': ctx['ctr'], 'shipper': 'ACME', 'consignee': 'Beta', 'carrier': 'MSC',
      'vessel': 'MSC Aurora', 'voyage': 'V001'}, token=T, store=lambda d: {'shp': d['shipment_id']})
for i in (1, 2):
    step('Lô hàng', f'Gán container {i} vào lô (kèm seal)', 'POST', f"/shipments/{ctx['shp']}/containers", 201,
         {'containerId': ctx[f'ct{i}'], 'sealNumber': f'SL{tag}{i}', 'sealType': 'Bolt'}, token=T,
         store=(lambda k: (lambda d: {f'sc{k}': d['shipment_container_id']}))(i))
step('Lô hàng', 'Khai báo hàng hoá (cargo)', 'POST', f"/shipment-containers/{ctx['sc1']}/cargo", 201,
     {'cargoType': 'Linh kiện điện tử', 'weight': 12000, 'isHazardous': False}, token=T)
step('Lô hàng', 'Khởi hành lô (Planned -> In Transit)', 'POST', f"/shipments/{ctx['shp']}/depart", 201, token=T,
     check=lambda d: d['status'] == 'In Transit' or d['status'])

# ---------- 6. Vòng đời Yard Visit (container 1) ----------
eta = iso(now - dt.timedelta(days=5))
step('Yard Visit', 'Tạo lượt lưu bãi, chụp free time từ hợp đồng', 'POST', '/yard-visits', 201,
     {'shipmentContainerId': ctx['sc1'], 'eta': eta}, token=T,
     check=lambda d: (d['status'] == 'PLANNED' and d['free_time_days_snapshot'] == 3) or d,
     store=lambda d: {'yv1': d['yard_visit_id']})
y1 = ctx['yv1']
step('Yard Visit', 'Stage khi còn PLANNED bị chặn', 'POST', f'/yard-visits/{y1}/stage', 409, token=T)
step('Yard Visit', 'Gate-in (PLANNED -> ARRIVED), ATA = 5 ngày trước', 'POST', f'/yard-visits/{y1}/gate-in', 201,
     {'ata': eta}, token=T, check=lambda d: d['status'] == 'ARRIVED' or d['status'])
step('Yard Visit', 'Shipment tự chuyển Arrived', 'GET', f"/shipments/{ctx['shp']}", 200, token=T,
     check=lambda d: d['status'] == 'Arrived' or d['status'])
step('Yard Visit', 'Kiểm tra Gate-in Pass mà thiếu warehouseId bị chặn', 'POST', f'/yard-visits/{y1}/inspections', 400,
     {'inspectionType': 'GateIn', 'sealCheck': True, 'result': 'Pass'}, token=T)
step('Yard Visit', 'Kiểm tra Gate-in Pass + chọn kho (ARRIVED -> IN_YARD)', 'POST', f'/yard-visits/{y1}/inspections', 201,
     {'inspectionType': 'GateIn', 'sealCheck': True, 'result': 'Pass', 'warehouseId': ctx['wh1']}, token=T)
step('Yard Visit', 'Yard Visit đã IN_YARD và gán kho', 'GET', f'/yard-visits/{y1}', 200, token=T,
     check=lambda d: (d['status'] == 'IN_YARD' and d['current_warehouse_id'] == ctx['wh1']) or d)
step('Yard Visit', 'Movement Gate-in được tự ghi', 'GET', f'/movements?yard_visit_id={y1}', 200, token=T,
     check=lambda d: any(m['movement_type'] == 'Gate-in' for m in d) or 'không có Gate-in')
step('Yard Visit', 'Kho A (sức chứa 1) đã đầy: 1/1', 'GET', f"/warehouses/{ctx['wh1']}/occupancy", 200, token=T,
     check=lambda d: (d['occupied'] == 1 and d['capacity'] == 1) or d)

# container 2: kho đầy
y2d = step('Yard Visit', 'Tạo lượt lưu bãi cho container 2', 'POST', '/yard-visits', 201,
           {'shipmentContainerId': ctx['sc2'], 'eta': iso(now)}, token=T, store=lambda d: {'yv2': d['yard_visit_id']})
y2 = ctx['yv2']
step('Yard Visit', 'Container 2 gate-in', 'POST', f'/yard-visits/{y2}/gate-in', 201, {}, token=T)
step('Yard Visit', 'Gán vào kho A đã đầy bị chặn', 'POST', f'/yard-visits/{y2}/inspections', 409,
     {'inspectionType': 'GateIn', 'sealCheck': True, 'result': 'Pass', 'warehouseId': ctx['wh1']}, token=T)
step('Yard Visit', 'Kiểm tra Gate-in Fail -> REJECTED (trạng thái cuối)', 'POST', f'/yard-visits/{y2}/inspections', 201,
     {'inspectionType': 'GateIn', 'sealCheck': False, 'result': 'Fail', 'failReason': 'seal_mismatch'}, token=T)
step('Yard Visit', 'Lượt bị từ chối: tự có Event Rejected', 'GET', f'/events?yard_visit_id={y2}', 200, token=T,
     check=lambda d: any(e['event_type'] == 'Rejected' for e in d) or 'không có Event Rejected')

# sự cố hải quan chặn stage
step('Sự cố', 'Ghi Event Customs Hold cho container 1', 'POST', '/events', 201,
     {'yardVisitId': y1, 'eventType': 'CustomsHold', 'description': 'Hải quan giữ hàng kiểm tra'}, token=T,
     store=lambda d: {'ev1': d['event_id']})
step('Sự cố', 'Stage bị chặn khi còn Customs Hold chưa giải quyết', 'POST', f'/yard-visits/{y1}/stage', 409, token=T)
step('Sự cố', 'Giải quyết sự cố (Open -> Resolved)', 'POST', f"/events/{ctx['ev1']}/resolve", 201,
     {'resolutionNote': 'Đã thông quan'}, token=T)
step('Yard Visit', 'Chuyển kho sang kho B (relocation)', 'POST', '/movements/relocate', 201,
     {'yardVisitId': y1, 'toWarehouseId': ctx['wh2'], 'reason': 'Cân đối tải kho'}, token=T)
step('Yard Visit', 'Stage (IN_YARD -> STAGING)', 'POST', f'/yard-visits/{y1}/stage', 201, token=T,
     check=lambda d: d['status'] == 'STAGING' or d['status'])
step('Yard Visit', 'Gate-out khi chưa có Inspection Gate-out bị chặn', 'POST', f'/yard-visits/{y1}/gate-out', 409, {}, token=T)
step('Yard Visit', 'Kiểm tra Gate-out Pass', 'POST', f'/yard-visits/{y1}/inspections', 201,
     {'inspectionType': 'GateOut', 'sealCheck': True, 'result': 'Pass'}, token=T)
step('Yard Visit', 'Gate-out (STAGING -> DEPARTED), ATD = bây giờ', 'POST', f'/yard-visits/{y1}/gate-out', 201,
     {'atd': iso(now)}, token=T, check=lambda d: (d['status'] == 'DEPARTED' and d['current_warehouse_id'] is None) or d)
step('Yard Visit', 'Đóng lượt (DEPARTED -> CLOSED)', 'POST', f'/yard-visits/{y1}/close', 201, token=T,
     check=lambda d: d['status'] == 'CLOSED' or d['status'])
step('Yard Visit', 'Container 2 (đã REJECTED) không đóng được lô', 'GET', f"/shipments/{ctx['shp']}", 200, token=T,
     check=lambda d: d['status'] == 'Arrived' or d['status'])

# ---------- 7. Hoá đơn ----------
inv = step('Hoá đơn', 'Lập hoá đơn Storage Fee: 5 ngày, free 3, phụ phí 0,5 -> 600.000', 'POST', '/invoices', 201,
           {'contractId': ctx['ctr'], 'yardVisitId': y1, 'invoiceType': 'StorageFee'}, token=T,
           check=lambda d: (d['actual_storage_duration'] == 5 and d['overdue_days'] == 2 and
                            float(d['base_storage_fee']) == 500000 and float(d['surcharge_amount']) == 100000 and
                            float(d['total_amount']) == 600000) or d,
           store=lambda d: {'inv': d['invoice_id']})
step('Hoá đơn', 'Storage Fee thiếu yardVisitId bị chặn', 'POST', '/invoices', 400,
     {'contractId': ctx['ctr'], 'invoiceType': 'StorageFee'}, token=T)
step('Hoá đơn', 'Thanh toán một phần 200.000 -> Partial', 'POST', f"/invoices/{ctx['inv']}/payments", 201,
     {'amountPaid': 200000, 'paymentMethod': 'BankTransfer', 'paymentDate': iso(now)}, token=T)
step('Hoá đơn', 'Trạng thái hoá đơn: Partial', 'GET', f"/invoices/{ctx['inv']}", 200, token=T,
     check=lambda d: d['payment_status'] == 'Partial' or d['payment_status'])
step('Hoá đơn', 'Trả vượt tổng hoá đơn bị chặn', 'POST', f"/invoices/{ctx['inv']}/payments", 400,
     {'amountPaid': 500000, 'paymentMethod': 'Cash', 'paymentDate': iso(now)}, token=T)
step('Hoá đơn', 'Thanh toán nốt 400.000 -> Paid', 'POST', f"/invoices/{ctx['inv']}/payments", 201,
     {'amountPaid': 400000, 'paymentMethod': 'Cash', 'paymentDate': iso(now)}, token=T)
step('Hoá đơn', 'Trạng thái hoá đơn: Paid', 'GET', f"/invoices/{ctx['inv']}", 200, token=T,
     check=lambda d: d['payment_status'] == 'Paid' or d['payment_status'])

# ---------- 8. Báo cáo ----------
step('Báo cáo', 'Doanh thu theo hợp đồng', 'GET', f"/reports/revenue?contract_id={ctx['ctr']}", 200, token=T,
     check=lambda d: (d['totalInvoiced'] == 600000 and d['totalPaid'] == 600000 and d['totalReceivable'] == 0) or d)
step('Báo cáo', 'Container quá free time', 'GET', '/reports/overdue-containers', 200, token=T)
step('Báo cáo', 'Lịch lưu bãi', 'GET', '/reports/yard-visit-schedule', 200, token=T)

passed = sum(1 for r in results if r['ok'])
print(f'\nTỔNG: {passed}/{len(results)} bước đạt')
if OUT:
    json.dump({'passed': passed, 'total': len(results), 'results': results, 'tag': tag}, open(OUT, 'w', encoding='utf-8'),
              ensure_ascii=False, indent=1)
sys.exit(0 if passed == len(results) else 1)
