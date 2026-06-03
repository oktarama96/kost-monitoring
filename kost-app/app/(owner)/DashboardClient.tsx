"use client";

import { useState } from "react";
import { Room, Bill, Kost, Tenant } from "@/lib/types";
import { formatRupiah, MONTH_NAMES, generateBillText } from "@/lib/helpers";
import {
  Card, CardContent, CardDescription, CardHeader, CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Wallet, BedDouble, AlertCircle, CheckCircle2, Clock,
  TrendingUp, ArrowRight, RefreshCw, MessageSquare, Copy,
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
  currentMonth: number;
  currentYear: number;
}

export default function DashboardClient({
  kost,
  initialRooms,
  initialBills,
  currentMonth,
  currentYear,
}: DashboardClientProps) {
  const [bills, setBills] = useState<Bill[]>(initialBills);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // Filter bills for current month
  const currentMonthBills = bills.filter(
    (b) => b.month === currentMonth && b.year === currentYear
  );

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

  // Calculate last 6 months data for the SVG bar chart
  const getLast6MonthsData = () => {
    const data = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const m = d.getMonth() + 1;
      const y = d.getFullYear();
      
      const monthBills = bills.filter((b) => b.month === m && b.year === y);
      const paid = monthBills.filter((b) => b.status === "paid").reduce((sum, b) => sum + b.total_amount, 0);
      const unpaid = monthBills.filter((b) => b.status === "unpaid").reduce((sum, b) => sum + b.total_amount, 0);
      const total = paid + unpaid;

      data.push({
        monthName: MONTH_NAMES[m].slice(0, 3),
        paid,
        unpaid,
        total,
      });
    }
    return data;
  };

  const chartData = getLast6MonthsData();
  const maxChartVal = Math.max(...chartData.map((d) => d.total), 500000); // at least 500k scale

  const statusConfig: Record<string, { label: string; className: string }> = {
    paid: { label: "Lunas", className: "bg-emerald-50 text-emerald-700 border-emerald-200" },
    unpaid: { label: "Belum Lunas", className: "bg-red-50 text-red-700 border-red-200" },
    expired: { label: "Kedaluwarsa", className: "bg-muted text-muted-foreground border-border" },
  };

  return (
    <div className="space-y-8">
      {/* Page header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-primary uppercase tracking-widest mb-1">
            {kost.name}
          </p>
          <h1 className="text-2xl font-bold text-foreground">Dashboard</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Ringkasan tagihan{" "}
            <span className="font-semibold text-foreground">
              {MONTH_NAMES[currentMonth]} {currentYear}
            </span>
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground bg-muted px-3 py-1.5 rounded-full w-fit">
          <TrendingUp size={12} className="text-primary" />
          Tingkat pelunasan:{" "}
          <span className="font-bold text-foreground">{collectionRate}%</span>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total */}
        <Card className="border-border/60 shadow-sm">
          <CardContent className="pt-5 pb-4">
            <div className="flex items-start justify-between mb-3">
              <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center">
                <Wallet className="h-4 w-4 text-primary" />
              </div>
              <span className="text-xs text-muted-foreground">{currentMonthBills.length} tagihan</span>
            </div>
            <p className="text-xl font-bold text-foreground">{formatRupiah(totalThisMonth)}</p>
            <p className="text-xs text-muted-foreground mt-0.5">Total Tagihan Bulan Ini</p>
          </CardContent>
        </Card>

        {/* Paid */}
        <Card className="border-emerald-200/60 bg-emerald-50/30 shadow-sm">
          <CardContent className="pt-5 pb-4">
            <div className="flex items-start justify-between mb-3">
              <div className="w-9 h-9 rounded-lg bg-emerald-100 flex items-center justify-center">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              </div>
              <span className="text-xs text-emerald-600">{paidBills.length} kamar</span>
            </div>
            <p className="text-xl font-bold text-emerald-700">{formatRupiah(totalPaid)}</p>
            <p className="text-xs text-emerald-600/80 mt-0.5">Sudah Lunas</p>
          </CardContent>
        </Card>

        {/* Unpaid */}
        <Card className="border-red-200/60 bg-red-50/30 shadow-sm">
          <CardContent className="pt-5 pb-4">
            <div className="flex items-start justify-between mb-3">
              <div className="w-9 h-9 rounded-lg bg-red-100 flex items-center justify-center">
                <AlertCircle className="h-4 w-4 text-red-600" />
              </div>
              <span className="text-xs text-red-600">{unpaidBills.length} kamar</span>
            </div>
            <p className="text-xl font-bold text-red-700">{formatRupiah(totalUnpaid)}</p>
            <p className="text-xs text-red-600/80 mt-0.5">Belum Dibayar</p>
          </CardContent>
        </Card>

        {/* Rooms */}
        <Card className="border-border/60 shadow-sm">
          <CardContent className="pt-5 pb-4">
            <div className="flex items-start justify-between mb-3">
              <div className="w-9 h-9 rounded-lg bg-blue-100 flex items-center justify-center">
                <BedDouble className="h-4 w-4 text-blue-600" />
              </div>
              {expiredBills.length > 0 && (
                <span className="text-xs text-amber-600">{expiredBills.length} kedaluwarsa</span>
              )}
            </div>
            <p className="text-xl font-bold text-foreground">{initialRooms.length}</p>
            <p className="text-xs text-muted-foreground mt-0.5">Total Kamar ({occupiedCount} terisi)</p>
          </CardContent>
        </Card>
      </div>

      {/* Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* SVG Revenue Bar Chart */}
        <Card className="shadow-sm border-border/60 lg:col-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <TrendingUp size={16} className="text-primary" />
              Tren Pendapatan (6 Bulan Terakhir)
            </CardTitle>
            <CardDescription className="text-xs">
              Perbandingan tagihan Lunas vs Belum Lunas
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-4">
            <div className="relative h-[220px] w-full">
              {/* Chart container */}
              <svg className="w-full h-full" viewBox="0 0 600 220" preserveAspectRatio="none">
                {/* Horizontal gridlines */}
                {[0, 0.25, 0.5, 0.75, 1].map((ratio, idx) => {
                  const y = 20 + ratio * 150;
                  const labelVal = maxChartVal * (1 - ratio);
                  return (
                    <g key={idx}>
                      <line
                        x1="50"
                        y1={y}
                        x2="580"
                        y2={y}
                        stroke="#e2e8f0"
                        strokeWidth="1"
                        strokeDasharray="4 4"
                      />
                      <text
                        x="40"
                        y={y + 4}
                        fill="#94a3b8"
                        fontSize="10"
                        textAnchor="end"
                        fontFamily="monospace"
                      >
                        {labelVal >= 1000000
                          ? `${(labelVal / 1000000).toFixed(1)}M`
                          : labelVal >= 1000
                            ? `${Math.round(labelVal / 1000)}k`
                            : labelVal}
                      </text>
                    </g>
                  );
                })}

                {/* Bars group */}
                {chartData.map((d, idx) => {
                  const colWidth = 70;
                  const gap = 15;
                  const x = 70 + idx * (colWidth + gap);
                  
                  // Compute heights based on ratios
                  const paidHeight = (d.paid / maxChartVal) * 150;
                  const unpaidHeight = (d.unpaid / maxChartVal) * 150;

                  const yPaid = 170 - paidHeight;
                  const yUnpaid = yPaid - unpaidHeight;

                  return (
                    <g key={idx} className="group cursor-pointer">
                      {/* Tooltip trigger elements */}
                      <title>{`Total: ${formatRupiah(d.total)}\nLunas: ${formatRupiah(d.paid)}\nBelum: ${formatRupiah(d.unpaid)}`}</title>

                      {/* Paid Bar (Emerald) */}
                      {d.paid > 0 && (
                        <rect
                          x={x}
                          y={yPaid}
                          width={colWidth}
                          height={paidHeight}
                          fill="#10b981"
                          rx="4"
                          className="transition-all duration-300 hover:opacity-90"
                        />
                      )}

                      {/* Unpaid Bar (Rose) */}
                      {d.unpaid > 0 && (
                        <rect
                          x={x}
                          y={yUnpaid}
                          width={colWidth}
                          height={unpaidHeight}
                          fill="#f43f5e"
                          rx="4"
                          className="transition-all duration-300 hover:opacity-90"
                        />
                      )}

                      {/* Month Label */}
                      <text
                        x={x + colWidth / 2}
                        y="190"
                        fill="#64748b"
                        fontSize="11"
                        fontWeight="600"
                        textAnchor="middle"
                      >
                        {d.monthName}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
            {/* Chart Legend */}
            <div className="flex justify-center gap-6 text-xs font-semibold mt-2">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-md bg-emerald-500 block" />
                <span className="text-muted-foreground">Lunas</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-md bg-rose-500 block" />
                <span className="text-muted-foreground">Belum Lunas</span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* SVG Donut Occupancy Chart */}
        <Card className="shadow-sm border-border/60">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <BedDouble size={16} className="text-blue-600" />
              Okupansi Kamar
            </CardTitle>
            <CardDescription className="text-xs">
              Rasio kamar terisi saat ini
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-4 flex flex-col items-center justify-center">
            <div className="relative w-40 h-40 flex items-center justify-center">
              {/* SVG circular donut chart */}
              <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
                <circle
                  cx="50"
                  cy="50"
                  r="40"
                  fill="transparent"
                  stroke="#f1f5f9"
                  strokeWidth="10"
                />
                <circle
                  cx="50"
                  cy="50"
                  r="40"
                  fill="transparent"
                  stroke="#3b82f6"
                  strokeWidth="10"
                  strokeDasharray={`${2 * Math.PI * 40}`}
                  strokeDashoffset={`${2 * Math.PI * 40 * (1 - occupancyRate / 100)}`}
                  strokeLinecap="round"
                  className="transition-all duration-500"
                />
              </svg>
              {/* Central text indicator */}
              <div className="absolute text-center">
                <p className="text-2xl font-bold text-foreground">{occupancyRate}%</p>
                <p className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wider">Okupansi</p>
              </div>
            </div>

            <div className="w-full space-y-2 mt-4 text-xs font-semibold">
              <div className="flex items-center justify-between p-2 bg-muted/40 rounded-lg">
                <span className="text-muted-foreground flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-blue-500 inline-block" />
                  Kamar Terisi
                </span>
                <span className="text-foreground font-bold">{occupiedCount} Kamar</span>
              </div>
              <div className="flex items-center justify-between p-2 bg-muted/40 rounded-lg">
                <span className="text-muted-foreground flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-slate-300 inline-block" />
                  Kamar Kosong
                </span>
                <span className="text-foreground font-bold">{vacantCount} Kamar</span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Alert panels */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Unpaid rooms list with Quick Actions */}
        <Card className="shadow-sm border-border/60">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-red-500 inline-block" />
                Belum Bayar Bulan Ini
              </CardTitle>
              {unpaidBills.length > 0 && (
                <Badge variant="destructive" className="text-xs font-bold">
                  {unpaidBills.length}
                </Badge>
              )}
            </div>
            <CardDescription className="text-xs">
              Kamar yang tagihannya belum dilunasi
            </CardDescription>
          </CardHeader>
          <CardContent>
            {unpaidBills.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 gap-2">
                <div className="w-10 h-10 rounded-full bg-emerald-100 flex items-center justify-center">
                  <CheckCircle2 className="text-emerald-500" size={20} />
                </div>
                <p className="text-sm font-semibold text-emerald-600">Semua tagihan lunas!</p>
              </div>
            ) : (
              <ul className="space-y-3">
                {unpaidBills.map((bill) => {
                  const room = initialRooms.find((r) => r.id === bill.room_id);
                  const isToggling = togglingId === bill.id;
                  return (
                    <li
                      key={bill.id}
                      className="flex items-center justify-between p-3 rounded-xl border border-red-100 bg-red-50/20 hover:bg-red-50/40 transition-colors"
                    >
                      <div className="min-w-0 pr-2">
                        <p className="text-sm font-bold text-foreground truncate">
                          {room?.room_name ?? bill.room_id}
                        </p>
                        <p className="text-xs text-muted-foreground truncate">
                          {bill.tenant_snapshot_name ?? "—"}
                        </p>
                        <p className="text-xs font-semibold text-red-600 mt-1">
                          {formatRupiah(bill.total_amount)}
                        </p>
                      </div>
                      
                      {/* Action buttons (Tandai Lunas, WhatsApp & Salin Teks) */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        {room && (
                          <>
                            <Button
                              onClick={() => handleCopyText(bill, room)}
                              variant="outline"
                              size="sm"
                              className="h-8 w-8 p-0 border-border text-muted-foreground hover:bg-muted cursor-pointer"
                              title="Salin teks tagihan"
                            >
                              <Copy size={13} />
                            </Button>
                            {room.active_tenant?.phone && (
                              <Button
                                onClick={() => handleSendWhatsApp(bill, room)}
                                variant="outline"
                                size="sm"
                                className="h-8 w-8 p-0 border-emerald-200 text-emerald-700 hover:bg-emerald-50 bg-emerald-50/20 cursor-pointer"
                                title="Kirim pesan WhatsApp"
                              >
                                <MessageSquare size={13} />
                              </Button>
                            )}
                          </>
                        )}
                        <Button
                          onClick={() => handleMarkAsPaid(bill.id)}
                          disabled={isToggling}
                          size="sm"
                          className="h-8 px-2.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-medium cursor-pointer"
                        >
                          {isToggling ? (
                            <RefreshCw size={12} className="animate-spin" />
                          ) : (
                            "Lunas"
                          )}
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* Unbilled rooms */}
        <Card className="shadow-sm border-border/60">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-amber-500 inline-block" />
                Belum Ada Tagihan
              </CardTitle>
              {unbilledRooms.length > 0 && (
                <Badge className="text-xs bg-amber-100 text-amber-700 border-amber-200 hover:bg-amber-100 font-bold">
                  {unbilledRooms.length}
                </Badge>
              )}
            </div>
            <CardDescription className="text-xs">
              Kamar yang belum di-input tagihan bulan ini
            </CardDescription>
          </CardHeader>
          <CardContent>
            {unbilledRooms.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 gap-2">
                <div className="w-10 h-10 rounded-full bg-emerald-100 flex items-center justify-center">
                  <CheckCircle2 className="text-emerald-500" size={20} />
                </div>
                <p className="text-sm font-semibold text-emerald-600">Semua kamar sudah di-input!</p>
              </div>
            ) : (
              <ul className="space-y-2.5">
                {unbilledRooms.map((room) => (
                  <li
                    key={room.id}
                    className="flex items-center justify-between p-3 rounded-xl border border-amber-100 bg-amber-50/20"
                  >
                    <div>
                      <p className="text-sm font-bold text-foreground">{room.room_name}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {room.active_tenant ? `Penyewa: ${room.active_tenant.name}` : "Kosong"}
                      </p>
                    </div>
                    <Link
                      href="/billing"
                      className="flex items-center gap-1.5 text-xs font-bold text-primary hover:underline underline-offset-2 bg-primary/10 px-2.5 py-1.5 rounded-lg"
                    >
                      Input <ArrowRight size={12} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Bills table */}
      {currentMonthBills.length > 0 && (
        <Card className="shadow-sm border-border/60">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold">
              Semua Tagihan — {MONTH_NAMES[currentMonth]} {currentYear}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto -mx-2">
              <table className="w-full text-sm min-w-[520px]">
                <thead>
                  <tr className="border-b border-border/60">
                    <th className="pb-3 px-2 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                      Kamar
                    </th>
                    <th className="pb-3 px-2 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                      Penyewa
                    </th>
                    <th className="pb-3 px-2 text-right text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                      kWh
                    </th>
                    <th className="pb-3 px-2 text-right text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                      Total
                    </th>
                    <th className="pb-3 px-2 text-center text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40">
                  {currentMonthBills.map((bill) => {
                    const room = initialRooms.find((r) => r.id === bill.room_id);
                    const sc = statusConfig[bill.status];
                    return (
                      <tr key={bill.id} className="hover:bg-muted/30 transition-colors">
                        <td className="py-3 px-2 font-medium text-foreground">
                          {room?.room_name ?? bill.room_id}
                        </td>
                        <td className="py-3 px-2 text-muted-foreground">
                          {bill.tenant_snapshot_name ?? "—"}
                        </td>
                        <td className="py-3 px-2 text-right font-mono text-muted-foreground">
                          {bill.kwh_used}
                        </td>
                        <td className="py-3 px-2 text-right font-semibold text-foreground">
                          {formatRupiah(bill.total_amount)}
                        </td>
                        <td className="py-3 px-2 text-center">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${sc.className}`}
                          >
                            {sc.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Expired bills */}
      {expiredBills.length > 0 && (
        <Card className="shadow-sm border-border/60 bg-muted/20">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold flex items-center gap-2 text-muted-foreground">
              <Clock size={14} /> Tagihan Kedaluwarsa
            </CardTitle>
            <CardDescription className="text-xs">
              Tagihan ini dibuat saat masih ada penghuni, namun belum dilunasi ketika penghuni pindah keluar.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-1.5">
              {expiredBills.map((bill) => {
                const room = initialRooms.find((r) => r.id === bill.room_id);
                return (
                  <li
                    key={bill.id}
                    className="flex justify-between items-center text-sm text-muted-foreground py-2 border-b border-border/40 last:border-0"
                  >
                    <span>
                      {room?.room_name} — {bill.tenant_snapshot_name ?? "—"}
                    </span>
                    <span className="font-medium text-foreground">
                      {formatRupiah(bill.total_amount)}
                    </span>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
