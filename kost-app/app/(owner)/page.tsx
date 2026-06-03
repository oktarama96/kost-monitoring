import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { readData, getKostByUserId, getActiveTenant } from "@/lib/db";
import DashboardClient from "./DashboardClient";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const kost = await getKostByUserId(session.user.id);
  if (!kost) redirect("/login");

  const data = await readData(kost.id);
  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  const currentYear = now.getFullYear();

  // Fetch active tenants for all rooms to support direct WhatsApp messaging and occupancy stats
  const rooms = data.rooms;
  const activeTenants = await Promise.all(
    rooms.map((room) => getActiveTenant(room.id))
  );

  const roomsWithTenants = rooms.map((room, i) => ({
    ...room,
    active_tenant: activeTenants[i] ?? null,
  }));

  return (
    <DashboardClient
      kost={kost}
      initialRooms={roomsWithTenants}
      initialBills={data.bills}
      currentMonth={currentMonth}
      currentYear={currentYear}
    />
  );
}
