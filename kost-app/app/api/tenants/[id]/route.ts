import { NextRequest, NextResponse } from "next/server";
import { updateTenant, deleteTenant, getKostByUserId } from "@/lib/db";
import { auth } from "@/auth";
import { sql } from "@vercel/postgres";

// PUT /api/tenants/[id] — update tenant details
export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const kost = await getKostByUserId(session.user.id);
    if (!kost) {
      return NextResponse.json({ error: "Kost tidak ditemukan" }, { status: 404 });
    }

    const { id: tenantId } = await params;
    const body = await req.json();
    const { name, phone, check_in_date, check_out_date, notes, room_id } = body;

    if (!name || !check_in_date) {
      return NextResponse.json(
        { error: "Nama dan tanggal masuk wajib diisi" },
        { status: 400 }
      );
    }

    // Ambil data penghuni sebelumnya untuk mendeteksi perubahan check_out_date
    const { rows: existing } = await sql`
      SELECT check_out_date, room_id FROM tenants WHERE id = ${tenantId}
    `;
    const wasActive = existing[0] && !existing[0].check_out_date;

    const updated = await updateTenant(tenantId, kost.id, {
      name,
      phone: phone || null,
      check_in_date,
      check_out_date: check_out_date || null,
      notes: notes || null,
      room_id,
    });

    if (!updated) {
      return NextResponse.json(
        { error: "Penghuni tidak ditemukan atau Anda tidak memiliki akses" },
        { status: 404 }
      );
    }

    // Jika diubah dari aktif menjadi keluar (check_out_date terisi), set expired semua tagihan unpaid
    if (wasActive && check_out_date) {
      const targetRoomId = room_id || existing[0].room_id;
      await sql`
        UPDATE bills SET status = 'expired'
        WHERE room_id = ${targetRoomId} AND status = 'unpaid'
      `;
    }

    return NextResponse.json(updated);
  } catch (err) {
    console.error("PUT /api/tenants/[id] error:", err);
    return NextResponse.json({ error: "Gagal memperbarui data penghuni" }, { status: 500 });
  }
}

// DELETE /api/tenants/[id] — delete tenant record
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const kost = await getKostByUserId(session.user.id);
    if (!kost) {
      return NextResponse.json({ error: "Kost tidak ditemukan" }, { status: 404 });
    }

    const { id: tenantId } = await params;
    const success = await deleteTenant(tenantId, kost.id);

    if (!success) {
      return NextResponse.json(
        { error: "Penghuni tidak ditemukan atau Anda tidak memiliki akses" },
        { status: 404 }
      );
    }

    return NextResponse.json({ message: "Penghuni berhasil dihapus" });
  } catch (err) {
    console.error("DELETE /api/tenants/[id] error:", err);
    return NextResponse.json({ error: "Gagal menghapus penghuni" }, { status: 500 });
  }
}
