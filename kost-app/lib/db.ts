import { sql } from "@vercel/postgres";
import { Room, Bill, Tenant, Kost, User, MeterRow, RoomWithActiveTenant } from "./types";

// ─── Users ───────────────────────────────────────────────────────────────────

export async function getUserByEmail(email: string): Promise<User | null> {
  const { rows } = await sql<User>`
    SELECT id, name, email, password_hash, role FROM users WHERE email = ${email}
  `;
  return rows[0] ?? null;
}

export async function createUser(user: Omit<User, "created_at">): Promise<User> {
  const { rows } = await sql<User>`
    INSERT INTO users (id, name, email, password_hash, role)
    VALUES (${user.id}, ${user.name}, ${user.email}, ${user.password_hash}, ${user.role ?? 'owner'})
    RETURNING id, name, email, password_hash, role
  `;
  return rows[0];
}

// ─── Kosts ───────────────────────────────────────────────────────────────────

export async function getKostByUserId(userId: string): Promise<Kost | null> {
  const { rows } = await sql<Kost>`
    SELECT id, user_id, name, address, bank_account_holder, bank_name, bank_account_number
    FROM kosts WHERE user_id = ${userId} ORDER BY id LIMIT 1
  `;
  return rows[0] ?? null;
}

export async function createKost(kost: Omit<Kost, "created_at">): Promise<Kost> {
  const { rows } = await sql<Kost>`
    INSERT INTO kosts (id, user_id, name, address)
    VALUES (${kost.id}, ${kost.user_id}, ${kost.name}, ${kost.address ?? null})
    RETURNING id, user_id, name, address, bank_account_holder, bank_name, bank_account_number
  `;
  return rows[0];
}

export async function updateKost(
  kostId: string,
  data: {
    name: string;
    address: string | null;
    bank_account_holder: string | null;
    bank_name: string | null;
    bank_account_number: string | null;
  }
): Promise<Kost | null> {
  const { rows } = await sql<Kost>`
    UPDATE kosts SET
      name                 = ${data.name},
      address              = ${data.address},
      bank_account_holder  = ${data.bank_account_holder},
      bank_name            = ${data.bank_name},
      bank_account_number  = ${data.bank_account_number}
    WHERE id = ${kostId}
    RETURNING id, user_id, name, address, bank_account_holder, bank_name, bank_account_number
  `;
  return rows[0] ?? null;
}

// ─── Rooms ───────────────────────────────────────────────────────────────────

// Resolve the authenticated owner's property in the same statement as the data.
export async function getDirectory(userId: string) {
  const { rows } = await sql<{ room: Room | null; tenant: Tenant | null }>`
    SELECT CASE WHEN r.id IS NOT NULL THEN to_jsonb(r) - 'created_at' END AS room,
           CASE WHEN t.id IS NOT NULL THEN to_jsonb(t) - 'created_at' END AS tenant
    FROM (SELECT id FROM kosts WHERE user_id = ${userId} ORDER BY id LIMIT 1) k
    LEFT JOIN rooms r ON r.kost_id = k.id
    LEFT JOIN tenants t ON t.room_id = r.id
    ORDER BY r.room_name, r.id, t.check_out_date IS NULL DESC, t.check_in_date DESC, t.id DESC
  `;
  if (!rows.length) return null;
  const rooms = new Map<string, RoomWithActiveTenant>();
  const tenants: (Tenant & { room_name: string })[] = [];
  for (const { room, tenant } of rows) {
    if (!room) continue;
    if (!rooms.has(room.id)) {
      rooms.set(room.id, { ...room, active_tenant: tenant?.check_out_date ? null : tenant });
    }
    if (tenant) tenants.push({ ...tenant, room_name: room.room_name });
  }
  tenants.sort((a, b) => Number(!!a.check_out_date) - Number(!!b.check_out_date)
    || b.check_in_date.localeCompare(a.check_in_date));
  return { rooms: [...rooms.values()], tenants };
}

export async function getOwnerRooms(userId: string): Promise<RoomWithActiveTenant[]> {
  const { rows } = await sql<RoomWithActiveTenant>`
    SELECT DISTINCT ON (r.room_name, r.id)
      r.id, r.room_name, r.kost_id, r.base_price, r.monthly_fee, r.price_per_kwh,
      CASE WHEN t.id IS NOT NULL THEN json_build_object(
        'id', t.id, 'room_id', t.room_id, 'name', t.name, 'phone', t.phone,
        'check_in_date', t.check_in_date, 'check_out_date', t.check_out_date, 'notes', t.notes
      ) END AS active_tenant
    FROM rooms r
    LEFT JOIN tenants t ON t.room_id = r.id AND t.check_out_date IS NULL
    WHERE r.kost_id = (SELECT id FROM kosts WHERE user_id = ${userId} ORDER BY id LIMIT 1)
    ORDER BY r.room_name, r.id, t.check_in_date DESC, t.id DESC
  `;
  return rows;
}

export async function getRoomById(id: string): Promise<Room | null> {
  const { rows } = await sql<Room>`
    SELECT id, room_name, kost_id, base_price, monthly_fee, price_per_kwh
    FROM rooms WHERE id = ${id}
  `;
  return rows[0] ?? null;
}

export async function createRoom(
  room: Omit<Room, "id"> & { id: string }
): Promise<Room> {
  const { rows } = await sql<Room>`
    INSERT INTO rooms (id, room_name, kost_id, base_price, monthly_fee, price_per_kwh)
    VALUES (${room.id}, ${room.room_name}, ${room.kost_id}, ${room.base_price}, ${room.monthly_fee}, ${room.price_per_kwh})
    RETURNING id, room_name, kost_id, base_price, monthly_fee, price_per_kwh
  `;
  return rows[0];
}

export async function updateRoom(
  id: string,
  data: Partial<Omit<Room, "id">>
): Promise<Room | null> {
  const { rows } = await sql<Room>`
    UPDATE rooms SET
      room_name     = COALESCE(${data.room_name ?? null}, room_name),
      base_price    = COALESCE(${data.base_price ?? null}, base_price),
      monthly_fee   = COALESCE(${data.monthly_fee ?? null}, monthly_fee),
      price_per_kwh = COALESCE(${data.price_per_kwh ?? null}, price_per_kwh)
    WHERE id = ${id}
    RETURNING id, room_name, kost_id, base_price, monthly_fee, price_per_kwh
  `;
  return rows[0] ?? null;
}

export async function deleteRoom(id: string): Promise<boolean> {
  const { rowCount } = await sql`DELETE FROM rooms WHERE id = ${id}`;
  return (rowCount ?? 0) > 0;
}

// ─── Tenants ─────────────────────────────────────────────────────────────────

export async function getActiveTenant(roomId: string): Promise<Tenant | null> {
  const { rows } = await sql<Tenant>`
    SELECT id, room_id, name, phone, check_in_date, check_out_date, notes
    FROM tenants
    WHERE room_id = ${roomId} AND check_out_date IS NULL
    ORDER BY check_in_date DESC
    LIMIT 1
  `;
  return rows[0] ?? null;
}

export async function getTenantHistory(roomId: string): Promise<Tenant[]> {
  const { rows } = await sql<Tenant>`
    SELECT id, room_id, name, phone, check_in_date, check_out_date, notes
    FROM tenants
    WHERE room_id = ${roomId}
    ORDER BY check_in_date DESC
  `;
  return rows;
}

export async function checkinTenant(
  roomId: string,
  name: string,
  phone: string | null,
  checkInDate: string
): Promise<Tenant> {
  const id = `tenant-${Date.now()}`;
  const { rows } = await sql<Tenant>`
    INSERT INTO tenants (id, room_id, name, phone, check_in_date)
    VALUES (${id}, ${roomId}, ${name}, ${phone ?? null}, ${checkInDate})
    RETURNING id, room_id, name, phone, check_in_date, check_out_date, notes
  `;
  return rows[0];
}

export async function checkoutTenant(
  tenantId: string,
  roomId: string,
  notes: string | null,
  checkOutDate?: string | null
): Promise<Tenant | null> {
  const dateValue = checkOutDate ?? new Date().toISOString().split("T")[0];
  // 1. Set check_out_date
  const { rows } = await sql<Tenant>`
    UPDATE tenants
    SET check_out_date = ${dateValue},
        notes = COALESCE(${notes ?? null}, notes)
    WHERE id = ${tenantId} AND check_out_date IS NULL
    RETURNING id, room_id, name, phone, check_in_date, check_out_date, notes
  `;
  if (!rows[0]) return null;

  // 2. Expire semua tagihan unpaid milik kamar ini
  await sql`
    UPDATE bills SET status = 'expired'
    WHERE room_id = ${roomId} AND status = 'unpaid'
  `;

  return rows[0];
}

export async function getAllTenants(
  kostId: string
): Promise<(Tenant & { room_name: string })[]> {
  const { rows } = await sql<Tenant & { room_name: string }>`
    SELECT t.id, t.room_id, t.name, t.phone, t.check_in_date, t.check_out_date, t.notes, r.room_name
    FROM tenants t
    JOIN rooms r ON r.id = t.room_id
    WHERE r.kost_id = ${kostId}
    ORDER BY t.check_out_date IS NULL DESC, t.check_in_date DESC
  `;
  return rows;
}

export async function updateTenant(
  tenantId: string,
  kostId: string,
  data: {
    name: string;
    phone: string | null;
    check_in_date: string;
    check_out_date: string | null;
    notes: string | null;
    room_id?: string;
  }
): Promise<Tenant | null> {
  // Verify ownership
  const { rows: check } = await sql`
    SELECT t.id FROM tenants t
    JOIN rooms r ON r.id = t.room_id
    WHERE t.id = ${tenantId} AND r.kost_id = ${kostId}
  `;
  if (check.length === 0) return null;

  const { rows } = await sql<Tenant>`
    UPDATE tenants SET
      name = ${data.name},
      phone = ${data.phone},
      check_in_date = ${data.check_in_date},
      check_out_date = ${data.check_out_date},
      notes = ${data.notes},
      room_id = COALESCE(${data.room_id ?? null}, room_id)
    WHERE id = ${tenantId}
    RETURNING id, room_id, name, phone, check_in_date, check_out_date, notes
  `;
  return rows[0] ?? null;
}

export async function deleteTenant(tenantId: string, kostId: string): Promise<boolean> {
  // Verify ownership
  const { rows: check } = await sql`
    SELECT t.id FROM tenants t
    JOIN rooms r ON r.id = t.room_id
    WHERE t.id = ${tenantId} AND r.kost_id = ${kostId}
  `;
  if (check.length === 0) return false;

  const { rowCount } = await sql`DELETE FROM tenants WHERE id = ${tenantId}`;
  return (rowCount ?? 0) > 0;
}


// ─── Bills ───────────────────────────────────────────────────────────────────

type Period = { month: number; year: number };

async function getBillRows(userId: string, filters: Partial<Period> = {}) {
  const { rows } = await sql<Bill>`
    SELECT b.id, b.room_id, b.month, b.year, b.meter_start::float8, b.meter_end::float8,
           b.kwh_used::float8, b.total_amount::float8, b.status, b.tenant_snapshot_name
    FROM bills b JOIN rooms r ON r.id = b.room_id
    WHERE r.kost_id = (SELECT id FROM kosts WHERE user_id = ${userId} ORDER BY id LIMIT 1)
      AND b.year = COALESCE(${filters.year ?? null}::int, b.year)
      AND b.month = COALESCE(${filters.month ?? null}::int, b.month)
    ORDER BY b.year DESC, b.month DESC, r.room_name, r.id
  `;
  return rows;
}

export async function getOwnerBillListData(userId: string, filters?: Partial<Period>) {
  const [rooms, bills] = await Promise.all([getOwnerRooms(userId), getBillRows(userId, filters)]);
  return { rooms, bills };
}

export async function getOwnerBills(userId: string, filters?: Partial<Period>) {
  const { rooms, bills } = await getOwnerBillListData(userId, filters);
  const byId = new Map(rooms.map(room => [room.id, room]));
  return bills.map(bill => ({ ...bill, room: byId.get(bill.room_id) }));
}

export async function getOwnerMeterRows(userId: string, { month, year }: Period, roomIds?: string[]) {
  const { rows } = await sql<MeterRow | { room: null }>`
    SELECT DISTINCT ON (r.room_name, r.id)
      CASE WHEN r.id IS NOT NULL THEN json_build_object('id', r.id, 'room_name', r.room_name, 'kost_id', r.kost_id,
        'base_price', r.base_price, 'monthly_fee', r.monthly_fee, 'price_per_kwh', r.price_per_kwh,
        'active_tenant', CASE WHEN t.id IS NOT NULL THEN json_build_object('name', t.name) END
      ) END AS room,
      p.meter_end AS previous,
      CASE WHEN b.id IS NOT NULL THEN to_jsonb(b) - 'created_at' END AS bill
    FROM (SELECT id FROM kosts WHERE user_id = ${userId} ORDER BY id LIMIT 1) k
    LEFT JOIN rooms r ON r.kost_id = k.id
      AND (${!roomIds}::boolean OR r.id IN (SELECT jsonb_array_elements_text(${JSON.stringify(roomIds ?? [])}::jsonb)))
    LEFT JOIN tenants t ON t.room_id = r.id AND t.check_out_date IS NULL
    LEFT JOIN bills b ON b.room_id = r.id AND b.month = ${month} AND b.year = ${year}
    LEFT JOIN bills p ON p.room_id = r.id AND p.month = ${month === 1 ? 12 : month - 1}
      AND p.year = ${month === 1 ? year - 1 : year}
    ORDER BY r.room_name, r.id, t.check_in_date DESC, t.id DESC
  `;
  // No owner yields zero rows. An empty property yields a single null room.
  return rows.length ? rows.filter((row): row is MeterRow => row.room !== null) : null;
}

export async function getPrevMonthMeterEnd(
  roomId: string,
  month: number,
  year: number
): Promise<number | null> {
  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;

  const { rows } = await sql<{ meter_end: number }>`
    SELECT meter_end FROM bills
    WHERE room_id = ${roomId} AND month = ${prevMonth} AND year = ${prevYear}
  `;
  return rows[0]?.meter_end ?? null;
}

export async function upsertBills(kostId: string, bills: Bill[]) {
  const { rows } = await sql<Bill>`
    INSERT INTO bills (id, room_id, month, year, meter_start, meter_end, kwh_used, total_amount, status, tenant_snapshot_name)
    SELECT x.id, x.room_id, x.month, x.year, x.meter_start, x.meter_end,
           x.kwh_used, x.total_amount, 'unpaid', x.tenant_snapshot_name
    FROM jsonb_populate_recordset(NULL::bills, ${JSON.stringify(bills)}::jsonb) x
    JOIN rooms r ON r.id = x.room_id AND r.kost_id = ${kostId}
    ORDER BY x.room_id
    ON CONFLICT (room_id, month, year) DO UPDATE SET
      meter_start = EXCLUDED.meter_start, meter_end = EXCLUDED.meter_end,
      kwh_used = EXCLUDED.kwh_used, total_amount = EXCLUDED.total_amount,
      tenant_snapshot_name = EXCLUDED.tenant_snapshot_name
    WHERE bills.status = 'unpaid'
    RETURNING id, room_id, month, year, meter_start, meter_end, kwh_used, total_amount, status, tenant_snapshot_name
  `;
  return rows;
}

export async function payBills(kostId: string, ids: string[]) {
  const { rows } = await sql<{ id: string }>`
    UPDATE bills b SET status = 'paid' FROM rooms r
    WHERE b.room_id = r.id AND r.kost_id = ${kostId} AND b.status = 'unpaid'
      AND b.id IN (SELECT jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb))
    RETURNING b.id
  `;
  return rows.map(row => row.id);
}

export async function updateBillStatus(
  id: string,
  status: "paid" | "unpaid"
): Promise<Bill | null> {
  const { rows } = await sql<Bill>`
    UPDATE bills SET status = ${status}
    WHERE id = ${id} AND status != 'expired'
    RETURNING id, room_id, month, year, meter_start, meter_end, kwh_used, total_amount, status, tenant_snapshot_name
  `;
  return rows[0] ?? null;
}

export async function deleteBill(id: string): Promise<boolean> {
  const { rowCount } = await sql`DELETE FROM bills WHERE id = ${id}`;
  return (rowCount ?? 0) > 0;
}

// Keep individual bills only for the editable month.
export async function getOwnerDashboard(userId: string, period: Period) {
  const { month, year } = period;
  const first = new Date(year, month - 6, 1);
  const [rooms, bills, history] = await Promise.all([
    getOwnerRooms(userId),
    getBillRows(userId, period),
    sql<{ month: number; year: number; paid: number; unpaid: number }>`
      SELECT b.month, b.year,
        COALESCE(SUM(b.total_amount) FILTER (WHERE b.status = 'paid'), 0)::float8 AS paid,
        COALESCE(SUM(b.total_amount) FILTER (WHERE b.status = 'unpaid'), 0)::float8 AS unpaid
      FROM bills b JOIN rooms r ON r.id = b.room_id
      WHERE r.kost_id = (SELECT id FROM kosts WHERE user_id = ${userId} ORDER BY id LIMIT 1)
        AND (b.year, b.month) >= (${first.getFullYear()}::int, ${first.getMonth() + 1}::int)
        AND (b.year, b.month) < (${year}::int, ${month}::int)
      GROUP BY b.year, b.month
    `,
  ]);
  return { rooms, bills, history: history.rows };
}

export interface OwnerWithKost extends Omit<User, "password_hash"> {
  kost_id: string | null;
  kost_name: string | null;
  kost_address: string | null;
  room_count: number;
}

export async function getAllOwners(): Promise<OwnerWithKost[]> {
  const { rows } = await sql<OwnerWithKost>`
    SELECT
      u.id, u.name, u.email, u.role, u.created_at,
      k.id        AS kost_id,
      k.name      AS kost_name,
      k.address   AS kost_address,
      COALESCE((SELECT COUNT(*) FROM rooms r WHERE r.kost_id = k.id), 0)::int AS room_count
    FROM users u
    LEFT JOIN kosts k ON k.user_id = u.id
    WHERE u.role = 'owner'
    ORDER BY u.created_at DESC
  `;
  return rows;
}

export async function hasSuperAdmin(): Promise<boolean> {
  const { rows } = await sql<{ count: string }>`
    SELECT COUNT(*)::text AS count FROM users WHERE role = 'superadmin'
  `;
  return parseInt(rows[0]?.count ?? "0") > 0;
}

export async function createOwnerUser(
  userId: string,
  name: string,
  email: string,
  passwordHash: string,
  kostName: string,
  kostAddress?: string | null
): Promise<{ user: User; kost: Kost }> {
  const user = await createUser({ id: userId, name, email, password_hash: passwordHash, role: "owner" });
  const kostId = `kost-${Date.now()}`;
  const kost = await createKost({ id: kostId, user_id: userId, name: kostName, address: kostAddress ?? undefined });
  return { user, kost };
}

export async function updateOwnerUser(
  userId: string,
  data: { name?: string; email?: string; passwordHash?: string; kostName?: string; kostAddress?: string | null }
): Promise<void> {
  if (data.name || data.email || data.passwordHash) {
    await sql`
      UPDATE users SET
        name          = COALESCE(${data.name ?? null}, name),
        email         = COALESCE(${data.email ?? null}, email),
        password_hash = COALESCE(${data.passwordHash ?? null}, password_hash)
      WHERE id = ${userId} AND role = 'owner'
    `;
  }
  if (data.kostName !== undefined || data.kostAddress !== undefined) {
    await sql`
      UPDATE kosts SET
        name    = COALESCE(${data.kostName ?? null}, name),
        address = COALESCE(${data.kostAddress ?? null}, address)
      WHERE user_id = ${userId}
    `;
  }
}

export async function deleteOwnerUser(userId: string): Promise<boolean> {
  // Cascade: kosts → rooms → tenants/bills (FK ON DELETE CASCADE)
  const { rowCount } = await sql`
    DELETE FROM users WHERE id = ${userId} AND role = 'owner'
  `;
  return (rowCount ?? 0) > 0;
}



