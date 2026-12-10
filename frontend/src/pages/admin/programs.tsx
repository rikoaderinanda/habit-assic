import { useMutation, useQuery } from "@tanstack/react-query";
import {
  BookOpen,
  CalendarClock,
  CalendarRange,
  FolderKanban,
  Pencil,
  Plus,
  Users,
} from "lucide-react";
import { useState } from "react";

import { QueryError } from "@/components/domain";
import { PageSkeleton } from "@/components/shell";
import { toast } from "@/components/toast";
import { Badge, Button, Dialog, EmptyState, Field, PageHeader, Switch } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { formatDate } from "@/lib/date";
import { WEEKDAYS, cn, scheduleLabel } from "@/lib/labels";
import { invalidateAll } from "@/lib/queries";
import type { AdminProgramsResponse, MessageResponse, Program, ProgramKind } from "@/lib/types";

function windowLabel(start: string | null, end: string | null): string {
  if (!start && !end) return "Tanpa batas waktu";
  if (start && end) return `${formatDate(start)} – ${formatDate(end)}`;
  return start ? `Mulai ${formatDate(start)}` : `Sampai ${formatDate(end!)}`;
}

export default function AdminProgramsPage() {
  const query = useQuery({
    queryKey: ["admin-programs"],
    queryFn: () => api.get<AdminProgramsResponse>("/api/admin/programs"),
  });
  const [editing, setEditing] = useState<Program | "new" | null>(null);

  return (
    <>
      <PageHeader
        title="Kelola Program"
        description={`Program aktif muncul di beranda anggota${query.data?.group ? ` grup ${query.data.group.name}` : ""} dan bisa dilaporkan pada hari terjadwal.`}
        actions={
          <Button onClick={() => setEditing("new")}>
            <Plus aria-hidden />
            Program baru
          </Button>
        }
      />

      {query.isPending ? (
        <PageSkeleton blocks={2} />
      ) : query.isError ? (
        <QueryError error={query.error} onRetry={() => query.refetch()} />
      ) : query.data.programs.length === 0 ? (
        <EmptyState
          icon={FolderKanban}
          title="Belum ada program"
          description="Buat program pertama, misalnya Subuh Berjamaah."
        />
      ) : (
        <ul className="grid gap-3">
          {query.data.programs.map(({ program, activityCount }) => (
            <li key={program.id} className={cn("card p-5", !program.active && "bg-surface-2/40")}>
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="flex size-8 items-center justify-center rounded-lg bg-primary-soft text-primary-soft-fg"
                      aria-hidden
                    >
                      {program.kind === "TADARUS" ? (
                        <BookOpen className="size-4" />
                      ) : (
                        <Users className="size-4" />
                      )}
                    </span>
                    <h2 className="font-semibold">{program.name}</h2>
                    <Badge>
                      {program.kind === "TADARUS" ? "Tadarus Qur'an" : "Shalat berjamaah"}
                    </Badge>
                    <Badge tone="outline" className="font-mono text-[11px]">
                      {program.slug}
                    </Badge>
                  </div>
                  {program.description && (
                    <p className="text-sm text-muted">{program.description}</p>
                  )}
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                    <span className="inline-flex items-center gap-1 font-medium text-primary-soft-fg">
                      <CalendarClock className="size-3.5" aria-hidden />
                      {scheduleLabel(program.scheduleDays)}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <CalendarRange className="size-3.5" aria-hidden />
                      {windowLabel(program.startDate, program.endDate)}
                    </span>
                    <span className="tabular-nums">{activityCount} laporan</span>
                  </p>
                </div>
                <div className="flex shrink-0 items-center justify-between gap-3 sm:justify-end">
                  <ActiveSwitch program={program} />
                  <Button variant="secondary" size="sm" onClick={() => setEditing(program)}>
                    <Pencil aria-hidden />
                    Ubah
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-xs text-muted">
        Program yang sudah memiliki laporan tidak dapat dihapus agar riwayat anggota tetap utuh —
        nonaktifkan saja.
      </p>

      <ProgramFormDialog
        key={editing === "new" ? "new" : (editing?.id ?? "closed")}
        initial={editing}
        onClose={() => setEditing(null)}
      />
    </>
  );
}

function ActiveSwitch({ program }: { program: Program }) {
  const mutation = useMutation({
    mutationFn: (active: boolean) =>
      api.patch<MessageResponse>(`/api/admin/programs/${program.id}/active`, { active }),
    onSuccess: (res) => {
      toast.success(res.message);
      void invalidateAll();
    },
    onError: (error) =>
      toast.error(error instanceof ApiError ? error.message : "Perubahan gagal disimpan."),
  });
  const checked = mutation.isPending ? Boolean(mutation.variables) : program.active;
  return (
    <span className="flex items-center gap-2 text-sm">
      <Switch
        checked={checked}
        disabled={mutation.isPending}
        onChange={(v) => mutation.mutate(v)}
        label={`${program.name} aktif`}
      />
      <span className={checked ? "font-medium" : "text-muted"}>
        {checked ? "Aktif" : "Nonaktif"}
      </span>
    </span>
  );
}

function slugify(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

type FormState = {
  name: string;
  slug: string;
  kind: ProgramKind;
  description: string;
  startDate: string;
  endDate: string;
  scheduleDays: number[];
};

function ProgramFormDialog({
  initial,
  onClose,
}: {
  initial: Program | "new" | null;
  onClose: () => void;
}) {
  const isEdit = initial !== null && initial !== "new";
  const [form, setForm] = useState<FormState>(() =>
    isEdit
      ? {
          name: initial.name,
          slug: initial.slug,
          kind: initial.kind,
          description: initial.description ?? "",
          startDate: initial.startDate ?? "",
          endDate: initial.endDate ?? "",
          scheduleDays: initial.scheduleDays,
        }
      : {
          name: "",
          slug: "",
          kind: "SHALAT",
          description: "",
          startDate: "",
          endDate: "",
          scheduleDays: [],
        },
  );
  const [slugTouched, setSlugTouched] = useState(isEdit);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const mutation = useMutation({
    mutationFn: (body: FormState) =>
      isEdit
        ? api.put<MessageResponse>(`/api/admin/programs/${initial.id}`, body)
        : api.post<MessageResponse>("/api/admin/programs", body),
    onSuccess: (res) => {
      toast.success(res.message);
      void invalidateAll();
      onClose();
    },
    onError: (error) => {
      if (error instanceof ApiError) {
        setErrors(error.fieldErrors);
        toast.error(error.message);
      } else toast.error("Program gagal disimpan.");
    },
  });

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({
      ...f,
      [key]: value,
      ...(key === "name" && !slugTouched && { slug: slugify(String(value)) }),
    }));
    setErrors((e) => ({ ...e, [key]: "" }));
  };
  const toggleDay = (iso: number) =>
    set(
      "scheduleDays",
      form.scheduleDays.includes(iso)
        ? form.scheduleDays.filter((d) => d !== iso)
        : [...form.scheduleDays, iso].sort((a, b) => a - b),
    );

  const busy = mutation.isPending;
  return (
    <Dialog
      open={initial !== null}
      onClose={() => !busy && onClose()}
      title={isEdit ? "Ubah program" : "Program baru"}
      description={
        isEdit
          ? "Slug dan jenis program tidak dapat diubah setelah dibuat."
          : "Program baru langsung aktif dan muncul di beranda anggota."
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Batal
          </Button>
          <Button type="submit" form="program-form" loading={busy}>
            {isEdit ? "Simpan perubahan" : "Buat program"}
          </Button>
        </>
      }
    >
      <form
        id="program-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          mutation.mutate(form);
        }}
        className="grid gap-4 pb-3"
      >
        <fieldset disabled={isEdit || busy} className="grid gap-1.5">
          <legend className="mb-1.5 text-sm font-medium">Jenis program</legend>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ["SHALAT", "Shalat berjamaah", Users],
                ["TADARUS", "Tadarus Qur'an", BookOpen],
              ] as const
            ).map(([value, label, Icon]) => (
              <label
                key={value}
                className={cn(
                  "flex cursor-pointer items-center gap-2.5 rounded-xl border-2 px-3 py-2.5 text-sm font-medium transition-colors has-[:disabled]:cursor-default has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                  form.kind === value ? "border-primary bg-primary-soft/60" : "border-border",
                  isEdit && form.kind !== value && "opacity-40",
                )}
              >
                <input
                  type="radio"
                  name="kind"
                  value={value}
                  checked={form.kind === value}
                  onChange={() => set("kind", value)}
                  className="sr-only"
                />
                <Icon className="size-4 text-primary" aria-hidden />
                {label}
              </label>
            ))}
          </div>
          {errors.kind && (
            <p role="alert" className="text-xs font-medium text-danger">
              {errors.kind}
            </p>
          )}
        </fieldset>

        <Field label="Nama program" htmlFor="pf-name" error={errors.name}>
          <input
            id="pf-name"
            className="field-input"
            value={form.name}
            maxLength={100}
            disabled={busy}
            aria-invalid={Boolean(errors.name) || undefined}
            onChange={(e) => set("name", e.target.value)}
            placeholder="Contoh: Subuh Berjamaah"
          />
        </Field>

        <Field
          label="Slug (alamat URL)"
          htmlFor="pf-slug"
          error={errors.slug}
          hint={isEdit ? "Tidak dapat diubah." : "Huruf kecil, angka, dan tanda hubung."}
        >
          <input
            id="pf-slug"
            className="field-input font-mono text-sm"
            value={form.slug}
            maxLength={64}
            disabled={isEdit || busy}
            aria-invalid={Boolean(errors.slug) || undefined}
            onChange={(e) => {
              setSlugTouched(true);
              set("slug", e.target.value);
            }}
          />
        </Field>

        <Field
          label={
            <>
              Deskripsi <span className="font-normal text-muted">(opsional)</span>
            </>
          }
          htmlFor="pf-desc"
          error={errors.description}
        >
          <textarea
            id="pf-desc"
            rows={2}
            maxLength={500}
            className="field-input h-auto resize-none py-2.5"
            value={form.description}
            disabled={busy}
            onChange={(e) => set("description", e.target.value)}
          />
        </Field>

        <fieldset disabled={busy}>
          <legend className="mb-1.5 text-sm font-medium">Jadwal</legend>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Hari dalam sepekan">
            {WEEKDAYS.map((d) => {
              const on = form.scheduleDays.includes(d.iso);
              return (
                <button
                  key={d.iso}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleDay(d.iso)}
                  className={cn(
                    "h-9 min-w-12 rounded-lg border px-2.5 text-sm font-medium transition-colors",
                    on
                      ? "border-primary bg-primary text-primary-fg"
                      : "border-border-strong text-muted hover:text-text",
                  )}
                >
                  {d.short}
                </button>
              );
            })}
          </div>
          <p
            className={cn(
              "mt-1.5 text-xs",
              errors.scheduleDays ? "font-medium text-danger" : "text-muted",
            )}
          >
            {errors.scheduleDays ||
              `${scheduleLabel(form.scheduleDays)} · kosongkan untuk setiap hari`}
          </p>
        </fieldset>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Tanggal mulai" htmlFor="pf-start" error={errors.startDate}>
            <input
              id="pf-start"
              type="date"
              className="field-input text-sm"
              value={form.startDate}
              disabled={busy}
              onChange={(e) => set("startDate", e.target.value)}
            />
          </Field>
          <Field label="Tanggal selesai" htmlFor="pf-end" error={errors.endDate}>
            <input
              id="pf-end"
              type="date"
              className="field-input text-sm"
              value={form.endDate}
              min={form.startDate || undefined}
              disabled={busy}
              onChange={(e) => set("endDate", e.target.value)}
            />
          </Field>
        </div>
      </form>
    </Dialog>
  );
}
