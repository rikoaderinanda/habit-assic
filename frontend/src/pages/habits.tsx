import { useMutation } from "@tanstack/react-query";
import {
  Archive,
  ArchiveRestore,
  BarChart3,
  Flame,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";

import { QueryError } from "@/components/domain";
import { HabitFormDialog, HabitTile, refreshHabits, useHabits } from "@/components/habits";
import { PageSkeleton } from "@/components/shell";
import { toast } from "@/components/toast";
import { Badge, Button, ConfirmDialog, EmptyState, PageHeader } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { scheduleLabel } from "@/lib/labels";
import type { HabitInput, HabitItem } from "@/lib/types";

type Editing = { id?: string; initial?: HabitInput };

/** "Habit Saya": add, edit, archive, restore and delete personal habits. */
export default function HabitsPage() {
  const query = useHabits();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [deleting, setDeleting] = useState<HabitItem | null>(null);

  const setActive = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      api.patch<{ message: string }>(`/api/me/habits/${id}/active`, { active }),
    onSuccess: (res) => {
      toast.success(res.message);
      refreshHabits();
    },
    onError: (err) =>
      toast.error(err instanceof ApiError ? err.message : "Gagal menyimpan. Coba lagi."),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.delete<{ message: string }>(`/api/me/habits/${id}`),
    onSuccess: (res) => {
      toast.success(res.message);
      refreshHabits();
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : "Gagal menghapus."),
    onSettled: () => setDeleting(null),
  });

  const header = (atLimit = false) => (
    <PageHeader
      title="Habit Saya"
      description="Kebiasaan pribadi Anda. Hanya Anda yang bisa melihatnya."
      actions={
        <Button onClick={() => setEditing({})} disabled={atLimit}>
          <Plus className="size-4" aria-hidden />
          Tambah
        </Button>
      }
    />
  );

  if (query.isPending)
    return (
      <>
        {header()}
        <PageSkeleton blocks={2} />
      </>
    );
  if (query.isError)
    return (
      <>
        {header()}
        <QueryError error={query.error} onRetry={() => query.refetch()} />
      </>
    );

  const { habits, limit } = query.data;
  const active = habits.filter((h) => h.habit.active);
  const archived = habits.filter((h) => !h.habit.active);
  const atLimit = active.length >= limit;

  return (
    <div className="space-y-6">
      {header(atLimit)}

      {active.length === 0 ? (
        <EmptyState
          icon={Sparkles}
          title="Belum ada habit aktif"
          description="Tambahkan amalan atau kebiasaan baik yang ingin Anda jaga setiap hari."
          action={
            <Button onClick={() => setEditing({})}>
              <Plus className="size-4" aria-hidden />
              Tambah habit
            </Button>
          }
        />
      ) : (
        <section aria-labelledby="aktif">
          <h2
            id="aktif"
            className="mb-2 flex items-center justify-between text-sm font-semibold text-muted"
          >
            Aktif
            <span className="font-normal tabular-nums">
              {active.length}/{limit}
            </span>
          </h2>
          <ul className="card divide-y">
            {active.map((item) => (
              <HabitManageRow
                key={item.habit.id}
                item={item}
                actions={
                  <>
                    <IconAction
                      label={`Ubah ${item.habit.name}`}
                      onClick={() => setEditing(editFor(item))}
                    >
                      <Pencil />
                    </IconAction>
                    <IconAction
                      label={`Arsipkan ${item.habit.name}`}
                      onClick={() => setActive.mutate({ id: item.habit.id, active: false })}
                    >
                      <Archive />
                    </IconAction>
                  </>
                }
              />
            ))}
          </ul>
          {atLimit && (
            <p className="mt-2 text-xs text-muted">
              Batas {limit} habit aktif tercapai. Arsipkan yang tidak dipakai untuk menambah yang
              baru.
            </p>
          )}
        </section>
      )}

      {archived.length > 0 && (
        <section aria-labelledby="arsip">
          <h2 id="arsip" className="mb-2 text-sm font-semibold text-muted">
            Arsip
          </h2>
          <ul className="card divide-y">
            {archived.map((item) => (
              <HabitManageRow
                key={item.habit.id}
                item={item}
                actions={
                  <>
                    <IconAction
                      label={`Aktifkan kembali ${item.habit.name}`}
                      disabled={atLimit}
                      onClick={() => setActive.mutate({ id: item.habit.id, active: true })}
                    >
                      <ArchiveRestore />
                    </IconAction>
                    <IconAction
                      label={`Hapus ${item.habit.name}`}
                      onClick={() => setDeleting(item)}
                    >
                      <Trash2 />
                    </IconAction>
                  </>
                }
              />
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted">
            Habit yang diarsipkan tidak muncul di Beranda, tetapi statistiknya tetap tersimpan.
          </p>
        </section>
      )}

      <HabitFormDialog
        open={editing !== null}
        habitId={editing?.id}
        initial={editing?.initial}
        onClose={() => setEditing(null)}
      />
      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting.habit.id)}
        title="Hapus habit?"
        description={
          <>
            <span className="font-medium text-text">{deleting?.habit.name}</span> akan dihapus
            permanen. Habit yang sudah punya riwayat tidak bisa dihapus, cukup diarsipkan.
          </>
        }
        confirmLabel="Hapus"
        danger
        loading={remove.isPending}
      />
    </div>
  );
}

const editFor = ({ habit }: HabitItem): Editing => ({
  id: habit.id,
  initial: {
    name: habit.name,
    description: habit.description ?? "",
    icon: habit.icon ?? "star",
    color: habit.color ?? "emerald",
    scheduleDays: habit.scheduleDays,
  },
});

function HabitManageRow({ item, actions }: { item: HabitItem; actions: ReactNode }) {
  const { habit, month, streak } = item;
  return (
    <li className="flex items-center gap-3 px-4 py-3" data-testid={`manage-${habit.slug}`}>
      <HabitTile program={habit} className={habit.active ? undefined : "grayscale"} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{habit.name}</p>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
          <span>{scheduleLabel(habit.scheduleDays)}</span>
          {habit.active && month.effectiveDays > 0 && (
            <span className="tabular-nums">· {month.percentage}% bulan ini</span>
          )}
          {streak > 0 && (
            <Badge tone="outline" className="h-5 px-1.5 text-[11px]">
              <Flame className="text-warning" aria-hidden />
              {streak} hari
            </Badge>
          )}
        </p>
        {habit.description && (
          <p className="mt-0.5 truncate text-xs text-muted">{habit.description}</p>
        )}
      </div>
      <div className="flex shrink-0 items-center">
        <Link
          to={`/dashboard/stats?program=${habit.slug}`}
          aria-label={`Statistik ${habit.name}`}
          className="flex size-9 items-center justify-center rounded-lg text-muted hover:bg-surface-2 hover:text-text [&>svg]:size-4"
        >
          <BarChart3 aria-hidden />
        </Link>
        {actions}
      </div>
    </li>
  );
}

function IconAction({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="flex size-9 items-center justify-center rounded-lg text-muted hover:bg-surface-2 hover:text-text disabled:opacity-40 [&>svg]:size-4"
    >
      {children}
    </button>
  );
}
