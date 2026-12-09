import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ArrowDown,
  BarChart3,
  BookOpen,
  CalendarClock,
  CalendarDays,
  CalendarOff,
  CheckCircle2,
  House,
  Lock,
  Send,
  Sparkles,
  User as UserIcon,
  Users,
} from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router";

import { QueryError, StatusBadge } from "@/components/domain";
import { PageSkeleton } from "@/components/shell";
import { toast } from "@/components/toast";
import { Button, EmptyState, LinkButton, PageHeader } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { formatDateWithWeekday, formatTime } from "@/lib/date";
import { cn, scheduleLabel } from "@/lib/labels";
import { invalidateAll } from "@/lib/queries";
import {
  SURAHS,
  TOTAL_AYAHS,
  ayahAt,
  ayahIndex,
  formatJuzRange,
  formatReading,
  getSurah,
  isValidAyah,
  juzEnd,
  readingLength,
  type AyahRef,
} from "@/lib/quran";
import type { Activity, ActivityStatus, Program, ReportResponse } from "@/lib/types";

const NOTES_MAX = 500;

export default function ReportPage() {
  const { slug = "" } = useParams();
  const query = useQuery({
    queryKey: ["report", slug],
    queryFn: () => api.get<ReportResponse>(`/api/report/${encodeURIComponent(slug)}`),
    placeholderData: undefined,
  });

  if (query.isPending)
    return (
      <div className="mx-auto max-w-lg">
        <PageSkeleton blocks={2} />
      </div>
    );
  if (query.isError) {
    if (query.error instanceof ApiError && query.error.status === 404) {
      return (
        <EmptyState
          icon={CalendarOff}
          title="Program tidak ditemukan"
          description="Program ini tidak ada atau alamatnya sudah berubah."
          action={
            <LinkButton to="/dashboard/report" variant="secondary">
              Pilih program
            </LinkButton>
          }
          className="mt-6"
        />
      );
    }
    return <QueryError error={query.error} onRetry={() => query.refetch()} />;
  }

  const r = query.data;
  const isTadarus = r.program.kind === "TADARUS";

  return (
    <div className="mx-auto max-w-lg">
      <PageHeader
        title={isTadarus ? r.program.name : `Laporan ${r.program.name}`}
        description={
          <span className="inline-flex items-center gap-1.5">
            <CalendarDays className="size-4" aria-hidden />
            {formatDateWithWeekday(r.today)}
          </span>
        }
      />

      {r.activity ? (
        <Submitted program={r.program} activity={r.activity} />
      ) : r.state === "OFF_SCHEDULE" ? (
        <EmptyState
          icon={CalendarClock}
          title={isTadarus ? "Hari ini tidak ada jadwal tadarus" : "Hari ini tidak ada jadwal"}
          description={
            <>
              Jadwal {r.program.name}:{" "}
              <span className="font-medium text-text">{scheduleLabel(r.program.scheduleDays)}</span>
              .
              {r.nextDay && (
                <>
                  {" "}
                  Sesi berikutnya{" "}
                  <span className="font-medium text-text">{formatDateWithWeekday(r.nextDay)}</span>.
                </>
              )}
            </>
          }
          action={
            <LinkButton to="/dashboard" variant="secondary">
              Kembali ke Beranda
            </LinkButton>
          }
        />
      ) : r.state === "CLOSED" ? (
        <EmptyState
          icon={CalendarOff}
          title="Program tidak menerima laporan"
          description={
            r.program.active
              ? "Hari ini berada di luar periode program."
              : "Program ini sudah dinonaktifkan oleh pengurus."
          }
          action={
            <LinkButton to="/dashboard" variant="secondary">
              Kembali ke Beranda
            </LinkButton>
          }
        />
      ) : (
        <div className="card p-5 sm:p-6">
          <p className="mb-5 flex items-center gap-2 rounded-xl bg-surface-2 px-3 py-2 text-xs text-muted">
            <Lock className="size-3.5 shrink-0" aria-hidden />
            Tanggal laporan otomatis hari ini dan tidak dapat diubah.
          </p>
          {isTadarus ? (
            <TadarusForm
              programId={r.program.id}
              start={r.start}
              continuedFrom={
                r.last
                  ? `${formatDateWithWeekday(r.last.date)} · ${formatReading(r.last.reading)}`
                  : undefined
              }
            />
          ) : (
            <ShalatForm programId={r.program.id} />
          )}
        </div>
      )}
    </div>
  );
}

// ─── Submit plumbing ───────────────────────────────────────────────────────

type SubmitBody = {
  programId: string;
  status?: ActivityStatus;
  notes?: string;
  surahFrom?: number;
  ayahFrom?: number;
  surahTo?: number;
  ayahTo?: number;
};

function useSubmit(
  onFieldErrors: (errors: Record<string, string>) => void,
  success: { title: string; description: string },
) {
  const navigate = useNavigate();
  return useMutation({
    mutationFn: (body: SubmitBody) =>
      api.post<{ message: string; activity: Activity }>("/api/activities", body),
    onSuccess: () => {
      toast.success(success.title, success.description);
      void invalidateAll();
    },
    onError: (error) => {
      if (!(error instanceof ApiError))
        return toast.error("Laporan gagal disimpan. Silakan coba lagi.");
      if (error.code === "ALREADY_SUBMITTED" || error.code === "PROGRAM_CLOSED") {
        toast.info(error.message);
        void invalidateAll();
      } else if (error.isAuth) {
        toast.error(error.message);
        navigate("/login");
      } else {
        onFieldErrors(error.fieldErrors);
        toast.error(error.message);
      }
    },
  });
}

function NotesField({
  value,
  onChange,
  error,
  disabled,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  error?: string;
  disabled?: boolean;
  placeholder: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(value.length > 0);
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-sm font-medium text-primary hover:underline"
      >
        + Tambah catatan (opsional)
      </button>
    );
  }
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        Catatan <span className="font-normal text-muted">(opsional)</span>
      </label>
      <textarea
        id={id}
        autoFocus
        rows={2}
        maxLength={NOTES_MAX}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-invalid={Boolean(error) || undefined}
        className="field-input h-auto resize-none py-2.5"
      />
      <p className={cn("text-right text-xs tabular-nums", error ? "text-danger" : "text-muted")}>
        {error ?? `${value.length}/${NOTES_MAX}`}
      </p>
    </div>
  );
}

// ─── Shalat ────────────────────────────────────────────────────────────────

const SHALAT_OPTIONS: Array<{
  value: "JAMAAH" | "SENDIRI";
  label: string;
  hint: string;
  icon: typeof Users;
}> = [
  {
    value: "JAMAAH",
    label: "Berjamaah",
    hint: "Di masjid atau musala bersama jamaah",
    icon: Users,
  },
  { value: "SENDIRI", label: "Sendiri", hint: "Shalat sendiri (munfarid)", icon: UserIcon },
];

function ShalatForm({ programId }: { programId: string }) {
  const [status, setStatus] = useState<"JAMAAH" | "SENDIRI" | null>(null);
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const submit = useSubmit(setErrors, {
    title: "Laporan tersimpan",
    description: "Jazakallahu khairan, semoga istiqamah.",
  });

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!status) return setErrors({ status: "Pilih salah satu: Berjamaah atau Sendiri" });
    setErrors({});
    submit.mutate({ programId, status, notes: notes.trim() || undefined });
  };

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      <fieldset disabled={submit.isPending}>
        <legend className="mb-3 text-sm font-semibold">
          Bagaimana Anda shalat Subuh hari ini?
        </legend>
        <div className="grid grid-cols-2 gap-3" role="radiogroup">
          {SHALAT_OPTIONS.map(({ value, label, hint, icon: Icon }) => {
            const checked = status === value;
            return (
              <label
                key={value}
                className={cn(
                  "relative flex cursor-pointer flex-col gap-3 rounded-2xl border-2 p-4 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                  checked
                    ? value === "JAMAAH"
                      ? "border-primary bg-primary-soft/60"
                      : "border-sendiri bg-warning-soft"
                    : "border-border hover:border-border-strong",
                )}
              >
                <input
                  type="radio"
                  name="status"
                  value={value}
                  checked={checked}
                  onChange={() => {
                    setStatus(value);
                    setErrors((e) => ({ ...e, status: "" }));
                  }}
                  className="sr-only"
                />
                <span
                  className={cn(
                    "flex size-11 items-center justify-center rounded-xl",
                    checked
                      ? value === "JAMAAH"
                        ? "bg-primary text-primary-fg"
                        : "bg-sendiri text-[oklch(0.25_0.05_60)]"
                      : "bg-surface-2 text-muted",
                  )}
                >
                  <Icon className="size-5" aria-hidden />
                </span>
                <span>
                  <span className="block font-semibold">{label}</span>
                  <span className="mt-0.5 block text-xs text-pretty text-muted">{hint}</span>
                </span>
                {checked && (
                  <CheckCircle2
                    className="absolute top-3 right-3 size-5 text-primary"
                    aria-hidden
                  />
                )}
              </label>
            );
          })}
        </div>
        {errors.status && (
          <p role="alert" className="mt-2 text-xs font-medium text-danger">
            {errors.status}
          </p>
        )}
      </fieldset>

      <NotesField
        value={notes}
        onChange={setNotes}
        error={errors.notes || undefined}
        disabled={submit.isPending}
        placeholder="Contoh: shalat di masjid kampus"
      />

      <Button
        type="submit"
        size="lg"
        className="w-full"
        loading={submit.isPending}
        disabled={!status}
      >
        {!submit.isPending && <Send aria-hidden />}
        {submit.isPending ? "Mengirim…" : "Kirim Laporan"}
      </Button>
    </form>
  );
}

// ─── Tadarus ───────────────────────────────────────────────────────────────

function SurahSelect({
  id,
  value,
  onChange,
  invalid,
  disabled,
}: {
  id: string;
  value: number;
  onChange: (n: number) => void;
  invalid?: boolean;
  disabled?: boolean;
}) {
  return (
    <select
      id={id}
      value={value || ""}
      disabled={disabled}
      aria-invalid={invalid || undefined}
      onChange={(e) => onChange(Number(e.target.value))}
      className="field-input appearance-none bg-[length:1rem] bg-[right_0.75rem_center] bg-no-repeat pr-9"
      style={{
        backgroundImage:
          "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23888' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")",
      }}
    >
      <option value="" disabled>
        Pilih surah
      </option>
      {SURAHS.map((s) => (
        <option key={s.number} value={s.number}>
          {s.number}. {s.name} ({s.ayahs} ayat)
        </option>
      ))}
    </select>
  );
}

function AyahInput({
  id,
  value,
  max,
  onChange,
  invalid,
  disabled,
}: {
  id: string;
  value: number | "";
  max?: number;
  onChange: (v: number | "") => void;
  invalid?: boolean;
  disabled?: boolean;
}) {
  return (
    <input
      id={id}
      type="number"
      inputMode="numeric"
      min={1}
      max={max}
      placeholder="…"
      value={value}
      disabled={disabled}
      aria-invalid={invalid || undefined}
      onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))}
      className="field-input text-center tabular-nums"
    />
  );
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-3 rounded-2xl border bg-surface-2/40 p-4">
      <legend className="sr-only">{title}</legend>
      <p className="flex items-center gap-2 text-sm font-semibold" aria-hidden>
        <span className="flex size-6 items-center justify-center rounded-full bg-primary text-xs text-primary-fg">
          {n}
        </span>
        {title}
      </p>
      {children}
    </fieldset>
  );
}

function TadarusForm({
  programId,
  start,
  continuedFrom,
}: {
  programId: string;
  start: AyahRef;
  continuedFrom?: string;
}) {
  const [surahFrom, setSurahFrom] = useState(start.surah);
  const [ayahFrom, setAyahFrom] = useState<number | "">(start.ayah);
  const [surahTo, setSurahTo] = useState(start.surah);
  const [ayahTo, setAyahTo] = useState<number | "">("");
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const submit = useSubmit(setErrors, {
    title: "Bacaan tersimpan",
    description: "Barakallahu fiik, semoga menjadi syafaat di akhirat.",
  });
  const busy = submit.isPending;

  const from = { surah: surahFrom, ayah: Number(ayahFrom) };
  const to = { surah: surahTo, ayah: Number(ayahTo) };
  const fromValid = ayahFrom !== "" && isValidAyah(from);
  const toValid = ayahTo !== "" && isValidAyah(to);
  const reading =
    fromValid && toValid ? { surahFrom, ayahFrom: from.ayah, surahTo, ayahTo: to.ayah } : null;
  const total = reading ? readingLength(reading) : 0;

  const setTo = (ref: AyahRef) => {
    setSurahTo(ref.surah);
    setAyahTo(ref.ayah);
    setErrors({});
  };
  const quickPicks: Array<{ label: string; target: AyahRef }> = fromValid
    ? [
        { label: "+10 ayat", target: ayahAt(Math.min(ayahIndex(from) + 9, TOTAL_AYAHS)) },
        { label: "Akhir surah", target: { surah: surahFrom, ayah: getSurah(surahFrom)!.ayahs } },
        { label: "Akhir juz", target: juzEnd(from) },
      ]
    : [];

  /** Client-side check mirrors the server so most mistakes show before sending. */
  const validate = (): Record<string, string> => {
    const e: Record<string, string> = {};
    const check = (surah: number, ayah: number | "", field: string) => {
      const s = getSurah(surah);
      if (ayah === "") e[field] = "Isi nomor ayat";
      else if (ayah < 1) e[field] = "Minimal ayat 1";
      else if (s && ayah > s.ayahs) e[field] = `${s.name} hanya ${s.ayahs} ayat`;
    };
    check(surahFrom, ayahFrom, "ayahFrom");
    check(surahTo, ayahTo, "ayahTo");
    if (!e.ayahFrom && !e.ayahTo && reading && ayahIndex(to) < ayahIndex(from))
      e.ayahTo = "Akhir bacaan tidak boleh sebelum awal bacaan";
    if (notes.length > NOTES_MAX) e.notes = `Catatan maksimal ${NOTES_MAX} karakter`;
    return e;
  };

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    submit.mutate({
      programId,
      surahFrom,
      ayahFrom: from.ayah,
      surahTo,
      ayahTo: to.ayah,
      notes: notes.trim() || undefined,
    });
  };

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {continuedFrom && (
        <div className="flex items-start gap-3 rounded-xl bg-primary-soft/60 px-4 py-3 text-sm">
          <Sparkles className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
          <p className="text-pretty">
            <span className="font-medium">Melanjutkan bacaan terakhir.</span>{" "}
            <span className="text-muted">{continuedFrom}</span>
          </p>
        </div>
      )}

      <Step n={1} title="Mulai dari">
        <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-3">
          <div className="grid gap-1">
            <label htmlFor="surah-from" className="text-xs text-muted">
              Surah
            </label>
            <SurahSelect
              id="surah-from"
              value={surahFrom}
              disabled={busy}
              onChange={(n) => {
                setSurahFrom(n);
                setAyahFrom(1);
                if (surahTo < n) setSurahTo(n);
              }}
            />
          </div>
          <div className="grid gap-1">
            <label htmlFor="ayah-from" className="text-xs text-muted">
              Ayat
            </label>
            <AyahInput
              id="ayah-from"
              value={ayahFrom}
              max={getSurah(surahFrom)?.ayahs}
              invalid={Boolean(errors.ayahFrom)}
              disabled={busy}
              onChange={setAyahFrom}
            />
          </div>
        </div>
        {errors.ayahFrom && (
          <p role="alert" className="text-xs font-medium text-danger">
            {errors.ayahFrom}
          </p>
        )}
      </Step>

      <div className="-my-2 flex justify-center" aria-hidden>
        <span className="flex size-8 items-center justify-center rounded-full border bg-surface text-muted">
          <ArrowDown className="size-4" />
        </span>
      </div>

      <Step n={2} title="Sampai">
        <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-3">
          <div className="grid gap-1">
            <label htmlFor="surah-to" className="text-xs text-muted">
              Surah
            </label>
            <SurahSelect id="surah-to" value={surahTo} disabled={busy} onChange={setSurahTo} />
          </div>
          <div className="grid gap-1">
            <label htmlFor="ayah-to" className="text-xs text-muted">
              Ayat
            </label>
            <AyahInput
              id="ayah-to"
              value={ayahTo}
              max={getSurah(surahTo)?.ayahs}
              invalid={Boolean(errors.ayahTo)}
              disabled={busy}
              onChange={setAyahTo}
            />
          </div>
        </div>
        {errors.ayahTo && (
          <p role="alert" className="text-xs font-medium text-danger">
            {errors.ayahTo}
          </p>
        )}
        {quickPicks.length > 0 && (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Isi cepat akhir bacaan">
            {quickPicks.map(({ label, target }) => (
              <button
                key={label}
                type="button"
                disabled={busy}
                onClick={() => setTo(target)}
                className="h-8 rounded-full border bg-surface px-3 text-xs font-medium text-muted transition-colors hover:border-primary/50 hover:text-text"
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </Step>

      <div
        aria-live="polite"
        className={cn(
          "flex items-center gap-4 rounded-2xl px-4 py-3.5 transition-colors",
          total > 0 ? "bg-primary text-primary-fg" : "bg-surface-2 text-muted",
        )}
      >
        <BookOpen className="size-5 shrink-0" aria-hidden />
        {reading && total > 0 ? (
          <p className="min-w-0">
            <span className="block text-lg font-semibold tabular-nums">
              {total.toLocaleString("id-ID")} ayat
            </span>
            <span className="text-xs opacity-80">{formatJuzRange(reading)}</span>
          </p>
        ) : (
          <p className="text-sm">Isi awal dan akhir bacaan untuk melihat jumlah ayat.</p>
        )}
      </div>

      <NotesField
        value={notes}
        onChange={setNotes}
        error={errors.notes}
        disabled={busy}
        placeholder="Contoh: tadarus bersama di musala asrama"
      />

      <Button type="submit" size="lg" className="w-full" loading={busy}>
        {!busy && <Send aria-hidden />}
        {busy ? "Menyimpan…" : "Simpan Bacaan"}
      </Button>
    </form>
  );
}

// ─── Submitted ─────────────────────────────────────────────────────────────

function Submitted({ program, activity }: { program: Program; activity: Activity }) {
  return (
    <div className="animate-fade-up">
      <div className="card flex flex-col items-center p-6 text-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-primary-soft text-primary">
          <CheckCircle2 className="size-7" aria-hidden />
        </span>
        <h2 className="mt-4 text-lg font-semibold">
          {program.kind === "TADARUS"
            ? "Bacaan hari ini sudah tersimpan"
            : "Anda sudah mengisi laporan hari ini"}
        </h2>
        <p className="mt-1 text-sm text-muted">Pukul {formatTime(activity.createdAt)} WIB</p>
        <div className="mt-4">
          <StatusBadge state={activity.status} />
        </div>
        {activity.reading && (
          <p className="mt-4 rounded-xl bg-surface-2 px-4 py-2.5 text-sm">
            <span className="font-medium">{formatReading(activity.reading)}</span>
            <span className="text-muted">
              {" "}
              · {readingLength(activity.reading)} ayat · {formatJuzRange(activity.reading)}
            </span>
          </p>
        )}
        {activity.notes && (
          <p className="mt-3 text-sm text-pretty text-muted">&ldquo;{activity.notes}&rdquo;</p>
        )}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <LinkButton to="/dashboard" variant="secondary" size="lg">
          <House aria-hidden />
          Beranda
        </LinkButton>
        <LinkButton to={`/dashboard/stats?program=${program.slug}`} variant="secondary" size="lg">
          <BarChart3 aria-hidden />
          Statistik
        </LinkButton>
      </div>
    </div>
  );
}
