/** Personal habits ("Habit Pribadi"): the home section, the one-tap check, and the add/edit sheet. */
import { useMutation, useQuery } from "@tanstack/react-query";
import { Check, Flame, Plus, Settings2, Sparkles } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Link } from "react-router";

import { ApiError, api } from "@/lib/api";
import {
  EMPTY_HABIT,
  HABIT_COLORS,
  HABIT_ICONS,
  HABIT_TEMPLATES,
  habitColor,
  habitIcon,
  haptic,
} from "@/lib/habits";
import { WEEKDAYS, cn, scheduleLabel } from "@/lib/labels";
import { queryClient } from "@/lib/queries";
import type { DateKey, HabitInput, HabitItem, HabitsResponse, Program } from "@/lib/types";

import { toast } from "./toast";
import { Button, Dialog, Field, Skeleton } from "./ui";

// ─── Data ──────────────────────────────────────────────────────────────────

export const HABITS_KEY = ["habits"] as const;

export function useHabits() {
  return useQuery({
    queryKey: HABITS_KEY,
    queryFn: () => api.get<HabitsResponse>("/api/me/habits"),
  });
}

/** Statistics/history pages may show a habit: refresh them, and the list itself, after any change. */
export function refreshHabits() {
  void queryClient.invalidateQueries({ queryKey: HABITS_KEY });
  void queryClient.invalidateQueries({ queryKey: ["overview"] });
}

type Toggle = { id: string; date: DateKey; done: boolean };

/** One tap = one tick: applied to the list at once (optimistic), rolled back if the server refuses. */
export function useToggleHabit() {
  return useMutation({
    mutationFn: ({ id, date, done }: Toggle) =>
      done
        ? api.put(`/api/me/habits/${id}/days/${date}`, {})
        : api.delete(`/api/me/habits/${id}/days/${date}`),
    onMutate: async ({ id, date, done }) => {
      await queryClient.cancelQueries({ queryKey: HABITS_KEY });
      const previous = queryClient.getQueryData<HabitsResponse>(HABITS_KEY);
      if (previous) {
        queryClient.setQueryData<HabitsResponse>(HABITS_KEY, {
          ...previous,
          habits: previous.habits.map((h) => {
            if (h.habit.id !== id) return h;
            const day = date === previous.today ? "today" : "yesterday";
            return { ...h, [day]: { ...h[day], done } };
          }),
        });
      }
      return { previous };
    },
    onError: (err, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(HABITS_KEY, context.previous);
      toast.error(err instanceof ApiError ? err.message : "Gagal menyimpan. Coba lagi.");
    },
    onSettled: refreshHabits,
  });
}

// ─── Visuals ───────────────────────────────────────────────────────────────

/** The habit's icon on a tile tinted with its colour. */
export function HabitTile({
  program,
  size = "md",
  className,
}: {
  program: Pick<Program, "icon" | "color">;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const Icon = habitIcon(program.icon);
  return (
    <span
      aria-hidden
      style={{ "--hc": habitColor(program.color) } as CSSProperties}
      className={cn(
        "habit-tile flex shrink-0 items-center justify-center",
        size === "sm" && "size-8 rounded-lg [&>svg]:size-4",
        size === "md" && "size-10 rounded-xl [&>svg]:size-5",
        size === "lg" && "size-12 rounded-2xl [&>svg]:size-6",
        className,
      )}
    >
      <Icon />
    </span>
  );
}

/** Round check button in the habit's colour: pops, buzzes and pulses when ticked. */
function CheckButton({
  program,
  done,
  label,
  onToggle,
  small,
}: {
  program: Program;
  done: boolean;
  label: string;
  onToggle: () => void;
  small?: boolean;
}) {
  const [popKey, setPopKey] = useState(0);
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={label}
      onClick={() => {
        if (!done) {
          haptic();
          setPopKey((k) => k + 1);
        }
        onToggle();
      }}
      style={{ "--hc": habitColor(program.color) } as CSSProperties}
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full border-2 transition-colors",
        small ? "size-7" : "size-10",
        done
          ? "border-transparent bg-[var(--hc)] text-white"
          : "border-border-strong text-transparent hover:border-[var(--hc)] hover:text-[color-mix(in_oklch,var(--hc)_50%,transparent)]",
      )}
    >
      <Check
        key={popKey}
        strokeWidth={3}
        className={cn(small ? "size-3.5" : "size-5", popKey > 0 && done && "animate-check-pop")}
        aria-hidden
      />
    </button>
  );
}

/** "2/4" ring for today's habits; a short burst of dots when it closes. */
function DayRing({ done, total, celebrate }: { done: number; total: number; celebrate: number }) {
  const size = 44;
  const stroke = 5;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const ratio = total > 0 ? done / total : 0;
  return (
    <span
      role="img"
      aria-label={`${done} dari ${total} habit hari ini selesai`}
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          className="stroke-surface-2"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - ratio)}
          className="stroke-primary transition-[stroke-dashoffset] duration-500 ease-out"
        />
      </svg>
      <span className="absolute text-[11px] font-semibold tabular-nums">
        {done}/{total}
      </span>
      {celebrate > 0 && <Burst key={celebrate} />}
    </span>
  );
}

const BURST_COLORS = Object.values(HABIT_COLORS).map((c) => c.value);

function Burst() {
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0">
      {Array.from({ length: 12 }, (_, i) => (
        <span
          key={i}
          className="animate-burst absolute top-1/2 left-1/2 size-1.5 rounded-full"
          style={
            {
              "--r": `${i * 30}deg`,
              background: BURST_COLORS[i % BURST_COLORS.length],
              animationDelay: `${(i % 3) * 40}ms`,
            } as CSSProperties
          }
        />
      ))}
    </span>
  );
}

// ─── Home section ──────────────────────────────────────────────────────────

/** Beranda: today's personal habits, ticked in place. */
export function PersonalHabits() {
  const query = useHabits();
  const toggle = useToggleHabit();
  const [adding, setAdding] = useState(false);
  const [celebrate, setCelebrate] = useState(0);

  const data = query.data;
  const active = data?.habits.filter((h) => h.habit.active) ?? [];
  const dueToday = active.filter((h) => h.today.canCheck || h.today.done);
  const doneToday = dueToday.filter((h) => h.today.done).length;

  // Celebrate once, when the last habit of the day gets ticked (not on load).
  const wasComplete = useRef<boolean | null>(null);
  const complete = dueToday.length > 0 && doneToday === dueToday.length;
  useEffect(() => {
    if (!data) return;
    if (wasComplete.current === false && complete) {
      setCelebrate((c) => c + 1);
      haptic([12, 60, 18]);
      toast.success("Masya Allah, semua habit hari ini selesai!");
    }
    wasComplete.current = complete;
  }, [complete, data]);

  const header = (
    <div className="mb-2 flex items-center justify-between gap-3">
      <h2 id="habit-pribadi" className="text-sm font-semibold text-muted">
        Habit pribadi
      </h2>
      {data && active.length > 0 && (
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            className="text-primary"
            onClick={() => setAdding(true)}
            disabled={active.length >= data.limit}
          >
            <Plus className="size-4" aria-hidden />
            Tambah
          </Button>
          <Link
            to="/dashboard/habits"
            className="flex size-9 items-center justify-center rounded-lg text-muted hover:bg-surface-2 hover:text-text"
            aria-label="Kelola habit"
          >
            <Settings2 className="size-4" aria-hidden />
          </Link>
        </div>
      )}
    </div>
  );

  if (query.isPending)
    return (
      <section aria-labelledby="habit-pribadi">
        {header}
        <Skeleton className="h-36" />
      </section>
    );
  if (query.isError || !data) return null; // the group part of the page still works

  return (
    <section aria-labelledby="habit-pribadi">
      {header}
      {active.length === 0 ? (
        <HabitsIntro onAdd={() => setAdding(true)} />
      ) : (
        <div className="card overflow-hidden">
          <div className="flex items-center gap-3 border-b px-4 py-3">
            <DayRing done={doneToday} total={dueToday.length} celebrate={celebrate} />
            <p className="min-w-0 flex-1 text-sm">
              {dueToday.length === 0 ? (
                <span className="text-muted">Tidak ada habit terjadwal hari ini.</span>
              ) : complete ? (
                <span className="font-medium text-primary-soft-fg">
                  Semua selesai hari ini. Barakallahu fiik!
                </span>
              ) : (
                <>
                  <span className="font-semibold tabular-nums">
                    {dueToday.length - doneToday} lagi
                  </span>{" "}
                  <span className="text-muted">untuk hari ini</span>
                </>
              )}
            </p>
          </div>
          <ul className="divide-y">
            {active.map((item) => (
              <HabitRow
                key={item.habit.id}
                item={item}
                today={data.today}
                yesterday={data.yesterday}
                onToggle={(date, done) => toggle.mutate({ id: item.habit.id, date, done })}
              />
            ))}
          </ul>
        </div>
      )}
      <HabitFormDialog open={adding} onClose={() => setAdding(false)} />
    </section>
  );
}

function HabitRow({
  item,
  today,
  yesterday,
  onToggle,
}: {
  item: HabitItem;
  today: DateKey;
  yesterday: DateKey;
  onToggle: (date: DateKey, done: boolean) => void;
}) {
  const { habit } = item;
  const scheduledToday = item.today.canCheck || item.today.done;
  // "Kemarin" only nags when yesterday was missed; once tapped it stays (so it can be undone) until reload.
  const [touchedYesterday, setTouchedYesterday] = useState(false);
  const showYesterday = item.yesterday.canCheck && (!item.yesterday.done || touchedYesterday);
  return (
    <li
      className={cn("flex items-center gap-3 px-4 py-3", !scheduledToday && "opacity-60")}
      data-testid={`habit-${habit.slug}`}
    >
      <HabitTile program={habit} />
      <div className="min-w-0 flex-1">
        <Link
          to={`/dashboard/stats?program=${habit.slug}`}
          className="block truncate font-semibold hover:underline"
        >
          {habit.name}
        </Link>
        <p className="flex items-center gap-2 truncate text-xs text-muted">
          {item.streak > 0 && (
            <span className="inline-flex items-center gap-0.5 font-medium text-warning-fg">
              <Flame className="size-3.5" aria-hidden />
              {item.streak}
            </span>
          )}
          {scheduledToday ? scheduleLabel(habit.scheduleDays) : "Libur hari ini"}
          {showYesterday && (
            <button
              type="button"
              onClick={() => {
                setTouchedYesterday(true);
                if (!item.yesterday.done) haptic();
                onToggle(yesterday, !item.yesterday.done);
              }}
              aria-pressed={item.yesterday.done}
              aria-label={`${habit.name} kemarin`}
              className={cn(
                "inline-flex h-5 items-center gap-1 rounded-full px-2 text-[11px] font-medium",
                item.yesterday.done
                  ? "bg-primary-soft text-primary-soft-fg"
                  : "bg-surface-2 text-text hover:bg-border",
              )}
            >
              {item.yesterday.done && <Check className="size-3" aria-hidden />}
              Kemarin
            </button>
          )}
        </p>
      </div>
      {scheduledToday && (
        <CheckButton
          program={habit}
          done={item.today.done}
          label={`${habit.name} hari ini`}
          onToggle={() => onToggle(today, !item.today.done)}
        />
      )}
    </li>
  );
}

/** No habit yet: a friendly invitation with a few templates to start from in one tap. */
function HabitsIntro({ onAdd }: { onAdd: () => void }) {
  const [template, setTemplate] = useState<HabitInput | null>(null);
  return (
    <div className="card p-5">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-soft-fg">
          <Sparkles className="size-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="font-semibold">Bangun kebiasaan baik Anda sendiri</p>
          <p className="mt-0.5 text-sm text-pretty text-muted">
            Catat amalan harian pribadi, cukup sekali ketuk. Hanya Anda yang bisa melihatnya.
          </p>
        </div>
      </div>
      <ul className="mt-4 flex flex-wrap gap-2">
        {HABIT_TEMPLATES.slice(0, 5).map((t) => (
          <li key={t.name}>
            <button
              type="button"
              onClick={() => setTemplate({ ...t, description: "" })}
              className="inline-flex h-9 items-center gap-2 rounded-full border bg-surface pr-3.5 pl-1.5 text-sm font-medium hover:bg-surface-2"
            >
              <HabitTile program={t} size="sm" className="size-6 rounded-full [&>svg]:size-3.5" />
              {t.name}
            </button>
          </li>
        ))}
        <li>
          <button
            type="button"
            onClick={onAdd}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-dashed border-border-strong px-3.5 text-sm font-medium text-muted hover:text-text"
          >
            <Plus className="size-4" aria-hidden />
            Buat sendiri
          </button>
        </li>
      </ul>
      <HabitFormDialog
        open={template !== null}
        initial={template ?? undefined}
        onClose={() => setTemplate(null)}
      />
    </div>
  );
}

// ─── Add / edit sheet ──────────────────────────────────────────────────────

/** Create (no `habitId`) or edit a habit. A bottom sheet on phones. */
export function HabitFormDialog({
  open,
  onClose,
  habitId,
  initial,
}: {
  open: boolean;
  onClose: () => void;
  habitId?: string;
  initial?: HabitInput;
}) {
  const [form, setForm] = useState<HabitInput>(initial ?? EMPTY_HABIT);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Each opening starts from the given habit (or template), never from a previous edit.
  useEffect(() => {
    if (open) {
      setForm(initial ?? EMPTY_HABIT);
      setErrors({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset on open only
  }, [open]);

  const save = useMutation({
    mutationFn: (body: HabitInput) =>
      habitId
        ? api.put<{ message: string }>(`/api/me/habits/${habitId}`, body)
        : api.post<{ message: string }>("/api/me/habits", body),
    onSuccess: (res) => {
      toast.success(res.message);
      refreshHabits();
      onClose();
    },
    onError: (err) => {
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length > 0)
        setErrors(err.fieldErrors);
      else toast.error(err instanceof ApiError ? err.message : "Gagal menyimpan. Coba lagi.");
    },
  });

  const set = (patch: Partial<HabitInput>) => {
    setForm((f) => ({ ...f, ...patch }));
    setErrors((e) => {
      const next = { ...e };
      for (const key of Object.keys(patch)) delete next[key];
      return next;
    });
  };
  const everyDay = form.scheduleDays.length === 0;
  const toggleDay = (iso: number) => {
    const days = everyDay ? WEEKDAYS.map((d) => d.iso as number) : form.scheduleDays;
    const next = days.includes(iso) ? days.filter((d) => d !== iso) : [...days, iso].sort();
    // All seven = every day (stored as empty); none is not allowed, so keep the last day.
    if (next.length === 0) return;
    set({ scheduleDays: next.length === 7 ? [] : next });
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      sheet
      title={habitId ? "Ubah habit" : "Habit baru"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={save.isPending}>
            Batal
          </Button>
          <Button type="submit" form="habit-form" loading={save.isPending}>
            Simpan
          </Button>
        </>
      }
    >
      <form
        id="habit-form"
        noValidate
        className="grid gap-5 pb-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (form.name.trim().length < 2) return setErrors({ name: "Nama minimal 2 karakter" });
          save.mutate({ ...form, name: form.name.trim(), description: form.description.trim() });
        }}
      >
        {!habitId && (
          <div className="-mx-5 scrollbar-none overflow-x-auto px-5">
            <ul className="flex gap-2" aria-label="Template">
              {HABIT_TEMPLATES.map((t) => (
                <li key={t.name}>
                  <button
                    type="button"
                    onClick={() => set({ ...t })}
                    aria-pressed={form.name === t.name}
                    className={cn(
                      "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium whitespace-nowrap",
                      form.name === t.name
                        ? "border-primary bg-primary-soft text-primary-soft-fg"
                        : "bg-surface hover:bg-surface-2",
                    )}
                  >
                    {t.name}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex items-end gap-3">
          <HabitTile program={form} size="lg" className="mb-0.5" />
          <Field label="Nama habit" htmlFor="habit-name" error={errors.name} className="flex-1">
            <input
              id="habit-name"
              className="field-input"
              value={form.name}
              maxLength={60}
              placeholder="Misalnya: Shalat Dhuha"
              aria-invalid={Boolean(errors.name) || undefined}
              onChange={(e) => set({ name: e.target.value })}
            />
          </Field>
        </div>

        <fieldset>
          <legend className="mb-2 text-sm font-medium">Ikon</legend>
          <div className="grid grid-cols-10 gap-1.5 max-sm:grid-cols-7">
            {Object.entries(HABIT_ICONS).map(([key, { icon: Icon, label }]) => (
              <button
                key={key}
                type="button"
                title={label}
                aria-label={label}
                aria-pressed={form.icon === key}
                onClick={() => set({ icon: key })}
                style={{ "--hc": habitColor(form.color) } as CSSProperties}
                className={cn(
                  "flex aspect-square items-center justify-center rounded-xl transition-colors",
                  form.icon === key
                    ? "habit-tile ring-2 ring-[var(--hc)]"
                    : "text-muted hover:bg-surface-2 hover:text-text",
                )}
              >
                <Icon className="size-5" aria-hidden />
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="mb-2 text-sm font-medium">Warna</legend>
          <div className="flex flex-wrap gap-2.5">
            {Object.entries(HABIT_COLORS).map(([key, { value, label }]) => (
              <button
                key={key}
                type="button"
                aria-label={label}
                title={label}
                aria-pressed={form.color === key}
                onClick={() => set({ color: key })}
                style={{ background: value }}
                className={cn(
                  "flex size-8 items-center justify-center rounded-full text-white transition-transform",
                  form.color === key
                    ? "scale-110 ring-2 ring-text ring-offset-2 ring-offset-surface"
                    : "hover:scale-105",
                )}
              >
                {form.color === key && <Check className="size-4" strokeWidth={3} aria-hidden />}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="mb-2 flex w-full items-center justify-between text-sm font-medium">
            Jadwal
            <span className="text-xs font-normal text-muted">
              {scheduleLabel(form.scheduleDays)}
            </span>
          </legend>
          <div className="grid grid-cols-7 gap-1.5">
            {WEEKDAYS.map((d) => {
              const on = everyDay || form.scheduleDays.includes(d.iso);
              return (
                <button
                  key={d.iso}
                  type="button"
                  aria-pressed={on}
                  aria-label={d.long}
                  onClick={() => toggleDay(d.iso)}
                  className={cn(
                    "h-10 rounded-xl text-xs font-semibold transition-colors",
                    on ? "bg-primary text-primary-fg" : "bg-surface-2 text-muted hover:text-text",
                  )}
                >
                  {d.short}
                </button>
              );
            })}
          </div>
          {!everyDay && (
            <button
              type="button"
              onClick={() => set({ scheduleDays: [] })}
              className="mt-2 text-xs font-medium text-primary hover:underline"
            >
              Setiap hari
            </button>
          )}
          {errors.scheduleDays && (
            <p role="alert" className="mt-1.5 text-xs font-medium text-danger">
              {errors.scheduleDays}
            </p>
          )}
        </fieldset>

        <Field
          label="Catatan (opsional)"
          htmlFor="habit-description"
          hint="Niat atau pengingat singkat untuk diri sendiri."
          error={errors.description}
        >
          <input
            id="habit-description"
            className="field-input"
            value={form.description}
            maxLength={200}
            placeholder="Misalnya: 4 rakaat sebelum masuk kerja"
            onChange={(e) => set({ description: e.target.value })}
          />
        </Field>
      </form>
    </Dialog>
  );
}
