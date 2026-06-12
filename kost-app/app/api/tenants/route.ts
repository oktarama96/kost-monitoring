import { NextResponse } from "next/server";
import { getAllTenants, getKostByUserId } from "@/lib/db";
import { auth } from "@/auth";

// GET /api/tenants — returns all tenants of the kost
export async function GET() {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const kost = await getKostByUserId(session.user.id);
    if (!kost) {
      return NextResponse.json({ error: "Kost tidak ditemukan" }, { status: 404 });
    }

    const tenants = await getAllTenants(kost.id);
    return NextResponse.json(tenants);
  } catch (err) {
    console.error("GET /api/tenants error:", err);
    return NextResponse.json({ error: "Gagal membaca data penghuni" }, { status: 500 });
  }
}
