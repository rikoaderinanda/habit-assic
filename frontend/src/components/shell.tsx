import {
  BarChart3,
  Building2,
  Check,
  ChevronDown,
  ClipboardCheck,
  FolderKanban,
  History,
  House,
  LayoutDashboard,
  LogOut,
  Monitor,
  Sparkles,
  Moon,
  ListChecks,
  ShieldCheck,
  Sun,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from "react-router";

import { ApiError, api, selectedGroupId, setSelectedGroupId } from "@/lib/api";
import { ROLE_LABEL, canAdminister, cn, displayName } from "@/lib/labels";
import { queryClient, useMe } from "@/lib/queries";
import { useTheme, type ThemeChoice } from "@/lib/theme";
import type { AdminGroup, Group, User } from "@/lib/types";

import { toast } from "./toast";
import { Avatar, Skeleton } from "./ui";

/** `desktopOnly`: sidebar only (the phone bottom bar keeps four tabs; Beranda links to it). */
type NavItem = {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
  desktopOnly?: boolean;
};

const MEMBER_NAV: NavItem[] = [
  { to: "/dashboard", label: "Beranda", icon: House, end: true },
  { to: "/dashboard/report", label: "Lapor", icon: ClipboardCheck },
  { to: "/dashboard/stats", label: "Statistik", icon: BarChart3 },
  { to: "/dashboard/history", label: "Riwayat", icon: History },
  { to: "/dashboard/habits", label: "Habit Saya", icon: ListChecks, desktopOnly: true },
];

const ADMIN_NAV: NavItem[] = [
  { to: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/admin/members", label: "Anggota", icon: Users },
  { to: "/admin/programs", label: "Program", icon: FolderKanban },
  { to: "/admin/groups", label: "Grup", icon: Building2 },
];

export function BrandMark({ className }: { className?: string }) {
  return (
    <Link
      to="/dashboard"
      className={cn("flex items-center gap-2.5 font-semibold tracking-tight", className)}
    >
      <img src="/icon.svg" alt="" className="size-8 rounded-[10px]" />
      Habit Assic
    </Link>
  );
}

// ─── Guard ─────────────────────────────────────────────────────────────────

/** Every page behind login: verifies the session (and active account) with the API. */
export function ProtectedLayout() {
  const me = useMe();
  const location = useLocation();

  if (me.isPending) return <ShellSkeleton />;
  if (me.isError) {
    const err = me.error;
    if (err instanceof ApiError && err.isAuth) {
      const params = new URLSearchParams({ returnUrl: location.pathname + location.search });
      if (err.code === "SESSION_INVALID") params.set("error", "SessionInvalid");
      return <Navigate to={`/login?${params}`} replace />;
    }
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="font-semibold">Tidak dapat terhubung ke server</p>
        <p className="text-sm text-muted">
          {err instanceof ApiError ? err.message : "Silakan coba lagi."}
        </p>
        <button className="text-sm font-medium text-primary underline" onClick={() => me.refetch()}>
          Coba lagi
        </button>
      </div>
    );
  }
  // Without an (active) group the app still opens: personal habits work, and Beranda / Lapor show how
  // to join a group instead of the group's programs.
  const { user, group } = me.data;
  return <AppShell user={user} group={group} />;
}

export function AdminGuard() {
  const me = useMe();
  if (!me.data || !canAdminister(me.data.user.role)) return <Navigate to="/dashboard" replace />;
  return <Outlet />;
}

// ─── Shell ─────────────────────────────────────────────────────────────────

function AppShell({ user, group }: { user: User; group: Group | null }) {
  const isAdmin = canAdminister(user.role);
  const location = useLocation();
  const inAdmin = location.pathname.startsWith("/admin");

  // Block body on purpose: an effect must return nothing or a cleanup function. Recent Chromium
  // returns a Promise from scrollTo(), which React would call as "cleanup" and crash the page.
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [location.pathname]);

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[15rem_1fr]">
      <a
        href="#main"
        className="sr-only z-50 rounded-lg bg-primary px-3 py-2 text-primary-fg focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Lewati ke konten
      </a>

      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh flex-col border-r bg-surface px-3 py-5 md:flex">
        <BrandMark className="px-2" />
        <nav aria-label="Navigasi utama" className="mt-8 flex flex-1 flex-col gap-6">
          <NavGroup items={MEMBER_NAV} />
          {isAdmin && <NavGroup title="Admin" items={ADMIN_NAV} />}
        </nav>
        <UserMenu user={user} placement="up" />
      </aside>

      <div className="min-w-0">
        {/* Mobile top bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b bg-bg/85 px-4 pt-[env(safe-area-inset-top)] backdrop-blur-md md:hidden">
          <BrandMark />
          <UserMenu user={user} placement="down" compact />
        </header>

        <main
          id="main"
          className="mx-auto w-full max-w-5xl px-4 pt-5 pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:px-6 md:pt-8 md:pb-12"
        >
          {inAdmin && user.role === "SUPER_USER" && <GroupPicker ownGroup={group} />}
          {inAdmin && <AdminTabs />}
          <Outlet />
        </main>
      </div>

      <BottomNav isAdmin={isAdmin} />
    </div>
  );
}

function NavGroup({ title, items }: { title?: string; items: NavItem[] }) {
  return (
    <div>
      {title && (
        <p className="mb-2 px-3 text-[11px] font-semibold tracking-wider text-muted uppercase">
          {title}
        </p>
      )}
      <ul className="grid gap-0.5">
        {items.map(({ to, label, icon: Icon, end }) => (
          <li key={to}>
            <NavLink
              to={to}
              end={end}
              className={({ isActive }) =>
                cn(
                  "flex h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-primary-soft text-primary-soft-fg"
                    : "text-muted hover:bg-surface-2 hover:text-text",
                )
              }
            >
              <Icon className="size-[18px]" aria-hidden />
              {label}
            </NavLink>
          </li>
        ))}
      </ul>
    </div>
  );
}

function BottomNav({ isAdmin }: { isAdmin: boolean }) {
  const member = MEMBER_NAV.filter((item) => !item.desktopOnly);
  const items: NavItem[] = isAdmin
    ? [...member, { to: "/admin", label: "Admin", icon: ShieldCheck }]
    : member;
  return (
    <nav
      aria-label="Navigasi utama"
      className="fixed inset-x-0 bottom-0 z-30 border-t bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
    >
      <ul className="mx-auto flex max-w-lg">
        {items.map(({ to, label, icon: Icon, end }) => (
          <li key={to} className="flex-1">
            <NavLink
              to={to}
              end={end}
              className={({ isActive }) =>
                cn(
                  "group flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium",
                  isActive ? "text-primary" : "text-muted",
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={cn(
                      "flex h-7 w-12 items-center justify-center rounded-full transition-colors",
                      isActive ? "bg-primary-soft" : "group-hover:bg-surface-2",
                    )}
                  >
                    <Icon className="size-5" aria-hidden />
                  </span>
                  {label}
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function AdminTabs() {
  return (
    <nav
      aria-label="Menu admin"
      className="-mx-4 mb-6 scrollbar-none overflow-x-auto px-4 md:hidden"
    >
      <ul className="flex gap-1 border-b">
        {ADMIN_NAV.map(({ to, label }) => (
          <li key={to}>
            <NavLink
              to={to}
              className={({ isActive }) =>
                cn(
                  "-mb-px flex h-10 items-center border-b-2 px-3 text-sm font-medium whitespace-nowrap",
                  isActive ? "border-primary text-text" : "border-transparent text-muted",
                )
              }
            >
              {label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** SUPER_USER: which group the admin pages show (sent with every request as X-Habit-Group). */
function GroupPicker({ ownGroup }: { ownGroup: Group | null }) {
  const groups = useQuery({
    queryKey: ["admin-groups"],
    queryFn: () => api.get<AdminGroup[]>("/api/admin/groups"),
  });
  const [selected, setSelected] = useState(() => selectedGroupId());
  const list = groups.data ?? [];
  if (list.length === 0) return null;

  // Same fallback as the server: the stored choice, else the own group, else the oldest one.
  const current =
    list.find((g) => g.id === selected)?.id ??
    list.find((g) => g.id === ownGroup?.id)?.id ??
    list[0].id;

  const change = (id: string) => {
    setSelectedGroupId(id);
    setSelected(id);
    void queryClient.resetQueries({
      predicate: (q) => q.queryKey[0] !== "me" && q.queryKey[0] !== "admin-groups",
    });
  };

  return <GroupSelect groups={list} value={current} onChange={change} />;
}

/**
 * Select-only combobox (WAI-ARIA pattern) for the managed group: a card-like trigger and a themed list with
 * each group's size and status. Arrow keys / Home / End move, Enter or Space picks, Escape closes.
 */
function GroupSelect({
  groups,
  value,
  onChange,
}: {
  groups: AdminGroup[];
  value: string;
  onChange: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const current = groups.find((g) => g.id === value) ?? groups[0];

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) =>
      !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [open]);

  const show = () => {
    setActive(
      Math.max(
        0,
        groups.findIndex((g) => g.id === value),
      ),
    );
    setOpen(true);
  };
  const pick = (id: string) => {
    setOpen(false);
    if (id !== value) onChange(id);
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        show();
      }
      return;
    }
    const last = groups.length - 1;
    const moves: Record<string, number> = {
      ArrowDown: Math.min(active + 1, last),
      ArrowUp: Math.max(active - 1, 0),
      Home: 0,
      End: last,
    };
    if (e.key in moves) {
      e.preventDefault();
      setActive(moves[e.key]);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      pick(groups[active].id);
    } else if (e.key === "Escape" || e.key === "Tab") {
      setOpen(false);
    }
  };

  return (
    <div ref={ref} className="relative mb-5">
      <button
        type="button"
        role="combobox"
        aria-label="Pilih grup yang dikelola"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls="group-listbox"
        aria-activedescendant={open ? `group-option-${groups[active].id}` : undefined}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
        className={cn(
          "card flex h-11 w-full items-center gap-2.5 px-2 text-left transition-shadow hover:shadow-md",
          open && "ring-2 ring-ring/40",
        )}
      >
        <GroupMark name={current.name} small />
        <span className="shrink-0 text-xs font-medium text-muted">Grup</span>
        <span className="min-w-0 flex-1 truncate text-sm font-semibold">{current.name}</span>
        <ChevronDown
          className={cn("size-4 shrink-0 text-muted transition-transform", open && "rotate-180")}
          aria-hidden
        />
      </button>

      {open && (
        <ul
          id="group-listbox"
          role="listbox"
          aria-label="Grup"
          className="animate-fade-up absolute inset-x-0 top-full z-40 mt-2 max-h-80 overflow-y-auto rounded-2xl border bg-surface p-1.5 shadow-xl"
        >
          {groups.map((g, i) => {
            const selected = g.id === value;
            return (
              <li
                key={g.id}
                id={`group-option-${g.id}`}
                role="option"
                aria-selected={selected}
                onPointerEnter={() => setActive(i)}
                onClick={() => pick(g.id)}
                className={cn(
                  "flex cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2",
                  i === active && "bg-surface-2",
                  !g.isActive && "opacity-70",
                )}
              >
                <GroupMark name={g.name} muted={!g.isActive} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium">{g.name}</span>
                    {!g.isActive && (
                      <span className="shrink-0 rounded-md bg-surface-2 px-1.5 py-0.5 text-[10px] font-medium text-muted">
                        Nonaktif
                      </span>
                    )}
                  </span>
                  <span className="block text-xs text-muted">
                    {g.memberCount} anggota · {g.programCount} program
                  </span>
                </span>
                {selected && <Check className="size-4 shrink-0 text-primary" aria-hidden />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** The group's initial on a soft tile. */
function GroupMark({
  name,
  muted = false,
  small = false,
}: {
  name: string;
  muted?: boolean;
  small?: boolean;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex shrink-0 items-center justify-center font-semibold",
        small ? "size-7 rounded-lg text-xs" : "size-9 rounded-xl text-sm",
        muted ? "bg-surface-2 text-muted" : "bg-primary-soft text-primary-soft-fg",
      )}
    >
      {name.trim().charAt(0).toUpperCase() || <Building2 className="size-4" />}
    </span>
  );
}

const THEMES: Array<{ value: ThemeChoice; label: string; icon: LucideIcon }> = [
  { value: "modern", label: "Modern", icon: Sparkles },
  { value: "system", label: "Sistem", icon: Monitor },
  { value: "light", label: "Terang", icon: Sun },
  { value: "dark", label: "Gelap", icon: Moon },
];

function UserMenu({
  user,
  placement,
  compact,
}: {
  user: User;
  placement: "up" | "down";
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { theme, setTheme } = useTheme();
  const navigate = useNavigate();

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

  const signOut = async () => {
    setSigningOut(true);
    try {
      await api.post("/api/auth/logout");
      setSelectedGroupId(null);
      queryClient.clear();
      navigate("/login", { replace: true });
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Gagal keluar. Coba lagi.");
      setSigningOut(false);
    }
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`Menu akun ${displayName(user)}`}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "flex items-center gap-3 rounded-xl text-left transition-colors hover:bg-surface-2",
          compact ? "p-1" : "w-full p-2",
        )}
      >
        <Avatar
          name={user.name}
          email={user.email}
          image={user.image}
          className={compact ? "size-8 text-xs" : "size-9 text-xs"}
        />
        {!compact && (
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{displayName(user)}</span>
            <span className="block truncate text-xs text-muted">{ROLE_LABEL[user.role]}</span>
          </span>
        )}
      </button>

      {open && (
        <div
          role="menu"
          className={cn(
            "animate-fade-up absolute z-40 w-64 rounded-2xl border bg-surface p-2 shadow-xl",
            placement === "up" ? "bottom-full left-0 mb-2" : "top-full right-0 mt-2",
          )}
        >
          <div className="px-2 py-1.5">
            <p className="truncate text-sm font-medium">{displayName(user)}</p>
            <p className="truncate text-xs text-muted">{user.email}</p>
          </div>
          <div className="my-2 border-t" />
          <p className="px-2 pb-1.5 text-xs font-medium text-muted">Tema</p>
          <div
            className="grid grid-cols-4 gap-1 rounded-xl bg-surface-2 p-1"
            role="radiogroup"
            aria-label="Tema"
          >
            {THEMES.map(({ value, label, icon: Icon }) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={theme === value}
                onClick={() => setTheme(value)}
                className={cn(
                  "flex h-14 flex-col items-center justify-center gap-1 rounded-lg text-xs font-medium transition-colors",
                  theme === value ? "bg-surface text-text shadow-xs" : "text-muted hover:text-text",
                )}
              >
                <Icon className="size-4" aria-hidden />
                {label}
              </button>
            ))}
          </div>
          <div className="my-2 border-t" />
          <button
            type="button"
            role="menuitem"
            onClick={signOut}
            disabled={signingOut}
            className="flex h-10 w-full items-center gap-2.5 rounded-xl px-2 text-sm font-medium text-danger hover:bg-danger-soft disabled:opacity-50"
          >
            <LogOut className="size-4" aria-hidden />
            {signingOut ? "Keluar…" : "Keluar"}
          </button>
        </div>
      )}
    </div>
  );
}

function ShellSkeleton() {
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-6" aria-busy="true" aria-label="Memuat">
      <Skeleton className="h-8 w-40" />
      <Skeleton className="h-32" />
      <Skeleton className="h-48" />
    </div>
  );
}

export function PageSkeleton({ blocks = 3 }: { blocks?: number }) {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Memuat">
      <Skeleton className="h-8 w-48" />
      {Array.from({ length: blocks }, (_, i) => (
        <Skeleton key={i} className={i === 0 ? "h-28" : "h-48"} />
      ))}
    </div>
  );
}
