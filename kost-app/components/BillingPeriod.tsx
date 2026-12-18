import { Download, RefreshCw } from "lucide-react";
import { MONTH_NAMES } from "@/lib/helpers";
import { Button } from "@/components/ui/button";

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
    <div className="period">
      <div className="period-tools">
        <div role="group" aria-label="Tahun">
          {[currentYear - 1, currentYear, currentYear + 1].map(y => (
            <button type="button" key={y} disabled={disabled} aria-pressed={year === String(y)}
              onClick={() => year !== String(y) && onYear(String(y))}>{y}</button>
          ))}
        </div>
      <Button size="icon" variant="ghost" disabled={loading || disabled} onClick={onRefresh} title="Muat ulang" aria-label="Muat ulang">
        <RefreshCw className={loading ? "animate-spin" : ""} />
      </Button>
      {onExport && <Button variant="outline" disabled={loading} onClick={onExport}><Download /> Ekspor CSV</Button>}
      </div>
      <div className="months" role="group" aria-label="Bulan">
        {allMonths && <button type="button" disabled={disabled} aria-pressed={month === "all"}
          onClick={() => month !== "all" && onMonth("all")}>Semua</button>}
        {Object.entries(MONTH_NAMES).map(([id, name]) => (
          <button type="button" key={id} disabled={disabled} aria-pressed={month === id}
            onClick={() => month !== id && onMonth(id)}>{name.slice(0, 3)}</button>
        ))}
      </div>
    </div>
  );
}
