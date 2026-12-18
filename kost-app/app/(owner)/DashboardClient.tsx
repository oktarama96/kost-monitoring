"use client";

import { useState } from "react";
import { Room, Bill, Kost, Tenant } from "@/lib/types";
import { formatRupiah, MONTH_NAMES, generateBillText } from "@/lib/helpers";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import {
  Plus, Check,
  ArrowRight, RefreshCw, MessageSquare, Copy,
} from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";

interface RoomWithTenant extends Room {
  active_tenant?: Tenant | null;
}

interface DashboardClientProps {
  kost: Kost;
  initialRooms: RoomWithTenant[];
  initialBills: Bill[];
  history: { month: number; year: number; paid: number; unpaid: number }[];
  currentMonth: number;
  currentYear: number;
}

export default function DashboardClient({
  kost,
  initialRooms,
  initialBills,
  history,
  currentMonth,
  currentYear,
}: DashboardClientProps) {
  const [bills, setBills] = useState<Bill[]>(initialBills);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const currentMonthBills = bills;
  const unpaidBills = currentMonthBills.filter((b) => b.status === "unpaid");
  const paidBills = currentMonthBills.filter((b) => b.status === "paid");
  const expiredBills = currentMonthBills.filter((b) => b.status === "expired");

  const totalThisMonth = currentMonthBills.reduce((sum, b) => sum + b.total_amount, 0);
  const totalPaid = paidBills.reduce((sum, b) => sum + b.total_amount, 0);
  const totalUnpaid = unpaidBills.reduce((sum, b) => sum + b.total_amount, 0);

  const billedRoomIds = new Set(currentMonthBills.map((b) => b.room_id));
  const unbilledRooms = initialRooms.filter((r) => !billedRoomIds.has(r.id));

  const collectionRate =
    totalThisMonth > 0 ? Math.round((totalPaid / totalThisMonth) * 100) : 0;

  // Occupancy stats
  const occupiedCount = initialRooms.filter((r) => r.active_tenant).length;
  const vacantCount = initialRooms.length - occupiedCount;
  const occupancyRate = initialRooms.length > 0 ? Math.round((occupiedCount / initialRooms.length) * 100) : 0;

  // Quick WhatsApp send function
  function handleSendWhatsApp(bill: Bill, room: RoomWithTenant) {
    const tenantPhone = room.active_tenant?.phone;
    if (!tenantPhone) {
      toast.error("Nomor telepon penyewa tidak terdaftar");
      return;
    }

    const text = generateBillText({
      tenant_name: bill.tenant_snapshot_name ?? room.room_name,
      room_name: room.room_name,
      month: bill.month,
      year: bill.year,
      base_price: room.base_price,
      monthly_fee: room.monthly_fee,
      meter_start: bill.meter_start,
      meter_end: bill.meter_end,
      kwh_used: bill.kwh_used,
      price_per_kwh: room.price_per_kwh,
      total_amount: bill.total_amount,
      bank_account_holder: kost.bank_account_holder ?? null,
      bank_name: kost.bank_name ?? null,
      bank_account_number: kost.bank_account_number ?? null,
    });

    const cleanedPhone = tenantPhone.replace(/\D/g, "");
    const formattedPhone = cleanedPhone.startsWith("0")
      ? "62" + cleanedPhone.slice(1)
      : cleanedPhone;

    const url = `https://api.whatsapp.com/send?phone=${formattedPhone}&text=${encodeURIComponent(text)}`;
    window.open(url, "_blank");
    toast.success("Membuka chat WhatsApp...");
  }

  // Quick copy text function
  function handleCopyText(bill: Bill, room: RoomWithTenant) {
    const text = generateBillText({
      tenant_name: bill.tenant_snapshot_name ?? room.room_name,
      room_name: room.room_name,
      month: bill.month,
      year: bill.year,
      base_price: room.base_price,
      monthly_fee: room.monthly_fee,
      meter_start: bill.meter_start,
      meter_end: bill.meter_end,
      kwh_used: bill.kwh_used,
      price_per_kwh: room.price_per_kwh,
      total_amount: bill.total_amount,
      bank_account_holder: kost.bank_account_holder ?? null,
      bank_name: kost.bank_name ?? null,
      bank_account_number: kost.bank_account_number ?? null,
    });

    navigator.clipboard.writeText(text)
      .then(() => toast.success("Teks tagihan berhasil disalin!"))
      .catch(() => toast.error("Gagal menyalin teks"));
  }

  // Quick mark paid function
  async function handleMarkAsPaid(billId: string) {
    setTogglingId(billId);
    try {
      const res = await fetch(`/api/bills/${billId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_paid: true }),
      });

      if (!res.ok) {
        const err = await res.json();
        toast.error(err.error || "Gagal mencatat pelunasan");
        return;
      }

      const updated = await res.json();
      setBills((prev) =>
        prev.map((b) => (b.id === billId ? { ...b, status: updated.status } : b))
      );
      toast.success("Tagihan berhasil dicatat LUNAS!");
    } catch (err) {
      toast.error(String(err));
    } finally {
      setTogglingId(null);
    }
  }

  const [filter, setFilter] = useState("all");
  const period = MONTH_NAMES[currentMonth] + " " + currentYear;
  const statuses = { paid: "Lunas", unpaid: "Belum lunas", expired: "Kedaluwarsa" };
  const filters = [
    ["all", "Semua", currentMonthBills.length + unbilledRooms.length],
    ["unpaid", "Belum lunas", unpaidBills.length],
    ["missing", "Belum ditagih", unbilledRooms.length],
    ["paid", "Lunas", paidBills.length],
    ["expired", "Kedaluwarsa", expiredBills.length],
  ] as const;
  const byId = new Map(initialRooms.map(room => [room.id, room]));
  const rows = [
    ...currentMonthBills.map(bill => ({
      bill, room: byId.get(bill.room_id),
    })),
    ...unbilledRooms.map(room => ({ room, bill: undefined })),
  ].filter(({ bill }) => filter === "all" || (bill?.status ?? "missing") === filter);

  return (
    <div className="page-stack">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{kost.name}</h1>
          <p className="text-sm text-muted-foreground">Ringkasan · {period}</p>
        </div>
        <Button asChild><Link href="/billing"><Plus /> Input tagihan</Link></Button>
      </div>

      <div className="overview">
        <section className="balance">
          <span>Total tagihan · {period}</span>
          <strong>{formatRupiah(totalThisMonth)}</strong>
          <div className="flex justify-between text-sm">
            <span>{currentMonthBills.length} tagihan</span><span>{collectionRate}% dibayar</span>
          </div>
          <progress aria-label="Persentase dibayar" value={collectionRate} max="100" />
          <div><span>Sudah dibayar</span><strong>{formatRupiah(totalPaid)}</strong></div>
          <div><span>Belum dibayar</span><strong>{formatRupiah(totalUnpaid)}</strong></div>
        </section>
        <MonthChart history={history} currentMonth={currentMonth} currentYear={currentYear}
          totalPaid={totalPaid} totalUnpaid={totalUnpaid} />
        <Card className="report-panel">
          <div className="flex items-center justify-between">
            <h2>Hunian kamar</h2>
            <Link href="/rooms" className="flex items-center gap-1 text-primary font-semibold">Kelola <ArrowRight size={15} /></Link>
          </div>
          <div className="occupancy">
            <strong>{occupancyRate}%</strong>
            <span>{occupiedCount} terisi · {vacantCount} kosong</span>
          </div>
          <div className="room-map">
            {initialRooms.map(room => (
              <Link prefetch={false} key={room.id} href={"/rooms#"+room.id} data-filled={!!room.active_tenant}
                aria-label={room.room_name + " · " + (room.active_tenant?.name ?? "Kosong")}
                title={room.room_name + " · " + (room.active_tenant?.name ?? "Kosong")}>
                {room.room_name}
              </Link>
            ))}
            {!initialRooms.length && <Link href="/rooms">Tambah kamar</Link>}
          </div>
        </Card>
      </div>

      <Card className="ledger">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5">
          <h2>Tagihan per kamar</h2>
          <Link className="flex items-center gap-1 text-sm text-primary font-semibold" href="/billing-list">
            Daftar tagihan <ArrowRight size={15} />
          </Link>
        </div>
        <div className="ledger-filters">
          {filters.map(([id, label, count]) => (
            <button key={id} aria-pressed={filter === id} onClick={() => setFilter(id)}>
              {label} <span>{count}</span>
            </button>
          ))}
        </div>
        {filter === "expired" && <p className="px-5 text-sm">Tagihan belum lunas saat penghuni keluar.</p>}
        <Table aria-label={"Tagihan " + period}>
          <TableHeader>
            <TableRow>
              <TableHead>Kamar</TableHead>
              <TableHead>Penghuni</TableHead>
              <TableHead className="text-right">kWh</TableHead>
              <TableHead className="text-right">Tagihan</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Tindakan</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map(({ bill, room }) => (
              <TableRow key={bill?.id ?? room?.id}>
                <TableCell>{room?.room_name ?? bill?.room_id}</TableCell>
                <TableCell>{(bill ? bill.tenant_snapshot_name : room?.active_tenant?.name) ?? "—"}</TableCell>
                <TableCell className="text-right">{bill?.kwh_used ?? "—"}</TableCell>
                <TableCell className="text-right">{bill ? formatRupiah(bill.total_amount) : "—"}</TableCell>
                <TableCell>
                  <span className="bill-state" data-status={bill?.status}>
                    {bill ? statuses[bill.status] : "Belum ditagih"}
                  </span>
                </TableCell>
                <TableCell className="text-right">
                  {!bill ? <Link className="text-primary underline" href={"/billing#"+room?.id}>Input meter</Link> :
                    bill.status === "unpaid" ? (
                      <div className="flex justify-end gap-1">
                        {room && <Button variant="ghost" size="icon" aria-label="Salin tagihan" title="Salin tagihan" onClick={() => handleCopyText(bill, room)}><Copy /></Button>}
                        {room?.active_tenant?.phone && <Button variant="ghost" size="icon" aria-label="Kirim WhatsApp" title="Kirim WhatsApp" onClick={() => handleSendWhatsApp(bill, room)}><MessageSquare /></Button>}
                        <Button variant="outline" size="sm" disabled={!!togglingId} onClick={() => handleMarkAsPaid(bill.id)}>
                          {togglingId === bill.id ? <RefreshCw className="animate-spin" /> : <Check />} Tandai lunas
                        </Button>
                      </div>
                    ) : "—"}
                </TableCell>
              </TableRow>
            ))}
            {!rows.length && <TableRow><TableCell colSpan={6} className="text-center">Tidak ada kamar dalam kategori ini.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}

function MonthChart({ history, currentMonth, currentYear, totalPaid, totalUnpaid }:
  Pick<DashboardClientProps, "history" | "currentMonth" | "currentYear"> & {
    totalPaid: number; totalUnpaid: number;
  }) {
  // Calculate last 6 months data for the monthly comparison
  const getLast6MonthsData = () => {
    const data = [];

    for (let i = 5; i >= 0; i--) {
      const d = new Date(currentYear, currentMonth - 1 - i, 1);
      const m = d.getMonth() + 1;
      const y = d.getFullYear();

      const past = history.find(row => row.month === m && row.year === y);
      const paid = i === 0 ? totalPaid : past?.paid ?? 0;
      const unpaid = i === 0 ? totalUnpaid : past?.unpaid ?? 0;
      const total = paid + unpaid;

      data.push({
        monthName: MONTH_NAMES[m].slice(0, 3), label: MONTH_NAMES[m] + " " + y,
        paid,
        unpaid,
        total,
      });
    }
    return data;
  };

  const chartData = getLast6MonthsData();
  const [selected, setSelected] = useState(5);
  const peak = Math.max(1, ...chartData.map(d => d.total));
  const detail = chartData[selected];
  return (
    <Card className="report-panel">
      <div className="flex flex-wrap justify-between gap-2">
        <h2>Tagihan 6 bulan</h2>
        <div className="chart-key"><span>Lunas</span><span>Belum lunas</span></div>
      </div>
      <div className="month-chart">
        {chartData.map((d, i) => (
          <button type="button" key={d.label} aria-pressed={selected === i}
            aria-label={d.label + ", lunas " + formatRupiah(d.paid) + ", belum lunas " + formatRupiah(d.unpaid)}
            onClick={() => setSelected(i)} onFocus={() => setSelected(i)} onMouseEnter={() => setSelected(i)}>
            <span>{d.monthName}</span>
            <span className="bar-track">
              <span style={{ height: d.paid / peak * 100 + "%" }} />
              <span style={{ height: d.unpaid / peak * 100 + "%" }} />
            </span>
          </button>
        ))}
      </div>
      <p className="chart-detail" aria-live="polite">
        <strong>{detail.label}</strong>
        <strong>{formatRupiah(detail.total)}</strong>
        <span className="basis-full h-0" aria-hidden />
        <span>Lunas {formatRupiah(detail.paid)}</span>
        <span>Belum lunas {formatRupiah(detail.unpaid)}</span>
      </p>
    </Card>
  );
}
