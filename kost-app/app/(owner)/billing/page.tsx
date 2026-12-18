"use client";

import { memo, useCallback, useState, useEffect, useRef } from "react";
import { MeterRow, Bill } from "@/lib/types";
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
  Save, RefreshCw, ArrowRight, Loader2,
} from "lucide-react";
import { toast } from "sonner";

const currentYear = new Date().getFullYear();

interface Entry extends MeterRow {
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

  useEffect(() => {
    if (!loading && location.hash) {
      document.getElementById(location.hash.slice(1))?.scrollIntoView({ block: "center" });
    }
  }, [loading]);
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
      const rows: MeterRow[] = await read("/api/bills" + period + "&view=meter");
      if (!signal.aborted) setEntries(rows.map(row => ({
        ...row,
        start: String(row.bill?.meter_start ?? row.previous ?? ""),
        end: String(row.bill?.meter_end ?? ""),
      })));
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

  const update = useCallback((entry: Entry, field: "start" | "end", value: string) => {
    setEntries(rows => rows.map(row => row === entry ? { ...row, [field]: value } : row));
  }, []);

  const save = useCallback(async (rows: Entry[], roomId?: string) => {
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
      const byRoom = new Map(saved.map(b => [b.room_id, b]));
      setEntries(current => current.map(row => {
        const bill = byRoom.get(row.room.id);
        return bill ? { ...row, bill, start: String(bill.meter_start), end: String(bill.meter_end) } : row;
      }));
      if (saved.length === rows.length) toast.success(saved.length + " tagihan tersimpan");
      else toast.warning("Sebagian tagihan belum tersimpan. Periksa kembali.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Gagal menyimpan tagihan");
    } finally {
      setPendingSave(null);
    }
  }, [saving, month, year]);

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
        <p role="alert">Gagal memuat data. <Button variant="outline" onClick={reload}><RefreshCw />Coba lagi</Button></p> :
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
          {visible.map(entry => (
            <MeterCard key={entry.room.id} entry={entry} update={update} save={save}
              saving={saving} busy={pendingSave?.roomId === entry.room.id} />
          ))}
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

const MeterCard = memo(function MeterCard({ entry, update, save, saving, busy }: {
  entry: Entry;
  update: (entry: Entry, field: "start" | "end", value: string) => void;
  save: (rows: Entry[], roomId: string) => void;
  saving: boolean;
  busy: boolean;
}) {
  const { room, bill, previous, start, end } = entry;
  const { changed, locked, amount, error, usage } = preview(entry);
  return (
    <Card id={room.id}>
      <CardContent className="meter-row">
        <div className="meter-room">
          <div className="flex flex-wrap items-center gap-2">
            <strong>{room.room_name}</strong>
            {bill && <Badge variant="secondary">{locked ? bill.status === "paid" ? "Lunas" : "Kedaluwarsa" : changed ? "Diubah" : "Tersimpan"}</Badge>}
          </div>
          <p className="text-sm text-muted-foreground">{(bill ? bill.tenant_snapshot_name : room.active_tenant?.name) ?? "Tanpa penghuni"}</p>
          <p className="text-muted-foreground text-xs mt-1">
            Sewa {formatRupiah(room.base_price)} · Iuran {formatRupiah(room.monthly_fee)} · {formatRupiah(room.price_per_kwh)}/kWh
          </p>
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
        {!locked && changed && <Button variant="outline" size="sm" disabled={!changed || !!error || saving} onClick={() => save([entry], room.id)}>
          {busy ? (
            <Loader2 aria-label="Menyimpan" className="animate-spin" />
          ) : <><Save />{bill ? "Perbarui" : "Simpan"}</>}
        </Button>}
      </CardContent>
    </Card>
  );
});
