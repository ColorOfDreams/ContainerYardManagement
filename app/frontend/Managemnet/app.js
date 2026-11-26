'use strict';

// ============================================================
// UI đơn giản cho Management Service — HTML/JS thuần, không cần build.
// Quy ước của API (xem docs/API_Guide.md):
//   - Request body: camelCase  (vd warehouseId)
//   - Response:     snake_case (vd warehouse_id) — là dòng DB trả thẳng ra
// ============================================================

const ROW_LIMIT = 200; // bảng chỉ vẽ tối đa ngần này dòng, dùng ô tìm kiếm để lọc

// ---------- tiện ích DOM ----------
const $ = (selector, root = document) => root.querySelector(selector);

// Tạo element; text luôn đi qua createTextNode nên không có nguy cơ XSS.
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value == null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else el.setAttribute(key, value === true ? '' : value);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

const short = (id) => (id ? String(id).slice(0, 8) : '—');
const toSnake = (name) => name.replace(/[A-Z]/g, (m) => '_' + m.toLowerCase());
const fmtDate = (v) => (v ? String(v).slice(0, 10) : '—');
const fmtDateTime = (v) => (v ? new Date(v).toLocaleString('vi-VN') : '—');
const fmtMoney = (v) => (v == null ? '—' : Number(v).toLocaleString('vi-VN'));
// crypto.randomUUID chỉ có ở secure context (https/localhost) — fallback cho trường hợp mở bằng IP LAN
const newUuid = () => globalThis.crypto?.randomUUID?.() ??
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
const toLocalInput =(date) => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

function safeStorage(kind) {
  try { return window[kind]; } catch { return null; }
}
const local = safeStorage('localStorage');
const sess = safeStorage('sessionStorage');
const readJson = (storage, key) => {
  try { return JSON.parse(storage?.getItem(key) || 'null'); } catch { return null; }
};

// ---------- phiên đăng nhập ----------
let apiBase = local?.getItem('cyms_api') || 'http://localhost:3001';
let session = readJson(sess, 'cyms_session'); // { accessToken, refreshToken, email, roles }

function saveSession(tokens, email) {
  let roles = [];
  try {
    const payload = tokens.accessToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    roles = JSON.parse(atob(payload)).roles || [];
  } catch { /* token lạ — bỏ qua, chỉ để hiển thị */ }
  session = { ...tokens, email: email ?? session?.email, roles };
  try { sess?.setItem('cyms_session', JSON.stringify(session)); } catch { /* ignore */ }
}

function clearSession() {
  session = null;
  try { sess?.removeItem('cyms_session'); } catch { /* ignore */ }
}

// ---------- gọi API ----------
const cache = new Map(); // cache danh sách dùng cho dropdown; xoá hết sau mỗi thao tác ghi

async function refreshTokens() {
  try {
    const res = await fetch(apiBase + '/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: session.refreshToken }),
    });
    if (!res.ok) return false;
    saveSession(await res.json());
    return true;
  } catch { return false; }
}

async function api(method, path, body, canRetry = true) {
  const headers = { 'Content-Type': 'application/json' };
  if (session?.accessToken) headers.Authorization = 'Bearer ' + session.accessToken;

  let res;
  try {
    res = await fetch(apiBase + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new Error(`Không kết nối được tới ${apiBase} — service đã chạy chưa?`);
  }

  if (res.status === 401 && canRetry && session?.refreshToken && !path.startsWith('/auth/')) {
    if (await refreshTokens()) return api(method, path, body, false);
    logout();
    throw new Error('Phiên đăng nhập đã hết hạn, hãy đăng nhập lại');
  }

  const text = await res.text();
  let data = null;
  if (text) { try { data = JSON.parse(text); } catch { data = text; } }

  if (!res.ok) {
    let message = data && data.message;
    if (Array.isArray(message)) message = message.join('; ');
    if (res.status === 403) message = 'Bạn không có quyền thực hiện thao tác này';
    throw new Error(message || res.statusText);
  }
  if (method !== 'GET') cache.clear();
  return data;
}

// GET có cache — dùng cho dropdown và bảng tra cứu
function list(path) {
  if (!cache.has(path)) {
    cache.set(path, api('GET', path).catch((err) => { cache.delete(path); throw err; }));
  }
  return cache.get(path);
}

async function lookup(path, key) {
  try {
    return new Map((await list(path)).map((row) => [row[key], row]));
  } catch { return new Map(); } // thiếu quyền đọc bảng tra cứu thì hiện id rút gọn thay vì lỗi
}

// ---------- toast & modal ----------
let toastTimer;
function toast(message, bad = false) {
  const el = $('#toast');
  el.textContent = message;
  el.className = 'toast' + (bad ? ' bad' : '');
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, bad ? 6000 : 2500);
}

function openModal(title, content, wide = false) {
  const overlay = h('div', { class: 'overlay' });
  const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape' && overlay === $('#modal-root').lastChild) close(); };
  overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', onKey);
  overlay.append(
    h('div', { class: 'modal' + (wide ? ' wide' : '') },
      h('div', { class: 'modal-head' }, h('h3', null, title), h('button', { type: 'button', onclick: close, 'aria-label': 'Đóng' }, '×')),
      content),
  );
  $('#modal-root').append(overlay);
  return { close };
}

// ---------- form động ----------
// field: { name, label, type, required, options, parent, skip, hint, min, step, value }
//   type: text | number | date | datetime-local | select | checkbox | textarea
//   options: mảng [{value,label}] hoặc hàm async (giá trị field cha) => mảng
async function formModal({ title, fields, initial = {}, extra = {}, submit = 'Lưu', onSubmit, onDone = refreshView }) {
  const inputs = {};
  const form = h('form', { class: 'form' });
  const error = h('p', { class: 'error', hidden: true });

  for (const f of fields) {
    let input;
    if (f.type === 'checks') {
      // Nhóm checkbox chọn nhiều giá trị (role của user, permission của role) — gửi lên dạng mảng
      let opts = [];
      try { opts = (typeof f.options === 'function' ? await f.options() : f.options) || []; } catch (e) { toast(e.message, true); }
      const chosen = new Set(initial[f.name] ?? f.value ?? []);
      input = h('div', { class: 'checks' }, opts.length === 0
        ? h('span', { class: 'hint' }, 'Không có lựa chọn nào')
        : opts.map((o) => h('label', { class: 'check' }, h('input', { type: 'checkbox', value: o.value, checked: chosen.has(o.value) }), o.label)));
      inputs[f.name] = input;
      form.append(h('div', { class: 'field' }, h('span', { class: 'field-label' }, f.label), input,
        f.hint ? h('span', { class: 'hint' }, f.hint) : null));
      continue;
    }
    if (f.type === 'select') input = h('select', { name: f.name, required: f.required });
    else if (f.type === 'textarea') input = h('textarea', { name: f.name, rows: 3, required: f.required });
    else if (f.type === 'checkbox') input = h('input', { type: 'checkbox', name: f.name });
    else input = h('input', { type: f.type || 'text', name: f.name, required: f.required, min: f.min, step: f.step ?? (f.type === 'number' ? 'any' : null) });
    inputs[f.name] = input;

    const value = initial[f.name] ?? f.value;
    if (value != null && f.type !== 'select') {
      if (f.type === 'checkbox') input.checked = !!value;
      else input.value = value;
    }
    form.append(h('label', { class: f.type === 'checkbox' ? 'check' : null },
      f.type === 'checkbox' ? [input, f.label] : [f.label + (f.required ? ' *' : ''), input],
      f.hint ? h('span', { class: 'hint' }, f.hint) : null));
  }

  async function fillSelect(f) {
    const select = inputs[f.name];
    const parentValue = f.parent ? inputs[f.parent].value : undefined;
    let opts = [];
    try { opts = (typeof f.options === 'function' ? await f.options(parentValue) : f.options) || []; } catch (e) { toast(e.message, true); }
    const previous = select.value;
    select.replaceChildren(
      h('option', { value: '' }, f.required ? '— chọn —' : '— không chọn —'),
      ...opts.map((o) => h('option', { value: o.value }, o.label)));
    const wanted = initial[f.name] ?? previous;
    if (wanted != null) select.value = wanted;
  }
  const selects = fields.filter((f) => f.type === 'select');
  for (const f of fields) {
    if (f.parent) inputs[f.parent].addEventListener('change', () => fillSelect(f));
  }
  for (const f of selects) await fillSelect(f);

  const cancel = h('button', { type: 'button', class: 'btn' }, 'Huỷ');
  const ok = h('button', { type: 'submit', class: 'btn primary' }, submit);
  form.append(error, h('div', { class: 'form-actions' }, cancel, ok));
  const modal = openModal(title, form);
  cancel.addEventListener('click', modal.close);
  const firstInput = form.querySelector('input,select,textarea');
  if (firstInput) firstInput.focus();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = { ...extra };
    for (const f of fields) {
      if (f.skip) continue;
      const el = inputs[f.name];
      if (f.type === 'checkbox') { payload[f.name] = el.checked; continue; }
      if (f.type === 'checks') { payload[f.name] = [...el.querySelectorAll('input:checked')].map((i) => i.value); continue; }
      let v = el.value.trim();
      if (v === '') continue;
      if (f.type === 'number') v = Number(v);
      else if (f.type === 'datetime-local') v = new Date(v).toISOString();
      payload[f.name] = v;
    }
    ok.disabled = true;
    error.hidden = true;
    try {
      await onSubmit(payload);
      modal.close();
      toast('Thành công');
      await onDone();
    } catch (err) {
      error.textContent = err.message;
      error.hidden = false;
      ok.disabled = false;
    }
  });
}

// ---------- bảng ----------
const BADGE = {
  ok: ['AVAILABLE', 'Active', 'Paid', 'Resolved', 'CLOSED', 'Completed', 'Pass', 'DEPARTED'],
  info: ['PLANNED', 'Planned', 'ARRIVED', 'Arrived', 'IN_YARD', 'STAGING', 'In Transit', 'IN_USE', 'Partial'],
  warn: ['MAINTENANCE', 'Draft', 'Open', 'Unpaid'],
  bad: ['DAMAGED', 'REJECTED', 'CANCELLED', 'Terminated', 'Expired', 'Fail'],
};
function badge(value) {
  if (value == null) return '—';
  const tone = Object.keys(BADGE).find((key) => BADGE[key].includes(value));
  return h('span', { class: 'badge' + (tone ? ' ' + tone : '') }, value);
}

// col: { t: tiêu đề, k: khoá snake_case, type: date|datetime|money|id|badge|bool|num, f: (row, ctx) => giá trị }
function cell(col, row, ctx) {
  const value = col.f ? col.f(row, ctx) : row[col.k];
  if (value != null && value.nodeType) return value;
  switch (col.type) {
    case 'date': return fmtDate(value);
    case 'datetime': return fmtDateTime(value);
    case 'money': return fmtMoney(value);
    case 'id': return short(value);
    case 'badge': return badge(value);
    case 'bool': return value ? 'Có' : 'Không';
    default: return value == null || value === '' ? '—' : String(value);
  }
}

function action(label, fn, opts = {}) {
  return h('button', {
    class: 'btn small' + (opts.danger ? ' danger' : ''),
    onclick: async (e) => {
      const button = e.currentTarget; // currentTarget bị null sau await nên phải giữ lại
      if (opts.confirm && !window.confirm(opts.confirm)) return;
      button.disabled = true;
      try {
        await fn();
        if (!opts.noToast) toast('Thành công');
        await (opts.onDone || refreshView)();
      } catch (err) {
        toast(err.message, true);
      } finally {
        button.disabled = false;
      }
    },
  }, label);
}

function tableEl(cols, rows, { ctx = {}, actions, limit = ROW_LIMIT } = {}) {
  if (rows.length === 0) return h('div', { class: 'table-wrap' }, h('div', { class: 'empty' }, 'Không có dữ liệu'));
  const shown = rows.slice(0, limit);
  const table = h('table', null,
    h('thead', null, h('tr', null, cols.map((c) => h('th', null, c.t)), actions ? h('th', null, 'Thao tác') : null)),
    h('tbody', null, shown.map((row) =>
      h('tr', null,
        cols.map((c) => h('td', { class: c.type === 'money' || c.type === 'num' ? 'num' : null }, cell(c, row, ctx))),
        actions ? h('td', { class: 'actions' }, actions(row)) : null))));
  const wrap = h('div', { class: 'table-wrap' }, table);
  if (rows.length > shown.length) {
    wrap.append(h('div', { class: 'empty small' }, `Hiển thị ${shown.length}/${rows.length} dòng — dùng ô tìm kiếm để lọc.`));
  }
  return wrap;
}

// ---------- nguồn dropdown ----------
const optionsFrom = (path, key, label, filter = () => true) => async () =>
  (await list(path)).filter(filter).map((row) => ({ value: row[key], label: label(row) }));

const warehouseOptions = optionsFrom('/warehouses', 'warehouse_id', (w) => `${w.name} (sức chứa ${w.capacity})`);
const vehicleOptions = optionsFrom('/vehicles', 'vehicle_id', (v) => `${v.plate_number} · ${v.status}`);
const contractLabel = (c) => `${short(c.contract_id)} · ${c.status} · ${fmtDate(c.effective_date)} → ${fmtDate(c.expiry_date)}`;

const enumOptions = (...values) => values.map((v) => (Array.isArray(v) ? { value: v[0], label: v[1] } : { value: v, label: v }));

// Nút mở modal (không toast, không tải lại bảng — modal tự lo việc đó khi submit)
const modalButton = (label, open, opts = {}) =>
  action(label, () => new Promise((resolve) => { open(); resolve(); }), { noToast: true, onDone: async () => {}, ...opts });

// /users, /roles, /permissions trả { data, meta } → lấy mảng data
async function pagedRows(path) {
  const result = await list(path);
  return Array.isArray(result) ? result : result?.data ?? [];
}

const roleCodeOptions = async () =>
  (await pagedRows('/roles')).map((r) => ({ value: r.code, label: `${r.code} — ${r.name}` }));

// Danh mục permission để gán cho role. PATCH /roles THAY THẾ toàn bộ tập permission của role,
// nên danh mục phải chứa mọi permission role đang có — nếu không, lưu form sẽ âm thầm xoá chúng.
// API /permissions chỉ trả 20 dòng đầu, vì vậy gộp thêm permission lấy từ chính các role.
async function permissionCodeOptions() {
  const [roles, permissions] = await Promise.all([pagedRows('/roles'), pagedRows('/permissions')]);
  const codes = new Set(permissions.map((p) => p.code));
  for (const role of roles) for (const p of role.permissions || []) codes.add(p.code);
  return [...codes].sort().map((code) => ({ value: code, label: code }));
}

// ---------- các view CRUD ----------
const warehouseFields = [
  { name: 'name', label: 'Tên kho', required: true },
  { name: 'address', label: 'Địa chỉ' },
  { name: 'capacity', label: 'Sức chứa', type: 'number', required: true, min: 1, step: 1, hint: 'Số Yard Visit tối đa đồng thời' },
];

const containerFields = (isCreate) => [
  ...(isCreate ? [{ name: 'containerCode', label: 'Mã container', required: true, hint: 'VD MSCU1234567 (không được trùng)' }] : []),
  { name: 'containerType', label: 'Loại container', required: true, value: 'Dry Van' },
  { name: 'sizeTypeCode', label: 'Size/Type', required: true, value: '40HC' },
  { name: 'tareWeight', label: 'Tare weight', type: 'number', min: 0 },
  { name: 'maxGrossWeight', label: 'Max gross weight', type: 'number', min: 0 },
  { name: 'maxPayload', label: 'Max payload', type: 'number', min: 0 },
  { name: 'capacity', label: 'Capacity', type: 'number', min: 0 },
];

const shipmentTextFields = [
  { name: 'shipper', label: 'Shipper', required: true },
  { name: 'consignee', label: 'Consignee', required: true },
  { name: 'carrier', label: 'Carrier', required: true },
];

function crud(cfg) {
  return {
    title: cfg.title,
    canCreate: !!cfg.create,
    async render() {
      const [raw, ctx] = await Promise.all([
        list(cfg.path),
        Promise.all(Object.entries(cfg.lookups || {}).map(async ([name, [path, key]]) => [name, await lookup(path, key)]))
          .then(Object.fromEntries),
      ]);
      // /users, /roles, /permissions trả { data, meta } (có phân trang) thay vì mảng thuần
      let rows = raw;
      let notice = null;
      if (!Array.isArray(raw)) {
        rows = raw?.data ?? [];
        const total = raw?.meta?.total;
        if (total > rows.length) notice = `API chỉ trả ${rows.length}/${total} dòng đầu (endpoint này chưa nhận tham số phân trang).`;
      }
      return { rows, ctx, notice, cols: cfg.cols, actions: cfg.actions && ((row) => cfg.actions(row, ctx)) };
    },
    create: cfg.create,
  };
}

// Form sửa: giá trị ban đầu lấy từ dòng hiện tại (snake_case -> camelCase)
function editAction(path, idKey, fields) {
  return (row) => action('Sửa', () => new Promise((resolve) => {
    const initial = {};
    for (const f of fields) {
      const v = row[toSnake(f.name)];
      initial[f.name] = f.type === 'date' && v ? fmtDate(v) : v;
    }
    formModal({
      title: 'Cập nhật', fields: fields.filter((f) => !f.createOnly), initial,
      onSubmit: (payload) => api('PATCH', `${path}/${row[idKey]}`, payload),
    });
    resolve();
  }), { noToast: true, onDone: async () => {} });
}

const VIEWS = {
  dashboard: { title: 'Tổng quan', render: renderDashboard, noSearch: true },

  warehouses: crud({
    title: 'Kho (Warehouse)', path: '/warehouses',
    cols: [
      { t: 'ID', k: 'warehouse_id', type: 'id' }, { t: 'Tên', k: 'name' }, { t: 'Địa chỉ', k: 'address' },
      { t: 'Sức chứa', k: 'capacity', type: 'num' },
    ],
    actions: (row) => [
      editAction('/warehouses', 'warehouse_id', warehouseFields)(row),
      action('Dung lượng', async () => {
        const o = await api('GET', `/warehouses/${row.warehouse_id}/occupancy`);
        toast(`${row.name}: đang chứa ${o.occupied}/${o.capacity} (${Math.round(o.occupancy_rate * 100)}%)`);
      }, { noToast: true, onDone: async () => {} }),
    ],
    create: { title: 'Thêm kho', fields: warehouseFields, submit: (p) => api('POST', '/warehouses', p) },
  }),

  contracts: crud({
    title: 'Hợp đồng (Contract)', path: '/contracts',
    lookups: { warehouses: ['/warehouses', 'warehouse_id'] },
    cols: [
      { t: 'ID', k: 'contract_id', type: 'id' },
      { t: 'Kho', k: 'warehouse_id', f: (r, c) => c.warehouses.get(r.warehouse_id)?.name ?? short(r.warehouse_id) },
      { t: 'Khách hàng', k: 'customer_id', type: 'id' },
      { t: 'Hiệu lực', k: 'effective_date', type: 'date' }, { t: 'Hết hạn', k: 'expiry_date', type: 'date' },
      { t: 'Đơn giá/ngày', k: 'unit_price', type: 'money' }, { t: 'Free time (ngày)', k: 'free_time_days', type: 'num' },
      { t: 'Phụ phí', k: 'surcharge_rate', type: 'num' }, { t: 'Trạng thái', k: 'status', type: 'badge' },
    ],
    actions: (row) => [
      editAction('/contracts', 'contract_id', [
        { name: 'unitPrice', label: 'Đơn giá/ngày', type: 'number', min: 0 },
        { name: 'freeTimeDays', label: 'Free time (ngày)', type: 'number', min: 0 },
        { name: 'surchargeRate', label: 'Hệ số phụ phí', type: 'number', min: 0 },
        { name: 'paymentTerms', label: 'Điều khoản thanh toán' },
        { name: 'expiryDate', label: 'Ngày hết hạn', type: 'date' },
      ])(row),
      row.status === 'Draft' && action('Kích hoạt', () => api('POST', `/contracts/${row.contract_id}/activate`)),
      row.status === 'Active' && action('Chấm dứt', () => new Promise((resolve) => {
        formModal({
          title: 'Chấm dứt hợp đồng', submit: 'Chấm dứt',
          fields: [{ name: 'reason', label: 'Lý do', type: 'textarea', required: true }],
          onSubmit: (p) => api('POST', `/contracts/${row.contract_id}/terminate`, p),
        });
        resolve();
      }), { noToast: true, onDone: async () => {} }),
    ],
    create: {
      title: 'Thêm hợp đồng (trạng thái Draft)',
      fields: [
        { name: 'warehouseId', label: 'Kho', type: 'select', required: true, options: warehouseOptions },
        { name: 'customerId', label: 'Customer ID (UUID)', required: true, value: newUuid(), hint: 'Chưa có bảng khách hàng — tự sinh UUID hoặc dán UUID có sẵn' },
        { name: 'effectiveDate', label: 'Ngày hiệu lực', type: 'date', required: true },
        { name: 'expiryDate', label: 'Ngày hết hạn', type: 'date', required: true },
        { name: 'unitPrice', label: 'Đơn giá/ngày', type: 'number', required: true, min: 0 },
        { name: 'freeTimeDays', label: 'Free time (ngày)', type: 'number', required: true, min: 0, step: 1 },
        { name: 'surchargeRate', label: 'Hệ số phụ phí', type: 'number', required: true, min: 0, hint: 'Phụ phí = số ngày quá hạn × đơn giá × hệ số' },
        { name: 'paymentTerms', label: 'Điều khoản thanh toán' },
      ],
      submit: (p) => api('POST', '/contracts', p),
    },
  }),

  containers: crud({
    title: 'Container', path: '/containers',
    cols: [
      { t: 'Mã', k: 'container_code' }, { t: 'Loại', k: 'container_type' }, { t: 'Size/Type', k: 'size_type_code' },
      { t: 'Tare', k: 'tare_weight', type: 'num' }, { t: 'Max payload', k: 'max_payload', type: 'num' },
      { t: 'Trạng thái', k: 'status', type: 'badge' },
    ],
    actions: (row) => [
      editAction('/containers', 'container_id', containerFields(false))(row),
      row.status === 'AVAILABLE' && action('Bảo trì', () => api('POST', `/containers/${row.container_id}/maintenance`)),
      row.status === 'MAINTENANCE' && action('Sẵn sàng', () => api('POST', `/containers/${row.container_id}/available`)),
      row.status !== 'DAMAGED' && action('Báo hỏng', () => api('POST', `/containers/${row.container_id}/damage`),
        { danger: true, confirm: 'DAMAGED là trạng thái cuối, không đảo ngược được. Tiếp tục?' }),
    ],
    create: { title: 'Thêm container', fields: containerFields(true), submit: (p) => api('POST', '/containers', p) },
  }),

  vehicles: crud({
    title: 'Phương tiện (Vehicle)', path: '/vehicles',
    cols: [
      { t: 'Biển số', k: 'plate_number' }, { t: 'Loại', k: 'vehicle_type' },
      { t: 'Tải trọng', k: 'capacity', type: 'num' }, { t: 'Trạng thái', k: 'status', type: 'badge' },
    ],
    actions: (row) => [
      editAction('/vehicles', 'vehicle_id', [
        { name: 'vehicleType', label: 'Loại xe', required: true },
        { name: 'capacity', label: 'Tải trọng', type: 'number', min: 0 },
      ])(row),
      row.status !== 'MAINTENANCE' && action('Bảo trì', () => api('POST', `/vehicles/${row.vehicle_id}/maintenance`)),
      row.status === 'MAINTENANCE' && action('Sẵn sàng', () => api('POST', `/vehicles/${row.vehicle_id}/available`)),
    ],
    create: {
      title: 'Thêm phương tiện',
      fields: [
        { name: 'plateNumber', label: 'Biển số', required: true, hint: 'VD 51C-12345 (không được trùng)' },
        { name: 'vehicleType', label: 'Loại xe', required: true, value: 'Xe đầu kéo' },
        { name: 'capacity', label: 'Tải trọng', type: 'number', min: 0 },
      ],
      submit: (p) => api('POST', '/vehicles', p),
    },
  }),

  shipments: crud({
    title: 'Lô hàng (Shipment)', path: '/shipments',
    cols: [
      { t: 'ID', k: 'shipment_id', type: 'id' }, { t: 'Hợp đồng', k: 'contract_id', type: 'id' },
      { t: 'Shipper', k: 'shipper' }, { t: 'Consignee', k: 'consignee' }, { t: 'Carrier', k: 'carrier' },
      { t: 'Tàu', k: 'vessel' }, { t: 'Chuyến', k: 'voyage' }, { t: 'Trạng thái', k: 'status', type: 'badge' },
    ],
    actions: (row) => [
      action('Container', () => shipmentContainersModal(row), { noToast: true, onDone: async () => {} }),
      row.status === 'Planned' && action('Khởi hành', () => api('POST', `/shipments/${row.shipment_id}/depart`)),
      editAction('/shipments', 'shipment_id', [
        ...shipmentTextFields,
        { name: 'loadingPort', label: 'Cảng xếp' }, { name: 'dischargePort', label: 'Cảng dỡ' },
        { name: 'vessel', label: 'Tàu' }, { name: 'voyage', label: 'Chuyến' },
      ])(row),
    ],
    create: {
      title: 'Thêm lô hàng',
      fields: [
        { name: 'contractId', label: 'Hợp đồng (phải Active)', type: 'select', required: true,
          options: optionsFrom('/contracts', 'contract_id', contractLabel, (c) => c.status === 'Active') },
        ...shipmentTextFields,
        { name: 'origin', label: 'Xuất xứ' }, { name: 'loadingPort', label: 'Cảng xếp' }, { name: 'dischargePort', label: 'Cảng dỡ' },
        { name: 'vessel', label: 'Tàu' }, { name: 'voyage', label: 'Chuyến' },
      ],
      submit: (p) => api('POST', '/shipments', p),
    },
  }),

  'yard-visits': crud({
    title: 'Lượt lưu bãi (Yard Visit)', path: '/yard-visits',
    lookups: { warehouses: ['/warehouses', 'warehouse_id'] },
    cols: [
      { t: 'ID', k: 'yard_visit_id', type: 'id' }, { t: 'Shipment-Container', k: 'shipment_container_id', type: 'id' },
      { t: 'Kho hiện tại', k: 'current_warehouse_id', f: (r, c) => (r.current_warehouse_id ? c.warehouses.get(r.current_warehouse_id)?.name ?? short(r.current_warehouse_id) : '—') },
      { t: 'ETA', k: 'eta', type: 'datetime' }, { t: 'ATA', k: 'ata', type: 'datetime' }, { t: 'ATD', k: 'atd', type: 'datetime' },
      { t: 'Free time', k: 'free_time_days_snapshot', type: 'num' }, { t: 'Trạng thái', k: 'status', type: 'badge' },
    ],
    actions: (row) => yardVisitActions(row),
    create: {
      title: 'Tạo lượt lưu bãi',
      fields: [
        { name: 'shipmentId', label: 'Shipment', type: 'select', required: true, skip: true,
          options: optionsFrom('/shipments', 'shipment_id', (s) => `${short(s.shipment_id)} · ${s.shipper} → ${s.consignee} · ${s.status}`) },
        { name: 'shipmentContainerId', label: 'Container trong shipment', type: 'select', required: true, parent: 'shipmentId',
          options: async (shipmentId) => {
            if (!shipmentId) return [];
            const [items, containers] = await Promise.all([api('GET', `/shipments/${shipmentId}/containers`), lookup('/containers', 'container_id')]);
            return items.map((i) => ({ value: i.shipment_container_id, label: `${containers.get(i.container_id)?.container_code ?? short(i.container_id)} · seal ${i.seal_number}` }));
          } },
        { name: 'eta', label: 'ETA (dự kiến đến)', type: 'datetime-local', required: true, value: toLocalInput(new Date()) },
        { name: 'etd', label: 'ETD (dự kiến rời)', type: 'datetime-local' },
      ],
      submit: (p) => api('POST', '/yard-visits', p),
    },
  }),

  invoices: crud({
    title: 'Hoá đơn (Invoice)', path: '/invoices',
    cols: [
      { t: 'ID', k: 'invoice_id', type: 'id' }, { t: 'Loại', k: 'invoice_type' }, { t: 'Hợp đồng', k: 'contract_id', type: 'id' },
      { t: 'Yard Visit', k: 'yard_visit_id', type: 'id' }, { t: 'Số ngày lưu', k: 'actual_storage_duration', type: 'num' },
      { t: 'Quá hạn', k: 'overdue_days', type: 'num' }, { t: 'Phí lưu bãi', k: 'base_storage_fee', type: 'money' },
      { t: 'Phụ phí', k: 'surcharge_amount', type: 'money' }, { t: 'Tổng', k: 'total_amount', type: 'money' },
      { t: 'Thanh toán', k: 'payment_status', type: 'badge' }, { t: 'Ngày lập', k: 'issued_at', type: 'datetime' },
    ],
    actions: (row) => [action('Thanh toán', () => paymentsModal(row), { noToast: true, onDone: async () => {} })],
    create: {
      title: 'Tạo hoá đơn',
      fields: [
        { name: 'contractId', label: 'Hợp đồng', type: 'select', required: true, options: optionsFrom('/contracts', 'contract_id', contractLabel) },
        { name: 'invoiceType', label: 'Loại hoá đơn', type: 'select', required: true,
          options: enumOptions(['StorageFee', 'Storage Fee (tự tính)'], ['FinalSettlement', 'Final Settlement (tự tính)'], 'Deposit', 'Other') },
        { name: 'yardVisitId', label: 'Yard Visit', type: 'select', hint: 'Bắt buộc với StorageFee / FinalSettlement',
          options: optionsFrom('/yard-visits', 'yard_visit_id', (v) => `${short(v.yard_visit_id)} · ${v.status} · ETA ${fmtDate(v.eta)}`) },
        { name: 'totalAmount', label: 'Số tiền', type: 'number', min: 0, hint: 'Bắt buộc với Deposit / Other; StorageFee và FinalSettlement tự tính nên bỏ trống' },
      ],
      submit: (p) => api('POST', '/invoices', p),
    },
  }),

  movements: crud({
    title: 'Di chuyển (Movement)', path: '/movements',
    lookups: { warehouses: ['/warehouses', 'warehouse_id'], vehicles: ['/vehicles', 'vehicle_id'] },
    cols: [
      { t: 'Loại', k: 'movement_type' }, { t: 'Yard Visit', k: 'yard_visit_id', type: 'id' },
      { t: 'Từ kho', f: (r, c) => (r.from_warehouse_id ? c.warehouses.get(r.from_warehouse_id)?.name ?? short(r.from_warehouse_id) : '—') },
      { t: 'Đến kho', f: (r, c) => (r.to_warehouse_id ? c.warehouses.get(r.to_warehouse_id)?.name ?? short(r.to_warehouse_id) : '—') },
      { t: 'Phương tiện', f: (r, c) => (r.vehicle_id ? c.vehicles.get(r.vehicle_id)?.plate_number ?? short(r.vehicle_id) : '—') },
      { t: 'Lý do', k: 'reason' }, { t: 'Lúc', k: 'moved_at', type: 'datetime' },
    ],
    // Gate-in / Rehandle / Gate-out do hệ thống tự tạo; chuyển kho thao tác ở màn Lượt lưu bãi
  }),

  events: crud({
    title: 'Sự cố (Event)', path: '/events',
    cols: [
      { t: 'ID', k: 'event_id', type: 'id' }, { t: 'Yard Visit', k: 'yard_visit_id', type: 'id' },
      { t: 'Loại', k: 'event_type' }, { t: 'Mô tả', k: 'description' }, { t: 'Người yêu cầu', k: 'requested_by' },
      { t: 'Lúc', k: 'occurred_at', type: 'datetime' }, { t: 'Trạng thái', k: 'resolution_status', type: 'badge' },
    ],
    actions: (row) => [
      row.resolution_status === 'Open' && modalButton('Giải quyết', () => formModal({
        title: 'Giải quyết sự cố', submit: 'Xác nhận',
        fields: [{ name: 'resolutionNote', label: 'Ghi chú giải quyết', type: 'textarea' }],
        onSubmit: (p) => api('POST', `/events/${row.event_id}/resolve`, p),
      })),
    ],
    create: {
      title: 'Ghi sự cố',
      fields: [
        { name: 'yardVisitId', label: 'Yard Visit', type: 'select', required: true,
          options: optionsFrom('/yard-visits', 'yard_visit_id', (v) => `${short(v.yard_visit_id)} · ${v.status} · ETA ${fmtDate(v.eta)}`) },
        { name: 'eventType', label: 'Loại sự cố', type: 'select', required: true,
          options: enumOptions(['CustomsHold', 'Customs Hold'], 'Rejected', 'Dispute', ['DamageDuringMovement', 'Damage During Movement'], ['OwnerRequest', 'Owner Request']) },
        { name: 'description', label: 'Mô tả', type: 'textarea' },
        { name: 'requestedBy', label: 'Người yêu cầu' },
      ],
      submit: (p) => api('POST', '/events', p),
    },
  }),

  reports: { title: 'Báo cáo', render: renderReports, noSearch: true },

  users: crud({
    title: 'Người dùng (User)', path: '/users',
    cols: [
      { t: 'Email', k: 'email' }, { t: 'Tên hiển thị', k: 'display_name' },
      { t: 'Role', f: (r) => (r.roles?.length ? h('span', { class: 'tags' }, r.roles.map((x) => badge(x.code))) : '—') },
      { t: 'Trạng thái', f: (r) => badge(r.is_active ? 'Active' : 'Inactive') },
      { t: 'Tạo lúc', k: 'created_at', type: 'datetime' },
    ],
    actions: (row) => [
      modalButton('Sửa', () => formModal({
        title: `Sửa người dùng ${row.email}`,
        initial: { displayName: row.display_name, isActive: row.is_active, roleCodes: (row.roles || []).map((x) => x.code) },
        fields: [
          { name: 'displayName', label: 'Tên hiển thị' },
          { name: 'password', label: 'Mật khẩu mới', type: 'password', hint: 'Bỏ trống nếu không đổi. Tối thiểu 6 ký tự, có chữ hoa và chữ số' },
          { name: 'isActive', label: 'Đang hoạt động', type: 'checkbox' },
          { name: 'roleCodes', label: 'Role', type: 'checks', options: roleCodeOptions },
        ],
        onSubmit: (p) => api('PATCH', `/users/${row.user_id}`, p),
      })),
      row.is_active && action('Vô hiệu hoá', () => api('DELETE', `/users/${row.user_id}`),
        { danger: true, confirm: `Vô hiệu hoá ${row.email}? Người này sẽ không đăng nhập được nữa (không xoá khỏi DB).` }),
    ],
    create: {
      title: 'Thêm người dùng',
      fields: [
        { name: 'email', label: 'Email', type: 'email', required: true },
        { name: 'password', label: 'Mật khẩu', type: 'password', required: true, hint: 'Tối thiểu 6 ký tự, có ít nhất 1 chữ hoa và 1 chữ số' },
        { name: 'displayName', label: 'Tên hiển thị' },
        { name: 'roleCodes', label: 'Role', type: 'checks', options: roleCodeOptions },
      ],
      submit: (p) => api('POST', '/users', p),
    },
  }),

  roles: crud({
    title: 'Vai trò (Role)', path: '/roles',
    cols: [
      { t: 'Code', k: 'code' }, { t: 'Tên', k: 'name' }, { t: 'Mô tả', k: 'description' },
      { t: 'Hệ thống', k: 'is_system', type: 'bool' },
      { t: 'Quyền', f: (r) => ((r.permissions || []).length <= 6 ? (r.permissions || []).map((p) => p.code).join(', ') || '—' : `${r.permissions.length} quyền`) },
    ],
    actions: (row) => [
      modalButton('Sửa', () => formModal({
        title: `Sửa role ${row.code}`,
        initial: { name: row.name, description: row.description, permissionCodes: (row.permissions || []).map((p) => p.code) },
        fields: [
          { name: 'name', label: 'Tên', required: true },
          { name: 'description', label: 'Mô tả' },
          { name: 'permissionCodes', label: 'Quyền (permission)', type: 'checks', options: permissionCodeOptions,
            hint: 'Lưu sẽ thay thế toàn bộ quyền của role bằng các ô đã chọn' },
        ],
        onSubmit: (p) => api('PATCH', `/roles/${row.role_id}`, p),
      })),
      !row.is_system && action('Xoá', () => api('DELETE', `/roles/${row.role_id}`),
        { danger: true, confirm: `Xoá role ${row.code}? (Không xoá được nếu đang gán cho user nào đó)` }),
    ],
    create: {
      title: 'Thêm role',
      fields: [
        { name: 'code', label: 'Code', required: true, hint: 'CHỮ HOA và gạch dưới, VD YARD_MANAGER' },
        { name: 'name', label: 'Tên', required: true },
        { name: 'description', label: 'Mô tả' },
        { name: 'permissionCodes', label: 'Quyền (permission)', type: 'checks', options: permissionCodeOptions },
      ],
      submit: (p) => api('POST', '/roles', p),
    },
  }),

  permissions: crud({
    title: 'Quyền (Permission)', path: '/permissions',
    cols: [
      { t: 'Code', k: 'code' }, { t: 'Tên', k: 'name' }, { t: 'Mô tả', k: 'description' },
      { t: 'Số role đang dùng', k: 'role_count', type: 'num' },
    ],
    actions: (row) => [
      modalButton('Sửa', () => formModal({
        title: `Sửa permission ${row.code}`,
        initial: { name: row.name, description: row.description },
        fields: [{ name: 'name', label: 'Tên', required: true }, { name: 'description', label: 'Mô tả' }],
        onSubmit: (p) => api('PATCH', `/permissions/${row.permission_id}`, p),
      })),
      action('Xoá', () => api('DELETE', `/permissions/${row.permission_id}`),
        { danger: true, confirm: `Xoá permission ${row.code}? (Không xoá được nếu đang gán cho role nào đó)` }),
    ],
    create: {
      title: 'Thêm permission',
      fields: [
        { name: 'code', label: 'Code', required: true, hint: 'Dạng module:action, VD container:create. Không đổi được sau khi tạo' },
        { name: 'name', label: 'Tên', required: true },
        { name: 'description', label: 'Mô tả' },
      ],
      submit: (p) => api('POST', '/permissions', p),
    },
  }),
};

// ---------- báo cáo ----------
const MS_PER_DAY = 24 * 60 * 60 * 1000;

// Nối query from/to (đầu ngày / cuối ngày) và các tham số lọc khác
function reportQuery(from, to, extra = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(extra)) if (value) params.set(key, value);
  if (from) params.set('from', from);
  if (to) params.set('to', `${to}T23:59:59`);
  const text = params.toString();
  return text ? `?${text}` : '';
}

// Vẽ nội dung vào body; lỗi (vd thiếu quyền report:read) chỉ hiện trong phần đó
async function showInto(body, build) {
  body.replaceChildren(h('div', { class: 'empty' }, 'Đang tải…'));
  try { body.replaceChildren(await build()); } catch (err) { body.replaceChildren(h('div', { class: 'empty error' }, err.message)); }
}

async function renderReports() {
  const [warehouses, contracts] = await Promise.all([lookup('/warehouses', 'warehouse_id'), lookup('/contracts', 'contract_id')]);
  const whName = (id) => (id ? warehouses.get(id)?.name ?? short(id) : '—');
  const root = h('div', { class: 'stack' });

  const section = (title, hint, controls) => {
    const body = h('div', { class: 'stack' });
    root.append(h('section', { class: 'stack' }, h('h3', { class: 'section-title' }, title),
      hint ? h('p', { class: 'muted small' }, hint) : null, controls, body));
    return body;
  };
  const dateInput = () => h('input', { type: 'date' });
  const filterBar = (...kids) => h('div', { class: 'filters' }, ...kids);
  const labelled = (text, input) => h('label', null, text, input);
  const stat = (label, value) => h('div', { class: 'card stat' }, h('div', { class: 'label' }, label), h('div', { class: 'value' }, value));

  // 1. Container quá free time
  const overdueBody = section('Container quá free time', 'Lượt đang IN_YARD / STAGING mà số ngày ở bãi vượt free time.');
  const loadOverdue = () => showInto(overdueBody, async () => tableEl([
    { t: 'Yard Visit', k: 'yard_visit_id', type: 'id' },
    { t: 'Kho', f: (r) => whName(r.current_warehouse_id) },
    { t: 'ATA', k: 'ata', type: 'datetime' },
    { t: 'Số ngày ở', f: (r) => Math.floor((Date.now() - new Date(r.ata).getTime()) / MS_PER_DAY), type: 'num' },
    { t: 'Free time', k: 'free_time_days_snapshot', type: 'num' },
    { t: 'Trạng thái', k: 'status', type: 'badge' },
  ], await api('GET', '/reports/overdue-containers')));

  // 2. Lịch Yard Visit
  const schFrom = dateInput();
  const schTo = dateInput();
  const scheduleBody = section('Lịch lượt lưu bãi', 'Sắp xếp theo ETA tăng dần; lọc theo khoảng ngày ETA.',
    filterBar(labelled('Từ ngày', schFrom), labelled('Đến ngày', schTo), h('button', { class: 'btn', onclick: () => loadSchedule() }, 'Xem')));
  const loadSchedule = () => showInto(scheduleBody, async () => tableEl([
    { t: 'Yard Visit', k: 'yard_visit_id', type: 'id' },
    { t: 'Kho hiện tại', f: (r) => whName(r.current_warehouse_id) },
    { t: 'ETA', k: 'eta', type: 'datetime' }, { t: 'ETD', k: 'etd', type: 'datetime' },
    { t: 'ATA', k: 'ata', type: 'datetime' }, { t: 'ATD', k: 'atd', type: 'datetime' },
    { t: 'Trạng thái', k: 'status', type: 'badge' },
  ], await api('GET', '/reports/yard-visit-schedule' + reportQuery(schFrom.value, schTo.value))));

  // 3. Doanh thu
  const revFrom = dateInput();
  const revTo = dateInput();
  const revContract = h('select', null, h('option', { value: '' }, 'Tất cả hợp đồng'),
    ...[...contracts.values()].map((c) => h('option', { value: c.contract_id }, contractLabel(c))));
  const revenueBody = section('Doanh thu', 'Lọc theo ngày lập hoá đơn và/hoặc hợp đồng.',
    filterBar(labelled('Hợp đồng', revContract), labelled('Từ ngày', revFrom), labelled('Đến ngày', revTo),
      h('button', { class: 'btn', onclick: () => loadRevenue() }, 'Xem')));
  const loadRevenue = () => showInto(revenueBody, async () => {
    const rev = await api('GET', '/reports/revenue' + reportQuery(revFrom.value, revTo.value, { contract_id: revContract.value }));
    return h('div', { class: 'stack' },
      h('div', { class: 'grid' },
        stat('Đã lập hoá đơn', fmtMoney(rev.totalInvoiced)), stat('Đã thu', fmtMoney(rev.totalPaid)), stat('Còn phải thu', fmtMoney(rev.totalReceivable))),
      tableEl([
        { t: 'Hợp đồng', f: (r) => (contracts.has(r.contractId) ? contractLabel(contracts.get(r.contractId)) : short(r.contractId)) },
        { t: 'Đã lập', k: 'totalInvoiced', type: 'money' }, { t: 'Đã thu', k: 'totalPaid', type: 'money' },
        { t: 'Còn phải thu', k: 'totalReceivable', type: 'money' },
      ], rev.byContract));
  });

  await Promise.all([loadOverdue(), loadSchedule(), loadRevenue()]);
  return { node: root };
}

// ---------- thao tác theo trạng thái Yard Visit ----------
// PLANNED -> ARRIVED -> IN_YARD -> STAGING -> DEPARTED -> CLOSED
function yardVisitActions(row) {
  const id = row.yard_visit_id;
  const buttons = [];
  const modalAction = (label, open) => action(label, () => new Promise((resolve) => { open(); resolve(); }), { noToast: true, onDone: async () => {} });

  if (row.status === 'PLANNED') {
    buttons.push(action('Gate-in (xe đến)', () => api('POST', `/yard-visits/${id}/gate-in`, {})));
    buttons.push(modalAction('Huỷ', () => formModal({
      title: 'Huỷ lượt lưu bãi', submit: 'Huỷ lượt',
      fields: [{ name: 'reason', label: 'Lý do', type: 'textarea', required: true }],
      onSubmit: (p) => api('POST', `/yard-visits/${id}/cancel`, p),
    })));
  }
  if (row.status === 'ARRIVED') buttons.push(modalAction('Kiểm tra Gate-in', () => inspectionForm(row, 'GateIn')));
  if (row.status === 'IN_YARD') {
    buttons.push(modalAction('Chuyển kho', () => formModal({
      title: 'Chuyển container sang kho khác', submit: 'Chuyển', extra: { yardVisitId: id },
      fields: [
        { name: 'toWarehouseId', label: 'Kho đích', type: 'select', required: true,
          options: optionsFrom('/warehouses', 'warehouse_id', (w) => `${w.name} (sức chứa ${w.capacity})`, (w) => w.warehouse_id !== row.current_warehouse_id) },
        { name: 'reason', label: 'Lý do', required: true },
        { name: 'vehicleId', label: 'Phương tiện', type: 'select', options: vehicleOptions },
      ],
      onSubmit: (p) => api('POST', '/movements/relocate', p),
    })));
    buttons.push(action('Staging', () => api('POST', `/yard-visits/${id}/stage`)));
  }
  if (row.status === 'STAGING') {
    buttons.push(modalAction('Kiểm tra Gate-out', () => inspectionForm(row, 'GateOut')));
    buttons.push(modalAction('Gate-out', () => formModal({
      title: 'Gate-out (xe rời bãi)', submit: 'Gate-out',
      fields: [{ name: 'vehicleId', label: 'Phương tiện', type: 'select', options: vehicleOptions, hint: 'Cần có Inspection Gate-out trước' }],
      onSubmit: (p) => api('POST', `/yard-visits/${id}/gate-out`, p),
    })));
  }
  if (row.status === 'DEPARTED') buttons.push(action('Đóng (Close)', () => api('POST', `/yard-visits/${id}/close`)));

  if (!['CLOSED', 'REJECTED', 'CANCELLED'].includes(row.status)) {
    buttons.push(modalAction('Ghi sự cố', () => formModal({
      title: 'Ghi sự cố (Event)', extra: { yardVisitId: id },
      fields: [
        { name: 'eventType', label: 'Loại sự cố', type: 'select', required: true,
          options: enumOptions(['CustomsHold', 'Customs Hold'], 'Rejected', 'Dispute', ['DamageDuringMovement', 'Damage During Movement'], ['OwnerRequest', 'Owner Request']) },
        { name: 'description', label: 'Mô tả', type: 'textarea' },
        { name: 'requestedBy', label: 'Người yêu cầu' },
      ],
      onSubmit: (p) => api('POST', '/events', p),
    })));
  }
  buttons.push(modalAction('Chi tiết', () => yardVisitDetail(row)));
  return buttons;
}

function inspectionForm(visit, type) {
  const gateIn = type === 'GateIn';
  return formModal({
    title: gateIn ? 'Kiểm tra Gate-in' : 'Kiểm tra Gate-out', extra: { inspectionType: type },
    fields: [
      { name: 'sealCheck', label: 'Seal khớp', type: 'checkbox', value: true },
      { name: 'result', label: 'Kết quả', type: 'select', required: true, options: enumOptions('Pass', 'Fail') },
      { name: 'failReason', label: 'Lý do Fail', type: 'select',
        options: enumOptions('seal_mismatch', ['physical_damage_minor', 'physical_damage_minor → container MAINTENANCE'], ['physical_damage_severe', 'physical_damage_severe → container DAMAGED'], 'other') },
      { name: 'damageNotes', label: 'Ghi chú', type: 'textarea' },
      ...(gateIn ? [{ name: 'warehouseId', label: 'Kho lưu', type: 'select', options: warehouseOptions, hint: 'Bắt buộc khi Pass: kho phải còn chỗ' }] : []),
      { name: 'vehicleId', label: 'Phương tiện', type: 'select', options: vehicleOptions },
    ],
    onSubmit: (p) => api('POST', `/yard-visits/${visit.yard_visit_id}/inspections`, p),
  });
}

async function yardVisitDetail(visit) {
  const id = visit.yard_visit_id;
  const body = h('div', { class: 'stack' });
  openModal(`Yard Visit ${short(id)}`, body, true);
  async function load() {
    const [inspections, movements, events, warehouses] = await Promise.all([
      api('GET', `/yard-visits/${id}/inspections`).catch(() => []),
      api('GET', `/movements?yard_visit_id=${id}`).catch(() => []),
      api('GET', `/events?yard_visit_id=${id}`).catch(() => []),
      lookup('/warehouses', 'warehouse_id'),
    ]);
    const wh = (v) => (v ? warehouses.get(v)?.name ?? short(v) : '—');
    body.replaceChildren(
      h('h3', null, 'Kiểm tra (Inspection)'),
      tableEl([
        { t: 'Loại', k: 'inspection_type' }, { t: 'Seal', k: 'seal_check', type: 'bool' }, { t: 'Kết quả', k: 'result', type: 'badge' },
        { t: 'Lý do', k: 'fail_reason' }, { t: 'Ghi chú', k: 'damage_notes' }, { t: 'Lúc', k: 'inspected_at', type: 'datetime' },
      ], inspections),
      h('h3', null, 'Di chuyển (Movement)'),
      tableEl([
        { t: 'Loại', k: 'movement_type' }, { t: 'Từ kho', f: (r) => wh(r.from_warehouse_id) }, { t: 'Đến kho', f: (r) => wh(r.to_warehouse_id) },
        { t: 'Lý do', k: 'reason' }, { t: 'Lúc', k: 'moved_at', type: 'datetime' },
      ], movements),
      h('h3', null, 'Sự cố (Event)'),
      tableEl([
        { t: 'Loại', k: 'event_type' }, { t: 'Mô tả', k: 'description' }, { t: 'Lúc', k: 'occurred_at', type: 'datetime' },
        { t: 'Trạng thái', k: 'resolution_status', type: 'badge' },
      ], events, {
        actions: (e) => e.resolution_status === 'Open'
          ? [action('Resolve', () => api('POST', `/events/${e.event_id}/resolve`, {}), { onDone: load })]
          : [],
      }),
    );
  }
  await load();
}

async function shipmentContainersModal(shipment) {
  const id = shipment.shipment_id;
  const body = h('div', { class: 'stack' });
  openModal(`Container trong shipment ${short(id)}`, body, true);

  async function load() {
    const [items, containers] = await Promise.all([api('GET', `/shipments/${id}/containers`), lookup('/containers', 'container_id')]);
    body.replaceChildren(
      tableEl([
        { t: 'Container', f: (r) => containers.get(r.container_id)?.container_code ?? short(r.container_id) },
        { t: 'Seal', k: 'seal_number' }, { t: 'Loại seal', k: 'seal_type' }, { t: 'Gross weight', k: 'gross_weight_actual', type: 'num' },
      ], items, { actions: (r) => [action('Hàng hoá', () => cargoModal(r), { noToast: true, onDone: async () => {} })] }),
      h('div', null, h('button', { class: 'btn primary', onclick: () => formModal({
        title: 'Thêm container vào shipment', onDone: load,
        fields: [
          { name: 'containerId', label: 'Container (AVAILABLE)', type: 'select', required: true,
            options: optionsFrom('/containers', 'container_id', (c) => `${c.container_code} · ${c.size_type_code}`, (c) => c.status === 'AVAILABLE') },
          { name: 'sealNumber', label: 'Số seal', required: true },
          { name: 'sealType', label: 'Loại seal', required: true, value: 'Bolt' },
          { name: 'grossWeightActual', label: 'Gross weight thực tế', type: 'number', min: 0 },
        ],
        onSubmit: (p) => api('POST', `/shipments/${id}/containers`, p),
      }) }, '+ Thêm container')),
    );
  }
  await load();
}

async function cargoModal(shipmentContainer) {
  const id = shipmentContainer.shipment_container_id;
  const body = h('div', { class: 'stack' });
  openModal('Hàng hoá trong container', body, true);
  async function load() {
    const cargo = await api('GET', `/shipment-containers/${id}/cargo`);
    body.replaceChildren(
      tableEl([
        { t: 'Loại hàng', k: 'cargo_type' }, { t: 'Khối lượng', k: 'weight', type: 'num' }, { t: 'Thể tích', k: 'volume', type: 'num' },
        { t: 'Nguy hiểm', k: 'is_hazardous', type: 'bool' }, { t: 'Nhiệt độ', f: (r) => (r.temperature_min != null || r.temperature_max != null ? `${r.temperature_min ?? '…'} ~ ${r.temperature_max ?? '…'} °C` : '—') },
        { t: 'Xử lý đặc biệt', k: 'special_handling' },
      ], cargo),
      h('div', null, h('button', { class: 'btn primary', onclick: () => formModal({
        title: 'Thêm hàng hoá', onDone: load,
        fields: [
          { name: 'cargoType', label: 'Loại hàng', required: true },
          { name: 'weight', label: 'Khối lượng', type: 'number', required: true, min: 0 },
          { name: 'volume', label: 'Thể tích', type: 'number', min: 0 },
          { name: 'isHazardous', label: 'Hàng nguy hiểm', type: 'checkbox' },
          { name: 'temperatureMin', label: 'Nhiệt độ min (°C)', type: 'number' },
          { name: 'temperatureMax', label: 'Nhiệt độ max (°C)', type: 'number' },
          { name: 'specialHandling', label: 'Xử lý đặc biệt' },
        ],
        onSubmit: (p) => api('POST', `/shipment-containers/${id}/cargo`, p),
      }) }, '+ Thêm hàng hoá')),
    );
  }
  await load();
}

async function paymentsModal(invoice) {
  const id = invoice.invoice_id;
  const body = h('div', { class: 'stack' });
  openModal(`Thanh toán hoá đơn ${short(id)}`, body, true);
  async function load() {
    const [current, payments] = await Promise.all([api('GET', `/invoices/${id}`), api('GET', `/invoices/${id}/payments`)]);
    const paid = payments.reduce((sum, p) => sum + Number(p.amount_paid), 0);
    body.replaceChildren(
      h('p', null, `Tổng: ${fmtMoney(current.total_amount)} · Đã trả: ${fmtMoney(paid)} · Còn lại: ${fmtMoney(Number(current.total_amount) - paid)} · `, badge(current.payment_status)),
      tableEl([
        { t: 'Số tiền', k: 'amount_paid', type: 'money' }, { t: 'Phương thức', k: 'payment_method' },
        { t: 'Ngày trả', k: 'payment_date', type: 'datetime' }, { t: 'Ghi chú', k: 'note' },
      ], payments),
      // replaceChildren biến null thành chuỗi "null", nên dùng spread thay vì ? null
      ...(current.payment_status === 'Paid' ? [] : [h('div', null, h('button', { class: 'btn primary', onclick: () => formModal({
        title: 'Ghi nhận thanh toán', onDone: load,
        fields: [
          { name: 'amountPaid', label: 'Số tiền', type: 'number', required: true, min: 0.01, value: Number(current.total_amount) - paid },
          { name: 'paymentMethod', label: 'Phương thức', type: 'select', required: true, options: enumOptions(['BankTransfer', 'Bank Transfer'], 'Cash', 'Card') },
          { name: 'paymentDate', label: 'Ngày trả', type: 'datetime-local', required: true, value: toLocalInput(new Date()) },
          { name: 'note', label: 'Ghi chú' },
        ],
        onSubmit: (p) => api('POST', `/invoices/${id}/payments`, p),
      }) }, '+ Ghi nhận thanh toán'))]),
    );
  }
  await load();
}

// ---------- dashboard ----------
async function renderDashboard() {
  const settle = (promise) => promise.then((value) => ({ ok: true, value }), (error) => ({ ok: false, error }));
  const [warehouses, containers, vehicles, visits, revenue, overdue] = await Promise.all([
    settle(list('/warehouses')), settle(list('/containers')), settle(list('/vehicles')), settle(list('/yard-visits')),
    settle(api('GET', '/reports/revenue')), settle(api('GET', '/reports/overdue-containers')),
  ]);

  const stat = (label, result, value, sub) =>
    h('div', { class: 'card stat' },
      h('div', { class: 'label' }, label),
      h('div', { class: 'value' }, result.ok ? value(result.value) : '—'),
      h('div', { class: 'sub' }, result.ok ? sub?.(result.value) ?? '' : result.error.message));

  const countBy = (rows, key) => rows.reduce((acc, r) => ({ ...acc, [r[key]]: (acc[r[key]] ?? 0) + 1 }), {});
  const summary = (rows, key) => Object.entries(countBy(rows, key)).map(([k, n]) => `${k}: ${n}`).join(' · ');

  const root = h('div', null,
    h('div', { class: 'grid' },
      stat('Kho', warehouses, (v) => v.length, (v) => `Tổng sức chứa ${v.reduce((s, w) => s + w.capacity, 0)}`),
      stat('Container', containers, (v) => v.length, (v) => summary(v, 'status')),
      stat('Phương tiện', vehicles, (v) => v.length, (v) => summary(v, 'status')),
      stat('Lượt lưu bãi', visits, (v) => v.length, (v) => summary(v, 'status')),
      stat('Quá free time', overdue, (v) => v.length, () => 'Container đang IN_YARD/STAGING quá hạn'),
      stat('Doanh thu đã lập', revenue, (v) => fmtMoney(v.totalInvoiced), (v) => `Đã thu ${fmtMoney(v.totalPaid)} · Còn phải thu ${fmtMoney(v.totalReceivable)}`)));

  if (warehouses.ok && warehouses.value.length > 0) {
    const shown = warehouses.value.slice(0, 12);
    root.append(h('h3', { class: 'section-title' }, 'Mức lấp đầy kho' + (warehouses.value.length > shown.length ? ` (${shown.length}/${warehouses.value.length} kho đầu)` : '')));
    const occupancy = await Promise.all(shown.map((w) => settle(api('GET', `/warehouses/${w.warehouse_id}/occupancy`))));
    root.append(h('div', { class: 'grid' }, shown.map((w, i) => {
      const o = occupancy[i];
      const rate = o.ok ? o.value.occupancy_rate : 0;
      return h('div', { class: 'card' },
        h('div', { class: 'occ' }, h('strong', null, w.name), h('span', null, o.ok ? `${o.value.occupied}/${o.value.capacity}` : '—')),
        h('div', { class: 'bar' }, h('span', { class: rate >= 1 ? 'full' : null, style: `width:${Math.min(100, rate * 100)}%` })));
    })));
  }
  return { node: root };
}

// ---------- điều hướng & vẽ view ----------
let currentKey = 'dashboard';
let currentData = null; // { rows, cols, ctx, actions } của view đang mở

function renderNav() {
  $('#nav').replaceChildren(...Object.entries(VIEWS).map(([key, view]) =>
    h('button', { class: key === currentKey ? 'active' : null, onclick: () => { location.hash = key; } }, view.title)));
}

function paint() {
  const view = $('#view');
  if (!currentData) return;
  if (currentData.node) { view.replaceChildren(currentData.node); return; }
  const q = $('#search').value.trim().toLowerCase();
  const rows = q ? currentData.rows.filter((r) => JSON.stringify(r).toLowerCase().includes(q)) : currentData.rows;
  view.replaceChildren(
    tableEl(currentData.cols, rows, { ctx: currentData.ctx, actions: currentData.actions }),
    ...(currentData.notice ? [h('div', { class: 'notice' }, currentData.notice)] : []));
}

let renderSeq = 0; // chống kết quả đến muộn: view chuyển đi rồi mà request cũ trả về sau không được ghi đè

async function refreshView() {
  const seq = ++renderSeq;
  const view = VIEWS[currentKey];
  $('#view-title').textContent = view.title;
  $('#create').hidden = !view.canCreate;
  $('#search').hidden = !!view.noSearch;
  $('#view').replaceChildren(h('div', { class: 'empty' }, 'Đang tải…'));
  try {
    const data = await view.render();
    if (seq !== renderSeq) return;
    currentData = data;
    paint();
  } catch (err) {
    if (seq !== renderSeq) return;
    currentData = null;
    $('#view').replaceChildren(h('div', { class: 'empty error' }, err.message));
  }
}

function route() {
  const key = location.hash.slice(1);
  currentKey = VIEWS[key] ? key : 'dashboard';
  $('#search').value = '';
  renderNav();
  refreshView();
}

// ---------- đăng nhập / đăng xuất ----------
function showApp(loggedIn) {
  $('#login-view').hidden = loggedIn;
  $('#app-view').hidden = !loggedIn;
  if (loggedIn) {
    $('#who').textContent = `${session.email ?? ''}${session.roles?.length ? ' · ' + session.roles.join(', ') : ''}`;
    route();
  }
}

async function logout() {
  const refreshToken = session?.refreshToken;
  if (refreshToken) { try { await api('POST', '/auth/logout', { refreshToken }, false); } catch { /* token có thể đã hết hạn */ } }
  clearSession();
  cache.clear();
  showApp(false);
}

$('#api-base').value = apiBase;
$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const error = $('#login-error');
  error.hidden = true;
  apiBase = $('#api-base').value.trim().replace(/\/+$/, '');
  try { local?.setItem('cyms_api', apiBase); } catch { /* ignore */ }
  const email = $('#email').value.trim();
  try {
    saveSession(await api('POST', '/auth/login', { email, password: $('#password').value }, false), email);
    $('#password').value = '';
    showApp(true);
  } catch (err) {
    error.textContent = err.message;
    error.hidden = false;
  }
});

$('#logout').addEventListener('click', logout);
$('#refresh').addEventListener('click', () => { cache.clear(); refreshView(); });
$('#search').addEventListener('input', paint);
$('#create').addEventListener('click', () => {
  const { create } = VIEWS[currentKey];
  formModal({ title: create.title, fields: create.fields, submit: 'Tạo', onSubmit: create.submit });
});
window.addEventListener('hashchange', () => { if (session) route(); });

showApp(!!session);
