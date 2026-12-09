/** Minimal toast store + viewport (replaces sonner). */
import { CheckCircle2, CircleAlert, Info, X } from "lucide-react";
import { useSyncExternalStore } from "react";

import { cn } from "@/lib/labels";

type Tone = "success" | "error" | "info";
type ToastItem = { id: number; tone: Tone; title: string; description?: string };

let items: ToastItem[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function dismiss(id: number) {
  items = items.filter((t) => t.id !== id);
  emit();
}

function push(tone: Tone, title: string, description?: string) {
  const id = nextId++;
  items = [...items.slice(-2), { id, tone, title, description }];
  emit();
  setTimeout(() => dismiss(id), tone === "error" ? 6000 : 4000);
}

export const toast = {
  success: (title: string, description?: string) => push("success", title, description),
  error: (title: string, description?: string) => push("error", title, description),
  info: (title: string, description?: string) => push("info", title, description),
};

const ICONS = { success: CheckCircle2, error: CircleAlert, info: Info };

export function Toaster() {
  const list = useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => items,
  );

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-[max(0.75rem,env(safe-area-inset-top))] z-50 flex flex-col items-center gap-2 px-4"
    >
      {list.map((t) => {
        const Icon = ICONS[t.tone];
        return (
          <div
            key={t.id}
            role={t.tone === "error" ? "alert" : "status"}
            className="animate-toast-in pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-2xl border bg-surface p-3.5 shadow-lg"
          >
            <Icon
              aria-hidden
              className={cn(
                "mt-0.5 size-5 shrink-0",
                t.tone === "success"
                  ? "text-primary"
                  : t.tone === "error"
                    ? "text-danger"
                    : "text-muted",
              )}
            />
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-medium">{t.title}</p>
              {t.description && <p className="mt-0.5 text-muted">{t.description}</p>}
            </div>
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              aria-label="Tutup notifikasi"
              className="-m-1 rounded-lg p-1 text-muted hover:bg-surface-2"
            >
              <X className="size-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
