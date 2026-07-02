"use client";

import { useState, useEffect, useCallback } from "react";
import { Room, Bill, Kost, Tenant } from "@/lib/types";
import {
  formatRupiah,
  formatNumber,
  MONTH_NAMES,
  generateBillText,
} from "@/lib/helpers";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  CheckCircle2,
  XCircle,
  MessageSquare,
  Copy,
  Trash2,
  RefreshCw,
  TrendingUp,
  Download,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";

const currentYear = new Date().getFullYear();
const YEARS = [currentYear - 1, currentYear, currentYear + 1];

interface BillWithRoom extends Bill {
  room?: Room & { active_tenant?: Tenant | null };
}

export default function BillingListPage() {
  const [bills, setBills] = useState<BillWithRoom[]>([]);
  const [kost, setKost] = useState<Kost | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedMonth, setSelectedMonth] = useState<string>("all");
  const [selectedYear, setSelectedYear] = useState(String(currentYear));
  const [textDialogOpen, setTextDialogOpen] = useState(false);
  const [generatedText, setGeneratedText] = useState("");
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deletingBill, setDeletingBill] = useState<BillWithRoom | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [selectedBillIds, setSelectedBillIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const fetchBills = useCallback(async () => {
    setLoading(true);
    try {
      const url =
        selectedMonth !== "all"
          ? `/api/bills?month=${selectedMonth}&year=${selectedYear}`
          : `/api/bills?year=${selectedYear}`;

      const res = await fetch(url);
      const data = await res.json();
      setBills(data);
    } catch {
      toast.error("Gagal memuat data tagihan");
    } finally {
      setLoading(false);
    }
  }, [selectedMonth, selectedYear]);

  useEffect(() => {
    fetchBills();
    // Fetch kost data once for bank details
    fetch("/api/kost")
      .then((r) => r.json())
      .then((data: Kost) => setKost(data))
      .catch(() => {/* silent */});
  }, [fetchBills]);

  async function togglePaidStatus(bill: BillWithRoom) {
    if (bill.status === "expired") return;
    setTogglingId(bill.id);
    try {
      const res = await fetch(`/api/bills/${bill.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_paid: bill.status !== "paid" }),
      });

      if (!res.ok) {
        const err = await res.json();
        toast.error(err.error || "Gagal mengubah status tagihan");
        return;
      }

      const updated = await res.json();
      setBills((prev) =>
        prev.map((b) =>
          b.id === bill.id ? { ...b, status: updated.status } : b
        )
      );
      toast.success(
        updated.status === "paid"
          ? "Tagihan ditandai Lunas!"
          : "Status diubah ke Belum Lunas"
      );
    } catch (err) {
      toast.error(String(err));
    } finally {
      setTogglingId(null);
    }
  }

  function handleGenerateText(bill: BillWithRoom) {
    if (!bill.room) {
      toast.error("Data kamar tidak ditemukan");
      return;
    }

    const text = generateBillText({
      tenant_name: bill.tenant_snapshot_name ?? bill.room.room_name,
      room_name: bill.room.room_name,
      month: bill.month,
      year: bill.year,
      base_price: bill.room.base_price,
      monthly_fee: bill.room.monthly_fee,
      meter_start: bill.meter_start,
      meter_end: bill.meter_end,
      kwh_used: bill.kwh_used,
      price_per_kwh: bill.room.price_per_kwh,
      total_amount: bill.total_amount,
      bank_account_holder: kost?.bank_account_holder ?? null,
      bank_name: kost?.bank_name ?? null,
      bank_account_number: kost?.bank_account_number ?? null,
    });

    setGeneratedText(text);
    setTextDialogOpen(true);
  }

  async function handleCopyText() {
    try {
      await navigator.clipboard.writeText(generatedText);
      toast.success("Teks berhasil disalin!");
    } catch {
      toast.error("Gagal menyalin teks. Salin manual dari kotak di bawah.");
    }
  }

  function handleSendWhatsApp(bill: BillWithRoom) {
    if (!bill.room) {
      toast.error("Data kamar tidak ditemukan");
      return;
    }
    const tenantPhone = bill.room.active_tenant?.phone;
    if (!tenantPhone) {
      toast.error("Nomor telepon penyewa tidak terdaftar");
      return;
    }

    const text = generateBillText({
      tenant_name: bill.tenant_snapshot_name ?? bill.room.room_name,
      room_name: bill.room.room_name,
      month: bill.month,
      year: bill.year,
      base_price: bill.room.base_price,
      monthly_fee: bill.room.monthly_fee,
      meter_start: bill.meter_start,
      meter_end: bill.meter_end,
      kwh_used: bill.kwh_used,
      price_per_kwh: bill.room.price_per_kwh,
      total_amount: bill.total_amount,
      bank_account_holder: kost?.bank_account_holder ?? null,
      bank_name: kost?.bank_name ?? null,
      bank_account_number: kost?.bank_account_number ?? null,
    });

    const cleanedPhone = tenantPhone.replace(/\D/g, "");
    const formattedPhone = cleanedPhone.startsWith("0")
      ? "62" + cleanedPhone.slice(1)
      : cleanedPhone;

    const url = `https://api.whatsapp.com/send?phone=${formattedPhone}&text=${encodeURIComponent(text)}`;
    window.open(url, "_blank");
    toast.success("Membuka chat WhatsApp...");
  }

  function handleExportCSV() {
    if (bills.length === 0) {
      toast.warning("Tidak ada data untuk diekspor");
      return;
    }

    const headers = [
      "Kamar",
      "Penyewa",
      "Periode Bulan",
      "Periode Tahun",
      "Meteran Awal",
      "Meteran Akhir",
      "kWh Digunakan",
      "Biaya Listrik (Rp)",
      "Total Tagihan (Rp)",
      "Status",
    ];

    const rows = bills.map((bill) => {
      const electricCost = bill.room
        ? bill.kwh_used * bill.room.price_per_kwh
        : 0;
      return [
        bill.room?.room_name ?? bill.room_id,
        bill.tenant_snapshot_name ?? "—",
        bill.month,
        bill.year,
        bill.meter_start,
        bill.meter_end,
        bill.kwh_used,
        electricCost,
        bill.total_amount,
        bill.status === "paid" ? "Lunas" : bill.status === "unpaid" ? "Belum Lunas" : "Kedaluwarsa",
      ];
    });

    const escapeCsv = (val: unknown) => {
      const str = String(val === null || val === undefined ? "" : val);
      return `"${str.replace(/"/g, '""')}"`;
    };

    const csvContent =
      "\uFEFF" +
      [headers.map(escapeCsv).join(","), ...rows.map((row) => row.map(escapeCsv).join(","))].join("\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);

    const monthStr = selectedMonth !== "all" ? MONTH_NAMES[Number(selectedMonth)] : "Semua";
    link.setAttribute(
      "download",
      `laporan_tagihan_kost_${monthStr}_${selectedYear}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success("Berhasil mengunduh laporan CSV!");
  }

  async function handleBulkMarkAsPaid() {
    if (selectedBillIds.length === 0) return;

    setSubmitting(true);
    try {
      const billsToUpdate = bills.filter(
        (b) => selectedBillIds.includes(b.id) && b.status === "unpaid"
      );

      if (billsToUpdate.length === 0) {
        toast.info("Semua tagihan terpilih sudah berstatus Lunas atau Kedaluwarsa");
        setSelectedBillIds([]);
        return;
      }

      await Promise.all(
        billsToUpdate.map((bill) =>
          fetch(`/api/bills/${bill.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ is_paid: true }),
          })
        )
      );

      toast.success(`Berhasil melunasi ${billsToUpdate.length} tagihan!`);
      setSelectedBillIds([]);
      fetchBills();
    } catch {
      toast.error("Gagal memperbarui status beberapa tagihan");
    } finally {
      setSubmitting(false);
    }
  }

  function openDeleteDialog(bill: BillWithRoom) {
    setDeletingBill(bill);
    setDeleteDialogOpen(true);
  }

  async function handleDelete() {
    if (!deletingBill) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/bills/${deletingBill.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const err = await res.json();
        toast.error(err.error || "Gagal menghapus tagihan");
        return;
      }
      toast.success("Tagihan berhasil dihapus");
      setDeleteDialogOpen(false);
      fetchBills();
    } catch (err) {
      toast.error(String(err));
    } finally {
      setSubmitting(false);
    }
  }

  const totalAmount = bills.reduce((sum, b) => sum + b.total_amount, 0);
  const paidAmount = bills
    .filter((b) => b.status === "paid")
    .reduce((sum, b) => sum + b.total_amount, 0);
  const unpaidAmount = bills
    .filter((b) => b.status === "unpaid")
    .reduce((sum, b) => sum + b.total_amount, 0);
  const paidCount = bills.filter((b) => b.status === "paid").length;
  const unpaidCount = bills.filter((b) => b.status === "unpaid").length;
  const collectionRate =
    totalAmount > 0 ? Math.round((paidAmount / totalAmount) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Daftar Tagihan</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Kelola status pembayaran dan generate teks tagihan
          </p>
        </div>
        {bills.length > 0 && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground bg-muted px-3 py-1.5 rounded-full w-fit">
            <TrendingUp size={12} className="text-primary" />
            Pelunasan:{" "}
            <span className="font-bold text-foreground">{collectionRate}%</span>
          </div>
        )}
      </div>

      {/* Filter */}
      <Card className="border-border/60 shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold">Filter Periode</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1.5 min-w-40">
              <Label className="text-xs font-medium">Bulan</Label>
              <Select value={selectedMonth} onValueChange={setSelectedMonth}>
                <SelectTrigger className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua Bulan</SelectItem>
                  {Object.entries(MONTH_NAMES).map(([num, name]) => (
                    <SelectItem key={num} value={num}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5 min-w-28">
              <Label className="text-xs font-medium">Tahun</Label>
              <Select value={selectedYear} onValueChange={setSelectedYear}>
                <SelectTrigger className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {YEARS.map((y) => (
                    <SelectItem key={y} value={String(y)}>
                      {y}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={fetchBills}
              disabled={loading}
              className="gap-2 h-9 cursor-pointer"
            >
              <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
              Muat Ulang
            </Button>
            {bills.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleExportCSV}
                className="gap-2 h-9 border-amber-200 hover:bg-amber-50 text-amber-700 cursor-pointer"
              >
                <Download size={13} />
                Ekspor Laporan (CSV)
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Summary strip */}
      {bills.length > 0 && (
        <div className="grid grid-cols-3 gap-3">
          <Card className="border-border/60 shadow-sm">
            <CardContent className="pt-4 pb-4 text-center">
              <p className="text-xs text-muted-foreground mb-1">Total</p>
              <p className="text-lg font-bold text-foreground">
                {formatRupiah(totalAmount)}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {bills.length} tagihan
              </p>
            </CardContent>
          </Card>
          <Card className="border-emerald-200/60 bg-emerald-50/30 shadow-sm">
            <CardContent className="pt-4 pb-4 text-center">
              <p className="text-xs text-emerald-600 mb-1">Lunas</p>
              <p className="text-lg font-bold text-emerald-700">
                {formatRupiah(paidAmount)}
              </p>
              <p className="text-xs text-emerald-600/70 mt-0.5">
                {paidCount} tagihan
              </p>
            </CardContent>
          </Card>
          <Card className="border-red-200/60 bg-red-50/30 shadow-sm">
            <CardContent className="pt-4 pb-4 text-center">
              <p className="text-xs text-red-600 mb-1">Belum Lunas</p>
              <p className="text-lg font-bold text-red-700">
                {formatRupiah(unpaidAmount)}
              </p>
              <p className="text-xs text-red-600/70 mt-0.5">
                {unpaidCount} tagihan
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Bills table */}
      <Card className="border-border/60 shadow-sm">
        <CardContent className="pt-5">
          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="h-12 bg-muted rounded-lg animate-pulse"
                />
              ))}
            </div>
          ) : bills.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 gap-3">
              <div className="w-12 h-12 rounded-2xl bg-muted flex items-center justify-center">
                <MessageSquare className="text-muted-foreground" size={22} />
              </div>
              <div className="text-center">
                <p className="font-semibold text-foreground">
                  Tidak ada tagihan ditemukan
                </p>
                <p className="text-sm text-muted-foreground mt-0.5">
                  Coba ubah filter bulan/tahun atau tambah tagihan baru
                </p>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto -mx-2">
              <Table>
                <TableHeader>
                  <TableRow className="border-border/60">
                    <TableHead className="w-12 text-center">
                      <input
                        type="checkbox"
                        className="rounded border-gray-300 text-primary focus:ring-primary h-4 w-4 cursor-pointer"
                        checked={
                          bills.length > 0 &&
                          bills.filter((b) => b.status === "unpaid").every((b) => selectedBillIds.includes(b.id))
                        }
                        onChange={(e) => {
                          if (e.target.checked) {
                            const unpaidIds = bills
                              .filter((b) => b.status === "unpaid")
                              .map((b) => b.id);
                            setSelectedBillIds(unpaidIds);
                          } else {
                            setSelectedBillIds([]);
                          }
                        }}
                      />
                    </TableHead>
                    <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                      Kamar
                    </TableHead>
                    <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                      Penyewa
                    </TableHead>
                    <TableHead className="text-center text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                      Periode
                    </TableHead>
                    <TableHead className="text-center text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                      Meteran
                    </TableHead>
                    <TableHead className="text-right text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                      kWh
                    </TableHead>
                    <TableHead className="text-right text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                      Listrik
                    </TableHead>
                    <TableHead className="text-right text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                      Total
                    </TableHead>
                    <TableHead className="text-center text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                      Status
                    </TableHead>
                    <TableHead className="text-center text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                      Aksi
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {bills.map((bill) => {
                    const electricCost = bill.room
                      ? bill.kwh_used * bill.room.price_per_kwh
                      : 0;
                    const isSelected = selectedBillIds.includes(bill.id);

                    return (
                      <TableRow
                        key={bill.id}
                        className={`border-border/40 hover:bg-muted/30 transition-colors ${
                          isSelected ? "bg-primary/5 hover:bg-primary/10" : ""
                        }`}
                      >
                        <TableCell className="text-center w-12">
                          {bill.status === "unpaid" ? (
                            <input
                              type="checkbox"
                              className="rounded border-gray-300 text-primary focus:ring-primary h-4 w-4 cursor-pointer"
                              checked={isSelected}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedBillIds((prev) => [...prev, bill.id]);
                                } else {
                                  setSelectedBillIds((prev) =>
                                    prev.filter((id) => id !== bill.id)
                                  );
                                }
                              }}
                            />
                          ) : (
                            <div className="w-4 h-4 mx-auto" />
                          )}
                        </TableCell>
                        <TableCell className="font-semibold text-foreground">
                          {bill.room?.room_name ?? bill.room_id}
                        </TableCell>
                        <TableCell className="text-muted-foreground text-sm">
                          {bill.tenant_snapshot_name ?? "—"}
                        </TableCell>
                        <TableCell className="text-center text-sm text-muted-foreground">
                          {MONTH_NAMES[bill.month]}/{bill.year}
                        </TableCell>
                        <TableCell className="text-center">
                          <span className="font-mono text-xs text-muted-foreground">
                            {formatNumber(bill.meter_start)}
                          </span>
                          <span className="text-muted-foreground/40 mx-1">→</span>
                          <span className="font-mono text-xs font-semibold text-foreground">
                            {formatNumber(bill.meter_end)}
                          </span>
                        </TableCell>
                        <TableCell className="text-right text-sm text-muted-foreground">
                          {bill.kwh_used}
                        </TableCell>
                        <TableCell className="text-right text-sm text-muted-foreground">
                          {formatRupiah(electricCost)}
                        </TableCell>
                        <TableCell className="text-right font-semibold text-foreground">
                          {formatRupiah(bill.total_amount)}
                        </TableCell>
                        <TableCell className="text-center">
                          {bill.status === "expired" ? (
                            <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium bg-muted text-muted-foreground border border-border/60">
                              Kedaluwarsa
                            </span>
                          ) : (
                            <button
                              onClick={() => togglePaidStatus(bill)}
                              disabled={togglingId === bill.id}
                              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-all hover:opacity-80 disabled:opacity-50 border cursor-pointer ${
                                bill.status === "paid"
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                  : "bg-red-50 text-red-700 border-red-200"
                              }`}
                            >
                              {togglingId === bill.id ? (
                                <RefreshCw size={11} className="animate-spin" />
                              ) : bill.status === "paid" ? (
                                <CheckCircle2 size={11} />
                              ) : (
                                <XCircle size={11} />
                              )}
                              {bill.status === "paid" ? "Lunas" : "Belum"}
                            </button>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center justify-center gap-1.5">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleGenerateText(bill)}
                              title="Salin teks tagihan"
                              className="h-7 px-2 text-xs gap-1 border-border/60 cursor-pointer"
                            >
                              <MessageSquare size={11} />
                              Text
                            </Button>
                            {bill.room?.active_tenant?.phone && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleSendWhatsApp(bill)}
                                title="Kirim via WhatsApp"
                                className="h-7 px-2 text-xs gap-1 border-emerald-200 text-emerald-700 hover:bg-emerald-50 bg-emerald-50/20 cursor-pointer"
                              >
                                <svg
                                  className="h-3 w-3 fill-emerald-600 shrink-0"
                                  viewBox="0 0 24 24"
                                  xmlns="http://www.w3.org/2000/svg"
                                >
                                  <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946C.06 5.348 5.397.01 12.008.01c3.202.001 6.212 1.246 8.477 3.514 2.266 2.268 3.507 5.28 3.505 8.484-.004 6.657-5.34 11.997-11.953 11.997-2.005-.001-3.973-.502-5.724-1.455L0 24zm6.59-4.846c1.6.95 3.188 1.449 4.825 1.451 5.436 0 9.86-4.37 9.864-9.799.002-2.63-1.023-5.101-2.885-6.966a9.9 9.9 0 0 0-6.98-2.879c-5.443 0-9.87 4.37-9.874 9.8-.001 1.774.475 3.507 1.378 5.04l-.971 3.547 3.648-.953zm11.383-7.53c-.3-.149-1.774-.875-2.048-.975-.274-.1-.474-.149-.674.15-.2.299-.774.975-.949 1.174-.175.199-.349.224-.649.075-.3-.149-1.266-.467-2.41-1.485-.89-.793-1.49-1.771-1.665-2.07-.175-.299-.019-.461.13-.61.135-.133.3-.349.45-.523.15-.174.2-.299.3-.498.1-.2.05-.374-.025-.523-.075-.149-.674-1.62-.924-2.224-.244-.587-.493-.508-.674-.518-.175-.008-.374-.01-.574-.01-.2 0-.524.075-.798.374-.274.299-1.047 1.022-1.047 2.493 0 1.47 1.072 2.89 1.222 3.09.15.199 2.11 3.22 5.111 4.516.714.309 1.271.493 1.706.63.717.228 1.368.196 1.883.118.574-.087 1.774-.725 2.023-1.393.249-.668.249-1.242.175-1.393-.075-.15-.274-.249-.574-.398z"/>
                                </svg>
                                WA
                              </Button>
                            )}
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => openDeleteDialog(bill)}
                              className="h-7 px-2 text-xs text-red-500 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 size={11} />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Generate Text Dialog */}
      <Dialog open={textDialogOpen} onOpenChange={setTextDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <MessageSquare size={16} />
              Teks Tagihan Siap Kirim
            </DialogTitle>
            <DialogDescription>
              Salin teks di bawah ini untuk dikirim ke penyewa
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Textarea
              value={generatedText}
              readOnly
              className="min-h-60 font-mono text-sm resize-none bg-muted/30"
              onClick={(e) => (e.target as HTMLTextAreaElement).select()}
            />
            <Button
              onClick={handleCopyText}
              className="w-full gap-2"
            >
              <Copy size={14} />
              Salin ke Clipboard
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Hapus Tagihan</DialogTitle>
            <DialogDescription>
              Anda yakin ingin menghapus tagihan{" "}
              <span className="font-semibold text-foreground">
                {deletingBill?.room?.room_name} —{" "}
                {deletingBill && MONTH_NAMES[deletingBill.month]}/
                {deletingBill?.year}
              </span>{" "}
              senilai{" "}
              <span className="font-semibold text-destructive">
                {deletingBill && formatRupiah(deletingBill.total_amount)}
              </span>
              ?
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-2 justify-end">
            <Button
              variant="outline"
              onClick={() => setDeleteDialogOpen(false)}
              disabled={submitting}
            >
              Batal
            </Button>
            <Button variant="destructive" onClick={handleDelete} disabled={submitting}>
              {submitting ? (
                <>
                  <Loader2 size={13} className="animate-spin mr-1.5" />
                  Menghapus...
                </>
              ) : (
                "Ya, Hapus"
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Floating Action Bar for Bulk Paid */}
      {selectedBillIds.length > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-background border border-border shadow-2xl rounded-full px-6 py-3 flex items-center gap-4 animate-in fade-in slide-in-from-bottom-4 duration-200">
          <span className="text-sm font-semibold text-foreground">
            {selectedBillIds.length} tagihan terpilih
          </span>
          <div className="w-px h-5 bg-border" />
          <Button
            onClick={handleBulkMarkAsPaid}
            disabled={submitting}
            size="sm"
            className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-full gap-1.5 h-9 px-4 cursor-pointer"
          >
            {submitting ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <CheckCircle2 size={14} />
            )}
            Tandai Lunas
          </Button>
          <Button
            onClick={() => setSelectedBillIds([])}
            variant="ghost"
            size="sm"
            className="rounded-full h-9 px-3 text-muted-foreground hover:text-foreground cursor-pointer"
          >
            Batal
          </Button>
        </div>
      )}
    </div>
  );
}
