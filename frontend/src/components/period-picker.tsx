import { CalendarRange, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";

import { addMonths, compareMonths, formatMonth } from "@/lib/date";
import { cn } from "@/lib/labels";
import type { MonthKey, MonthView, Program } from "@/lib/types";

import { ProgramTabs, useSearchWith } from "./domain";
import { Button } from "./ui";

const shortMonth = new Intl.DateTimeFormat("id-ID", { month: "short", timeZone: "UTC" });
const monthName = (m: MonthKey) => shortMonth.format(new Date(`${m}-01T00:00:00Z`));

/** "Des 2026" or "Okt – Des 2026" / "Nov 2025 – Feb 2026". */
export function periodLabel(from: MonthKey, to: MonthKey): string {
  const year = (m: MonthKey) => m.slice(0, 4);
  if (from === to) return `${monthName(to)} ${year(to)}`;
  return year(from) === year(to)
    ? `${monthName(from)} – ${monthName(to)} ${year(to)}`
    : `${monthName(from)} ${year(from)} – ${monthName(to)} ${year(to)}`;
}

const MAX_MONTHS = 12;
/** w-72, in px. */
const POPOVER_WIDTH = 288;

/**
 * One month or a range of up to 12 months, kept in the URL (?month= or ?from=&to=). Tap one month for a single
 * month, or a first and a last month for a range; presets cover the usual "last 3 / 6 months".
 */
export function PeriodPicker({
  from,
  to,
  minMonth,
  maxMonth,
}: {
  from: MonthKey;
  to: MonthKey;
  minMonth: MonthKey;
  maxMonth: MonthKey;
}) {
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState<MonthKey>(from);
  const [end, setEnd] = useState<MonthKey | null>(to);
  const [year, setYear] = useState(Number(to.slice(0, 4)));
  // Opens right-aligned to the button; left-aligned when the button sits near the left edge (a wrapped header).
  const [alignLeft, setAlignLeft] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const searchWith = useSearchWith();

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) =>
      !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const toggle = () => {
    const rect = ref.current?.getBoundingClientRect();
    setAlignLeft(!!rect && rect.right < POPOVER_WIDTH + 8);
    setStart(from);
    setEnd(to);
    setYear(Number(to.slice(0, 4)));
    setOpen((v) => !v);
  };

  const apply = (a: MonthKey, b: MonthKey) => {
    const [first, last] = compareMonths(a, b) <= 0 ? [a, b] : [b, a];
    setOpen(false);
    navigate(
      first === last
        ? searchWith({ month: last, from: undefined, to: undefined, page: undefined })
        : searchWith({ month: undefined, from: first, to: last, page: undefined }),
    );
  };

  const pick = (m: MonthKey) => {
    if (end !== null) {
      setStart(m);
      setEnd(null);
      return;
    }
    setEnd(m);
  };

  const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
  const lo = end === null ? start : compareMonths(start, end) <= 0 ? start : end;
  const hi = end === null ? start : compareMonths(start, end) <= 0 ? end : start;
  const tooLong = end !== null && compareMonths(addMonths(lo, MAX_MONTHS - 1), hi) < 0;
  const minYear = Number(minMonth.slice(0, 4));
  const maxYear = Number(maxMonth.slice(0, 4));
  const preset = (n: number) => {
    let first = addMonths(maxMonth, -(n - 1));
    if (compareMonths(first, minMonth) < 0) first = minMonth;
    return first;
  };

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={toggle}
        className="card flex h-10 items-center gap-2 px-3 text-sm font-semibold tabular-nums transition-colors hover:bg-surface-2"
      >
        <CalendarRange className="size-4 text-primary" aria-hidden />
        <span className="sr-only">Periode: </span>
        {periodLabel(from, to)}
        <ChevronDown className="size-4 text-muted" aria-hidden />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Pilih periode"
          className={cn(
            "animate-fade-up absolute top-full z-40 mt-2 w-72 rounded-2xl border bg-surface p-3 shadow-xl",
            alignLeft ? "left-0" : "right-0",
          )}
        >
          <div className="mb-3 flex flex-wrap gap-1.5">
            {[
              { label: "Bulan ini", n: 1 },
              { label: "3 bulan", n: 3 },
              { label: "6 bulan", n: 6 },
            ].map(({ label, n }) => (
              <button
                key={label}
                type="button"
                onClick={() => apply(preset(n), maxMonth)}
                className="h-8 rounded-full bg-surface-2 px-3 text-xs font-medium hover:bg-primary-soft hover:text-primary-soft-fg"
              >
                {label}
              </button>
            ))}
          </div>

          <div className="mb-2 flex items-center justify-between">
            <button
              type="button"
              aria-label="Tahun sebelumnya"
              disabled={year <= minYear}
              onClick={() => setYear((y) => y - 1)}
              className="flex size-8 items-center justify-center rounded-lg text-muted hover:bg-surface-2 disabled:opacity-30"
            >
              <ChevronLeft className="size-4" />
            </button>
            <span className="text-sm font-semibold tabular-nums">{year}</span>
            <button
              type="button"
              aria-label="Tahun berikutnya"
              disabled={year >= maxYear}
              onClick={() => setYear((y) => y + 1)}
              className="flex size-8 items-center justify-center rounded-lg text-muted hover:bg-surface-2 disabled:opacity-30"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>

          <div className="grid grid-cols-4 gap-1" role="group" aria-label={`Bulan ${year}`}>
            {months.map((m) => {
              const disabled = compareMonths(m, minMonth) < 0 || compareMonths(m, maxMonth) > 0;
              const edge = m === lo || m === hi;
              const inside = compareMonths(m, lo) > 0 && compareMonths(m, hi) < 0;
              return (
                <button
                  key={m}
                  type="button"
                  disabled={disabled}
                  aria-pressed={edge || inside}
                  aria-label={formatMonth(m)}
                  onClick={() => pick(m)}
                  className={cn(
                    "h-9 rounded-lg text-sm font-medium transition-colors disabled:opacity-30",
                    edge
                      ? "bg-primary text-primary-fg"
                      : inside
                        ? "bg-primary-soft text-primary-soft-fg"
                        : "hover:bg-surface-2",
                  )}
                >
                  {monthName(m)}
                </button>
              );
            })}
          </div>

          <p className={cn("mt-3 text-xs", tooLong ? "font-medium text-danger" : "text-muted")}>
            {tooLong
              ? `Maksimal ${MAX_MONTHS} bulan.`
              : end === null
                ? "Pilih bulan terakhir, atau terapkan untuk satu bulan."
                : `Terpilih: ${periodLabel(lo, hi)}`}
          </p>
          <div className="mt-3 flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
              Batal
            </Button>
            <Button size="sm" disabled={tooLong} onClick={() => apply(lo, hi)}>
              Terapkan
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Compact page header for period pages: title and period picker on one row, program tabs below. No subtitle —
 * the program shows in the tabs and the period in the picker.
 */
export function PeriodHeader({
  title,
  period,
  view,
  programs,
  selected,
}: {
  title: string;
  period: { from: MonthKey; to: MonthKey };
  view: MonthView;
  programs: Program[];
  selected: string;
}) {
  return (
    <header className="mb-4 space-y-3 [&>nav]:mb-0">
      <div className="flex items-center justify-between gap-3">
        <h1 className="truncate text-xl font-semibold tracking-tight md:text-2xl">{title}</h1>
        <PeriodPicker
          from={period.from}
          to={period.to}
          minMonth={view.minMonth}
          maxMonth={view.maxMonth}
        />
      </div>
      <ProgramTabs programs={programs} selected={selected} />
    </header>
  );
}
