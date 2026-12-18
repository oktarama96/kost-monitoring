"use client";

import { useState, useEffect, useRef } from "react";
import { RoomWithActiveTenant, Bill } from "@/lib/types";
import { formatRupiah, calculateBillAmount } from "@/lib/helpers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
} from "@/components/ui/card";
import BillingPeriod from "@/components/BillingPeriod";
import { Badge } from "@/components/ui/badge";
import {
  Save, ArrowRight, Loader2,
} from "lucide-react";
import { toast } from "sonner";

const currentYear = new Date().getFullYear();

interface Entry {
  room: RoomWithActiveTenant;
  bill?: Bill;
  previous: number | null;
  start: string;
  end: string;
}

function preview({ room, bill, previous, start, end }: Entry) {
  const locked = bill?.status === "paid" || bill?.status === "expired";
  const changed = !locked && (end !== String(bill?.meter_end ?? "") ||
    (!bill && start !== "" && previous == null));
  const usage = !changed && bill ? Number(bill.kwh_used) : Number(end) - Number(start);
  const error = !changed ? "" :
    start === "" || Number(start) < 0 ? "Isi meter awal" :
    end === "" ? "Isi meter akhir" :
    usage < 0 ? "Meter akhir di bawah meter awal" : "";
  const amount = !changed ? bill?.total_amount : error ? undefined : calculateBillAmount(usage, {
    ...room, base_price: Number(room.base_price), monthly_fee: Number(room.monthly_fee),
  });
  return { locked, changed, error, usage, amount };
}

export default function BillingInputPage() {
  const [month, setMonth] = useState(String(new Date().getMonth() + 1));
  const [year, setYear] = useState(String(currentYear));
  const [entries, setEntries] = useState<Entry[]>([]);
  const [pendingOnly, setPendingOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [pendingSave, setPendingSave] = useState<{ roomId?: string } | null>(null);
  const saving = pendingSave !== null;
  const saveButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function read(url: string) {
      const response = await fetch(url, { signal });
      if (!response.ok) throw new Error();
      return response.json();
    }
    async function load() {
      const period = '?month=' + month + '&year=' + year;
      const [rooms, bills]: [RoomWithActiveTenant[], Bill[]] = await Promise.all([
        read("/api/rooms"), read("/api/bills" + period),
      ]);
      const rows = await Promise.all(rooms.map(async room => {
        const bill = bills.find(b => b.room_id === room.id);
        const { meter_end: previous } = await read("/api/rooms/" + room.id + "/last-meter" + period);
        return {
          room, bill, previous,
          start: String(bill?.meter_start ?? previous ?? ""),
          end: String(bill?.meter_end ?? ""),
        };
      }));
      if (!signal.aborted) setEntries(rows);
    }
    load().catch(() => {
      if (!signal.aborted) setFailed(true);
    }).finally(() => {
      if (!signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [month, year, retry]);

  const drafts = entries.filter(e => preview(e).changed);
  const incomplete = drafts.filter(e => preview(e).error);
  const total = drafts.reduce((sum, e) => sum + (preview(e).amount ?? 0), 0);
  const pending = entries.filter(e => !e.bill);
  const visible = pendingOnly ? entries.filter(e => !e.bill || preview(e).changed) : entries;

  function reload() {
    if (drafts.length && !window.confirm("Buang perubahan yang belum disimpan?")) return false;
    setEntries([]);
    setFailed(false);
    setLoading(true);
    setRetry(n => n + 1);
    return true;
  }

  function update(entry: Entry, field: "start" | "end", value: string) {
    setEntries(rows => rows.map(row => row === entry ? { ...row, [field]: value } : row));
  }

  async function save(rows: Entry[], roomId?: string) {
    if (saving || !rows.length) return;
    const invalid = rows.find(e => preview(e).error);
    if (invalid) {
      const field = !invalid.start || Number(invalid.start) < 0 ? "start" : "end";
      document.getElementById(field + invalid.room.id)?.focus();
      toast.error(invalid.room.room_name + " · " + preview(invalid).error);
      return;
    }
    setPendingSave({ roomId });
    try {
      const response = await fetch("/api/bills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          month: Number(month), year: Number(year),
          entries: rows.map(e => ({
            room_id: e.room.id, meter_end: Number(e.end),
            meter_start_override: Number(e.start),
          })),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      const saved: Bill[] = [...result.created, ...result.updated];
      setEntries(current => current.map(row => {
        const bill = saved.find(b => b.room_id === row.room.id);
        return bill ? { ...row, bill, start: String(bill.meter_start), end: String(bill.meter_end) } : row;
      }));
      if (saved.length === rows.length) toast.success(saved.length + " tagihan tersimpan");
      else toast.warning("Sebagian tagihan belum tersimpan. Periksa kembali.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Gagal menyimpan tagihan");
    } finally {
      setPendingSave(null);
    }
  }

  return (
    <div className="page-stack billing-page">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Input Tagihan</h1>
          <p className="text-sm text-muted-foreground">Isi meter akhir. Tekan Enter untuk lanjut ke kolom berikutnya.</p>
        </div>
      </div>
      <BillingPeriod
        month={month} year={year} loading={loading} disabled={saving}
        onMonth={v => { if (reload()) setMonth(v); }}
        onYear={v => { if (reload()) setYear(v); }}
        onRefresh={reload}
      />
      {loading ? <p role="status">Memuat kamar…</p> : failed ?
        <p role="alert">Gagal memuat data. <Button variant="outline" onClick={reload}>Coba lagi</Button></p> :
        !entries.length ? <a className="text-primary underline" href="/rooms">Tambahkan kamar pertama</a> : <>
        <div className="meter-filters">
          <Button variant={pendingOnly ? "outline" : "default"} aria-pressed={!pendingOnly} onClick={() => setPendingOnly(false)}>Semua ({entries.length})</Button>
          <Button variant={pendingOnly ? "default" : "outline"} aria-pressed={pendingOnly} onClick={() => setPendingOnly(true)}>Belum ditagih ({pending.length})</Button>
          <span className="text-sm text-muted-foreground sm:ml-auto">{entries.length - pending.length} dari {entries.length} kamar tercatat</span>
        </div>
        {!visible.length && <p>Semua kamar sudah tercatat untuk periode ini.</p>}
        <div className="meter-list" onKeyDown={event => {
          if (event.key !== "Enter" || !(event.target instanceof HTMLInputElement)) return;
          event.preventDefault();
          const inputs = Array.from(event.currentTarget.querySelectorAll<HTMLInputElement>("input:enabled"));
          const next = inputs[inputs.indexOf(event.target) + 1];
          if (next) { next.focus(); next.select(); }
          else saveButton.current?.focus();
        }}>
          {visible.map(entry => {
            const { room, bill, previous, start, end } = entry;
            const { changed, locked, amount, error, usage } = preview(entry);
            return (
              <Card key={room.id}>
                <CardContent className="meter-row">
                  <div className="meter-room">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong>{room.room_name}</strong>
                      {bill && <Badge variant="secondary">{locked ? bill.status === "paid" ? "Lunas" : "Kedaluwarsa" : changed ? "Diubah" : "Tersimpan"}</Badge>}
                    </div>
                    <p className="text-sm text-muted-foreground">{(bill ? bill.tenant_snapshot_name : room.active_tenant?.name) ?? "Tanpa penghuni"}</p>
                    <details className="text-sm text-muted-foreground mt-1">
                      <summary className="cursor-pointer">Tarif saat ini</summary>
                      Sewa {formatRupiah(room.base_price)} · Iuran {formatRupiah(room.monthly_fee)} · {formatRupiah(room.price_per_kwh)}/kWh
                    </details>
                  </div>
                  {(["start", "end"] as const).map(field => {
                    const initial = field === "start";
                    const fixed = initial && (previous != null || !!bill);
                    return <div key={field} className="min-w-0 space-y-2">
                      <Label htmlFor={field + room.id} className="text-sm">{initial ? "Meter awal" : "Meter akhir"}</Label>
                      <Input id={field + room.id} type="number" inputMode="decimal" min={0} step="any"
                        className="text-right scroll-my-36 disabled:opacity-80" placeholder={initial ? "Isi awal" : "kWh"}
                        disabled={saving || locked || fixed} value={initial ? start : end}
                        aria-invalid={!!error && (initial === (!start || Number(start) < 0))}
                        onChange={e => update(entry, field, e.target.value)} />
                    </div>;
                  })}
                  <div className="meter-total">
                    {error ? <span className="text-sm text-destructive">{error}</span> : amount != null ?
                      <><p className="text-sm text-muted-foreground">{usage} kWh</p><strong>{formatRupiah(amount)}</strong></> :
                      <span className="text-sm text-muted-foreground">Belum diisi</span>}
                  </div>
                  {!locked && <Button variant="outline" size="sm" disabled={!changed || !!error || saving} onClick={() => save([entry], room.id)}>
                    {pendingSave?.roomId === room.id ? (
                      <Loader2 aria-label="Menyimpan" className="animate-spin" />
                    ) : bill ? "Perbarui" : "Simpan"}
                  </Button>}
                </CardContent>
              </Card>
            );
          })}
        </div>
        {drafts.length > 0 && <div className="billing-actions bg-sidebar text-sidebar-foreground">
          <div aria-live="polite">
            <p className="text-sm">{incomplete.length ? incomplete.length + " kamar perlu diperiksa" : "Total tagihan yang diedit"}</p>
            <strong>{formatRupiah(total)}</strong>
          </div>
          <Button ref={saveButton} disabled={saving} onClick={() => save(drafts)}>
            {saving && !pendingSave.roomId ? (
              <><Loader2 className="animate-spin" /> Menyimpan...</>
            ) : incomplete.length ? (
              <><ArrowRight /> Periksa input</>
            ) : (
              <><Save /> Simpan semua ({drafts.length})</>
            )}
          </Button>
        </div>}
      </>}
    </div>
  );
}
