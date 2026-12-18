import { Download, RefreshCw } from "lucide-react";
import { MONTH_NAMES } from "@/lib/helpers";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

interface BillingPeriodProps {
  month: string;
  year: string;
  onMonth: (value: string) => void;
  onYear: (value: string) => void;
  onRefresh: () => void;
  onExport?: () => void;
  allMonths?: boolean;
  loading: boolean;
  disabled?: boolean;
}

export default function BillingPeriod({
  month, year, onMonth, onYear, onRefresh, onExport, allMonths, loading, disabled,
}: BillingPeriodProps) {
  const currentYear = new Date().getFullYear();
  return (
    <div className="billing-period">
      <div>
        <Label htmlFor="billing-month">Bulan</Label>
        <Select value={month} disabled={disabled} onValueChange={v => { if (v && v !== month) onMonth(v); }}>
          <SelectTrigger id="billing-month"><SelectValue>{month === "all" ? "Semua bulan" : MONTH_NAMES[Number(month)]}</SelectValue></SelectTrigger>
          <SelectContent>
            {allMonths && <SelectItem value="all">Semua bulan</SelectItem>}
            {Object.entries(MONTH_NAMES).map(([id, name]) => (
              <SelectItem key={id} value={id}>{name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div>
        <Label htmlFor="billing-year">Tahun</Label>
        <Select value={year} disabled={disabled} onValueChange={v => { if (v && v !== year) onYear(v); }}>
          <SelectTrigger id="billing-year"><SelectValue>{year}</SelectValue></SelectTrigger>
          <SelectContent>
            {[currentYear - 1, currentYear, currentYear + 1].map(y => (
              <SelectItem key={y} value={String(y)}>{y}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <Button variant="outline" disabled={loading || disabled} onClick={onRefresh} title="Muat ulang" aria-label="Muat ulang">
        <RefreshCw className={loading ? "animate-spin" : ""} /><span>Muat ulang</span>
      </Button>
      {onExport && <Button variant="outline" disabled={loading} onClick={onExport}><Download /> Ekspor CSV</Button>}
    </div>
  );
}
