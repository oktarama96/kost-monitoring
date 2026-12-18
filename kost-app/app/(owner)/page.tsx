import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getOwnerDashboard, getKostByUserId } from "@/lib/db";
import DashboardClient from "./DashboardClient";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  const currentYear = now.getFullYear();

  const [kost, data] = await Promise.all([
    getKostByUserId(session.user.id),
    getOwnerDashboard(session.user.id, { month: currentMonth, year: currentYear }),
  ]);
  if (!kost) redirect("/login");

  return (
    <DashboardClient
      kost={kost}
      initialRooms={data.rooms}
      history={data.history}
      initialBills={data.bills}
      currentMonth={currentMonth}
      currentYear={currentYear}
    />
  );
}
