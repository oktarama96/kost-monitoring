import { NextRequest, NextResponse } from "next/server";
import { getOwnerBills, getOwnerBillListData, getOwnerMeterRows, upsertBills, payBills, getKostByUserId } from "@/lib/db";
import { Bill } from "@/lib/types";
import { calculateBillAmount, generateBillId } from "@/lib/helpers";
import { auth } from "@/auth";

// GET /api/bills?month=2&year=2026
export async function GET(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const userId = session.user.id;
    const { searchParams } = new URL(req.url);
    const month = searchParams.get("month");
    const year = searchParams.get("year");

    if (searchParams.get("view") === "meter") {
      if (!validPeriod(Number(month), Number(year))) {
        return NextResponse.json({ error: "Periode tidak valid" }, { status: 400 });
      }
      const rows = await getOwnerMeterRows(userId, { month: Number(month), year: Number(year) });
      if (!rows) return NextResponse.json({ error: "Kost tidak ditemukan" }, { status: 404 });
      return NextResponse.json(rows);
    }

    const filters = {
      ...(month && { month: Number(month) }),
      ...(year && { year: Number(year) }),
    };
    const list = searchParams.get("view") === "list";
    const [kost, data] = await Promise.all([
      getKostByUserId(userId),
      list ? getOwnerBillListData(userId, filters) : getOwnerBills(userId, filters),
    ]);
    if (!kost) return NextResponse.json({ error: "Kost tidak ditemukan" }, { status: 404 });
    return NextResponse.json(list ? { ...data, kost } : data);
  } catch (err) {
    console.error("GET /api/bills error:", err);
    return NextResponse.json({ error: "Gagal membaca data tagihan" }, { status: 500 });
  }
}

// POST /api/bills
// Body: { month, year, entries: [{ room_id, meter_end, meter_start_override? }] }
export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const kost = await getKostByUserId(session.user.id);
    if (!kost) {
      return NextResponse.json({ error: "Kost tidak ditemukan" }, { status: 404 });
    }

    const body = await req.json();
    const month = Number(body.month);
    const year = Number(body.year);
    const entries = body.entries;
    if (!validPeriod(month, year) || !Array.isArray(entries) || !entries.length) {
      return NextResponse.json({ error: "Periode atau data tidak valid" }, { status: 400 });
    }

    const ids = entries.map(entry => entry?.room_id);
    if (ids.some(id => typeof id !== "string" || !id) || new Set(ids).size !== ids.length) {
      return NextResponse.json({ error: "Kamar tidak valid atau duplikat" }, { status: 400 });
    }

    const rows = await getOwnerMeterRows(session.user.id, { month, year }, ids);
    if (!rows) return NextResponse.json({ error: "Kost tidak ditemukan" }, { status: 404 });
    const byRoom = new Map(rows.map(row => [row.room.id, row]));
    const pending: Bill[] = [];
    for (const entry of entries) {
      const row = byRoom.get(entry.room_id);
      if (!row || (row.bill && row.bill.status !== "unpaid")) {
        return NextResponse.json({ error: "Kamar tidak tersedia atau tagihan terkunci" }, { status: 409 });
      }
      const { room, previous } = row;
      const start = previous ?? Number(entry.meter_start_override ?? 0);
      const end = Number(entry.meter_end);
      if (entry.meter_end == null || !Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end < start) {
        return NextResponse.json({ error: "Meter tidak valid untuk " + room.room_name }, { status: 400 });
      }
      pending.push({
        id: generateBillId(month, year, room.id), room_id: room.id, month, year,
        meter_start: start, meter_end: end, kwh_used: end - start,
        total_amount: calculateBillAmount(end - start, room),
        status: "unpaid", tenant_snapshot_name: room.active_tenant?.name ?? null,
      });
    }

    const saved = await upsertBills(kost.id, pending);
    const createdBills = saved.filter(bill => !byRoom.get(bill.room_id)?.bill);
    const updatedBills = saved.filter(bill => byRoom.get(bill.room_id)?.bill);

    return NextResponse.json(
      { message: "Tagihan berhasil disimpan", created: createdBills, updated: updatedBills },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/bills error:", err);
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: `Gagal menyimpan tagihan: ${message}` }, { status: 500 });
  }
}

function validPeriod(month: number, year: number) {
  return Number.isInteger(month) && month >= 1 && month <= 12 &&
    Number.isInteger(year) && year >= 1 && year <= 9999;
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const kost = await getKostByUserId(session.user.id);
    if (!kost) return NextResponse.json({ error: "Kost tidak ditemukan" }, { status: 404 });

    const { ids } = await req.json();
    if (!Array.isArray(ids) || !ids.length || ids.some(id => typeof id !== "string")) {
      return NextResponse.json({ error: "Pilih tagihan" }, { status: 400 });
    }
    return NextResponse.json({ paid: await payBills(kost.id, ids) });
  } catch (err) {
    console.error("PATCH /api/bills error:", err);
    return NextResponse.json({ error: "Gagal melunasi tagihan" }, { status: 500 });
  }
}
