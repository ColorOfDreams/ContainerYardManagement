// db/seed-swagger.js — nạp bộ dữ liệu test có ID CỐ ĐỊNH để thử API trên Swagger.
// Danh sách ID và giá trị dán sẵn: docs/Swagger_Test_Data.md
//
// Chạy (sau db:seed):
//   docker compose exec management-service npm run db:seed:swagger
//
// Chạy lại bao nhiêu lần cũng được: script đưa bộ dữ liệu test về trạng thái
// ban đầu. Nó xoá những gì phát sinh quanh các bản ghi test (lượt lưu bãi,
// kiểm tra, di chuyển, sự cố, hoá đơn, thanh toán) và không đụng tới dữ liệu
// khác. Chỉ dùng cho môi trường dev/local.

const { Pool } = require('pg');
const bcrypt = require('bcryptjs');

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

// Dạng <nhóm>-0000-4000-8000-<số thứ tự>: là UUID hợp lệ mà vẫn dễ đọc.
const id = (group, n) => `${group}-0000-4000-8000-${String(n).padStart(12, '0')}`;
const warehouseId = (n) => id('10000000', n);
const vehicleId = (n) => id('20000000', n);
const contractId = (n) => id('30000000', n);
const containerId = (n) => id('40000000', n);
const shipmentId = (n) => id('50000000', n);
const shipmentContainerId = (n) => id('60000000', n);
const cargoId = (n) => id('61000000', n);
const yardVisitId = (n) => id('70000000', n);
const inspectionId = (n) => id('80000000', n);
const movementId = (n) => id('81000000', n);
const eventId = (n) => id('90000000', n);
const invoiceId = (n) => id('a0000000', n);
const paymentId = (n) => id('b0000000', n);
const customerId = (n) => id('c0000000', n);
const userId = (n) => id('d0000000', n);
const roleId = (n) => id('e0000000', n);
const permissionId = (n) => id('f0000000', n);

const PASSWORD = 'Passw0rd1';
// Dùng chung một mốc thời gian để số ngày lưu bãi tính ra tròn (vd atd - ata = 14).
const NOW = Date.now();
const days = (n) => new Date(NOW + n * 86400000);

const warehouses = [
  [warehouseId(1), 'Kho Test A', 'Cat Lai, TP.HCM', 100],
  [warehouseId(2), 'Kho Test B', 'Cai Mep, Vung Tau', 50],
];

const vehicles = [
  [vehicleId(1), '99C-00001', 'Xe đầu kéo', 30000, 'AVAILABLE'],
  [vehicleId(2), '99C-00002', 'Xe tải', 15000, 'AVAILABLE'],
  [vehicleId(3), '99C-00003', 'Xe container', 25000, 'MAINTENANCE'],
];

// [id, kho, khách, hiệu lực, hết hạn, đơn giá, ngày miễn phí, phụ phí, trạng thái]
const contracts = [
  [contractId(1), warehouseId(1), customerId(1), days(-60), days(365), 100, 5, 0.1, 'Active'],
  [contractId(2), warehouseId(1), customerId(1), days(0), days(365), 120, 7, 0.05, 'Draft'],
  [contractId(3), warehouseId(2), customerId(2), days(-30), days(180), 90, 3, 0.08, 'Active'],
];

// 1..10 gắn vào lô hàng, 11..14 để thử các API container
const containers = [
  ...Array.from({ length: 10 }, (_, i) => [containerId(i + 1), 'AVAILABLE']),
  [containerId(11), 'AVAILABLE'], // rảnh: thêm vào lô hàng
  [containerId(12), 'AVAILABLE'], // thử /maintenance
  [containerId(13), 'MAINTENANCE'], // thử /available
  [containerId(14), 'AVAILABLE'], // thử /damage
].map(([cid, status], i) => [cid, `TSTU${String(i + 1).padStart(7, '0')}`, 'Dry Van', '40HC', 3800, 32500, 28700, 76, status]);

// [id, hợp đồng, trạng thái]
const shipments = [
  [shipmentId(1), contractId(1), 'Planned'], // depart, thêm container
  [shipmentId(2), contractId(1), 'Arrived'], // đã tới bãi
  [shipmentId(3), contractId(1), 'In Transit'], // gate-in lượt đầu -> Arrived
];

// Dòng n gắn container n. Lượt lưu bãi n dùng shipment container n.
const shipmentOfContainer = { 1: 3, 2: 3, 3: 2, 4: 2, 5: 2, 6: 2, 7: 2, 8: 2, 9: 2, 10: 1 };

// [số, trạng thái, kho hiện tại, ata (số ngày so với hôm nay), atd]
// Số 3 và 10 cố ý không có lượt lưu bãi trước (10 dùng để POST /yard-visits).
const yardVisits = [
  [1, 'PLANNED', null, null, null], // gate-in
  [2, 'PLANNED', null, null, null], // cancel
  [4, 'ARRIVED', null, 0, null], // kiểm tra Gate-in
  [5, 'IN_YARD', 1, -20, null], // relocate (quá free time)
  [6, 'IN_YARD', 1, -10, null], // stage
  [7, 'STAGING', 1, -8, null], // kiểm tra Gate-out rồi gate-out
  [8, 'DEPARTED', null, -15, -1], // close, tạo hoá đơn quyết toán
  [9, 'IN_YARD', 1, -3, null], // đang bị hải quan giữ
];

async function insert(client, table, columns, row, onConflict = '') {
  const placeholders = columns.map((_, i) => `$${i + 1}`).join(', ');
  await client.query(`INSERT INTO management.${table} (${columns.join(', ')}) VALUES (${placeholders}) ${onConflict}`, row);
}

// Ghi đè về trạng thái ban đầu nếu bản ghi đã tồn tại.
async function upsert(client, table, columns, row) {
  const [key, ...rest] = columns;
  const updates = rest.map((c) => `${c} = EXCLUDED.${c}`).join(', ');
  await insert(client, table, columns, row, `ON CONFLICT (${key}) DO UPDATE SET ${updates}`);
}

async function ids(client, sql, params) {
  const result = await client.query(sql, params);
  return result.rows.map((row) => Object.values(row)[0]);
}

async function cleanup(client) {
  // Bản ghi do các ví dụ POST trong tài liệu tạo ra (nhận diện bằng mã duy nhất)
  const createdContainers = await ids(client, `SELECT container_id FROM management.container WHERE container_code = $1`, ['TSTU9000001']);
  const containerIds = [...containers.map((c) => c[0]), ...createdContainers];

  const testSc = await ids(
    client,
    `SELECT shipment_container_id FROM management.shipment_container
     WHERE shipment_id = ANY($1) OR container_id = ANY($2)`,
    [shipments.map((s) => s[0]), containerIds],
  );
  const testVisits = await ids(client, `SELECT yard_visit_id FROM management.yard_visit WHERE shipment_container_id = ANY($1)`, [testSc]);
  const testInvoices = await ids(
    client,
    `SELECT invoice_id FROM management.invoice WHERE yard_visit_id = ANY($1) OR contract_id = ANY($2)`,
    [testVisits, contracts.map((c) => c[0])],
  );

  await client.query(`DELETE FROM management.payment WHERE invoice_id = ANY($1)`, [testInvoices]);
  await client.query(`DELETE FROM management.invoice WHERE invoice_id = ANY($1)`, [testInvoices]);
  for (const table of ['inspection', 'movement', 'event', 'yard_visit']) {
    await client.query(`DELETE FROM management.${table} WHERE yard_visit_id = ANY($1)`, [testVisits]);
  }
  await client.query(`DELETE FROM management.shipment_container WHERE shipment_container_id = ANY($1)`, [testSc]); // cargo xoá theo
  await client.query(`DELETE FROM management.container WHERE container_id = ANY($1)`, [createdContainers]);

  await client.query(
    `UPDATE management.movement SET vehicle_id = NULL
     WHERE vehicle_id IN (SELECT vehicle_id FROM management.vehicle WHERE plate_number = '99C-90001')`,
  );
  await client.query(`DELETE FROM management.vehicle WHERE plate_number = '99C-90001'`);
  await client.query(`DELETE FROM management.user WHERE email = 'swagger.new@example.local'`);
  await client.query(`DELETE FROM management.role WHERE code = 'SWAGGER_NEW'`);
  await client.query(`DELETE FROM management.permission WHERE code = 'swagger:new'`);
}

async function seedAccounts(client) {
  const admin = await client.query(
    `SELECT r.role_id, COUNT(rp.permission_id)::int AS total
     FROM management.role r
     LEFT JOIN management.role_permission rp ON rp.role_id = r.role_id
     WHERE r.code = 'ADMIN' GROUP BY r.role_id`,
  );
  if (!admin.rows.length || admin.rows[0].total < 44) {
    throw new Error('Vai trò ADMIN chưa đủ quyền. Chạy "npm run db:seed" trước rồi chạy lại.');
  }

  // Permission rời (không gán cho role nào) để thử GET/PATCH/DELETE
  await client.query(`DELETE FROM management.permission WHERE permission_id = $1 OR code = $2`, [permissionId(1), 'swagger:test']);
  await insert(client, 'permission', ['permission_id', 'code', 'name'], [permissionId(1), 'swagger:test', 'Quyền test Swagger']);

  const roles = [
    [roleId(1), 'SWAGGER_VIEWER', 'Chỉ xem hợp đồng (test 403)'],
    [roleId(2), 'SWAGGER_ROLE', 'Role test sửa/xoá'],
  ];
  for (const [rid, code, name] of roles) {
    await client.query(`DELETE FROM management.role WHERE role_id = $1 OR code = $2`, [rid, code]);
    await insert(client, 'role', ['role_id', 'code', 'name'], [rid, code, name]);
  }
  await client.query(
    `INSERT INTO management.role_permission (role_id, permission_id)
     SELECT $1, permission_id FROM management.permission WHERE code = 'contract:read'`,
    [roleId(1)],
  );

  const passwordHash = await bcrypt.hash(PASSWORD, 12);
  const users = [
    [userId(1), 'swagger@example.local', 'Swagger Admin', admin.rows[0].role_id],
    [userId(2), 'swagger.viewer@example.local', 'Swagger Viewer', roleId(1)],
    [userId(3), 'swagger.target@example.local', 'Swagger Target', null],
    [userId(4), 'swagger.reset@example.local', 'Swagger Reset', null],
  ];
  for (const [uid, email, name, rid] of users) {
    await client.query(`DELETE FROM management.user WHERE user_id = $1 OR email = $2`, [uid, email]);
    await insert(client, 'user', ['user_id', 'email', 'password_hash', 'display_name'], [uid, email, passwordHash, name]);
    if (rid) await insert(client, 'user_role', ['user_id', 'role_id'], [uid, rid]);
  }
}

async function seedBusiness(client) {
  for (const row of warehouses) await upsert(client, 'warehouse', ['warehouse_id', 'name', 'address', 'capacity'], row);
  for (const row of vehicles) await upsert(client, 'vehicle', ['vehicle_id', 'plate_number', 'vehicle_type', 'capacity', 'status'], row);
  for (const row of contracts) {
    await upsert(
      client,
      'contract',
      ['contract_id', 'warehouse_id', 'customer_id', 'effective_date', 'expiry_date', 'unit_price', 'free_time_days', 'surcharge_rate', 'status'],
      row,
    );
  }
  for (const row of containers) {
    await upsert(
      client,
      'container',
      ['container_id', 'container_code', 'container_type', 'size_type_code', 'tare_weight', 'max_gross_weight', 'max_payload', 'capacity', 'status'],
      row,
    );
  }
  for (const [sid, cid, status] of shipments) {
    await upsert(
      client,
      'shipment',
      ['shipment_id', 'contract_id', 'shipper', 'consignee', 'carrier', 'origin', 'loading_port', 'discharge_port', 'vessel', 'voyage', 'status'],
      [sid, cid, 'Song Hong Logistics', 'Viet Thinh Trading', 'Maersk Line', 'Singapore', 'Singapore', 'Cat Lai', 'Maersk 101', 'V101N', status],
    );
  }
  for (const [n, shipment] of Object.entries(shipmentOfContainer)) {
    await insert(
      client,
      'shipment_container',
      ['shipment_container_id', 'shipment_id', 'container_id', 'seal_number', 'seal_type', 'gross_weight_actual'],
      [shipmentContainerId(n), shipmentId(shipment), containerId(n), `SL-TEST-${n}`, 'Bolt Seal', 18000],
    );
  }
  for (const [n, sc] of [[1, 4], [2, 5]]) {
    await insert(
      client,
      'cargo',
      ['cargo_id', 'shipment_container_id', 'cargo_type', 'weight', 'volume'],
      [cargoId(n), shipmentContainerId(sc), 'Electronics', 12000, 45],
    );
  }

  for (const [n, status, warehouse, ata, atd] of yardVisits) {
    await insert(
      client,
      'yard_visit',
      ['yard_visit_id', 'shipment_container_id', 'current_warehouse_id', 'eta', 'etd', 'ata', 'atd', 'free_time_days_snapshot', 'status'],
      [
        yardVisitId(n),
        shipmentContainerId(n),
        warehouse ? warehouseId(warehouse) : null,
        days(ata ?? 1),
        days(7),
        ata === null ? null : days(ata),
        atd === null ? null : days(atd),
        5,
        status,
      ],
    );
  }

  const inspect = (n, visit, type) =>
    insert(
      client,
      'inspection',
      ['inspection_id', 'yard_visit_id', 'inspection_type', 'seal_check', 'result', 'inspected_by'],
      [inspectionId(n), yardVisitId(visit), type, true, 'Pass', userId(1)],
    );
  let n = 0;
  for (const visit of [5, 6, 7, 8, 9]) await inspect(++n, visit, 'Gate-in');
  await inspect(++n, 8, 'Gate-out');

  let m = 0;
  for (const visit of [5, 6, 7, 8, 9]) {
    await insert(
      client,
      'movement',
      ['movement_id', 'yard_visit_id', 'movement_type', 'to_warehouse_id', 'vehicle_id'],
      [movementId(++m), yardVisitId(visit), 'Gate-in', warehouseId(1), vehicleId(1)],
    );
  }

  await insert(
    client,
    'event',
    ['event_id', 'yard_visit_id', 'event_type', 'description', 'requested_by'],
    [eventId(1), yardVisitId(9), 'Customs Hold', 'Hải quan tạm giữ để kiểm hoá', 'Chi cục Hải quan'],
  );

  // Hoá đơn 1 chưa trả (thử thanh toán), hoá đơn 2 đã trả (xem lịch sử)
  const invoiceColumns = ['invoice_id', 'contract_id', 'yard_visit_id', 'invoice_type', 'total_amount', 'payment_status'];
  await insert(client, 'invoice', invoiceColumns, [invoiceId(1), contractId(1), yardVisitId(8), 'Storage Fee', 1000, 'Unpaid']);
  await insert(client, 'invoice', invoiceColumns, [invoiceId(2), contractId(1), yardVisitId(7), 'Deposit', 500, 'Paid']);
  await insert(
    client,
    'payment',
    ['payment_id', 'invoice_id', 'amount_paid', 'payment_method', 'payment_date', 'note'],
    [paymentId(1), invoiceId(2), 500, 'Bank Transfer', days(-2), 'Đặt cọc'],
  );
}

async function main() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await cleanup(client);
    await seedAccounts(client);
    await seedBusiness(client);
    await client.query('COMMIT');
    console.log('Đã nạp dữ liệu test Swagger (xem docs/Swagger_Test_Data.md).');
    console.log(`Đăng nhập: swagger@example.local / ${PASSWORD}`);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => pool.end());
