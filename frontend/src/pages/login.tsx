import { CircleAlert } from "lucide-react";
import { useState } from "react";
import { Navigate, useSearchParams } from "react-router";

import { useDocumentTitle } from "@/components/ui";
import { ApiError, loginUrl } from "@/lib/api";
import { useMe } from "@/lib/queries";

const ERRORS: Record<string, { title: string; description: string }> = {
  AccessDenied: {
    title: "Akses ditolak",
    description: "Login dengan Google dibatalkan atau akun ini tidak diizinkan masuk.",
  },
  AccountDisabled: {
    title: "Akun dinonaktifkan",
    description:
      "Akun Anda sudah dinonaktifkan oleh pengurus asrama. Hubungi admin bila ini keliru.",
  },
  EmailNotVerified: {
    title: "Email belum terverifikasi",
    description: "Gunakan akun Google dengan email yang sudah terverifikasi.",
  },
  SessionInvalid: {
    title: "Sesi tidak berlaku",
    description: "Akun Anda tidak aktif lagi atau sesi sudah kedaluwarsa. Silakan login kembali.",
  },
  Configuration: {
    title: "Login sedang bermasalah",
    description: "Terjadi kesalahan di server saat memproses login. Coba lagi beberapa saat lagi.",
  },
};

function GoogleLogo() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.56c2.08-1.92 3.28-4.74 3.28-8.09Z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.56-2.76c-.98.66-2.23 1.06-3.72 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.11A6.6 6.6 0 0 1 5.5 12c0-.73.13-1.44.34-2.11V7.05H2.18A11 11 0 0 0 1 12c0 1.78.43 3.45 1.18 4.95l3.66-2.84Z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15A10.96 10.96 0 0 0 12 1 11 11 0 0 0 2.18 7.05l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38Z"
      />
    </svg>
  );
}

export default function LoginPage() {
  useDocumentTitle("Login");
  const [params] = useSearchParams();
  const me = useMe();
  const [redirecting, setRedirecting] = useState(false);
  const returnUrl = params.get("returnUrl") ?? "/dashboard";
  const errorCode = params.get("error");

  // Already signed in (e.g. back button after login): go straight in.
  if (me.data)
    return (
      <Navigate
        to={returnUrl.startsWith("/") && !returnUrl.startsWith("//") ? returnUrl : "/dashboard"}
        replace
      />
    );

  const sessionInvalid = me.error instanceof ApiError && me.error.code === "SESSION_INVALID";
  const error = errorCode
    ? (ERRORS[errorCode] ?? ERRORS.Configuration)
    : sessionInvalid
      ? ERRORS.SessionInvalid
      : null;

  return (
    <main className="relative flex min-h-dvh flex-col overflow-hidden">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-96 bg-[radial-gradient(ellipse_at_top,var(--primary-soft),transparent_70%)]"
      />
      <div className="relative mx-auto flex w-full max-w-sm flex-1 flex-col px-6 pt-[max(2.5rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center gap-2.5 font-semibold tracking-tight">
          <img src="/icon.svg" alt="" className="size-9 rounded-xl" />
          Habit Assic
        </div>

        <div className="flex flex-1 flex-col justify-center gap-8 py-12">
          <div className="space-y-3">
            <p className="text-sm font-medium text-primary">Assalamu&apos;alaikum</p>
            <h1 className="text-3xl leading-tight font-semibold tracking-tight text-balance">
              Jaga Subuh, jaga istiqamah.
            </h1>
            <p className="text-pretty text-muted">
              Catat ibadah harian Anda dan pantau pencapaian setiap bulan.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="flex gap-3 rounded-2xl border border-danger/30 bg-danger-soft p-4 text-sm"
            >
              <CircleAlert className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden />
              <div>
                <p className="font-semibold">{error.title}</p>
                <p className="mt-0.5 text-muted">{error.description}</p>
              </div>
            </div>
          )}

          <div className="space-y-3">
            <a
              href={loginUrl(returnUrl)}
              onClick={() => setRedirecting(true)}
              aria-disabled={redirecting || undefined}
              className="flex h-12 w-full items-center justify-center gap-3 rounded-xl border border-border-strong bg-surface text-base font-medium transition-colors hover:bg-surface-2 aria-disabled:pointer-events-none aria-disabled:opacity-60"
            >
              <GoogleLogo />
              {redirecting ? "Mengalihkan ke Google…" : "Lanjutkan dengan Google"}
            </a>
            <p className="text-center text-xs text-muted">
              Anggota baru otomatis terdaftar saat login pertama.
            </p>
          </div>
        </div>

        <figure className="space-y-1 border-l-2 border-primary/40 pl-4 text-sm">
          <blockquote className="text-muted italic">
            &ldquo;Barang siapa shalat Subuh, maka ia berada dalam jaminan Allah.&rdquo;
          </blockquote>
          <figcaption className="text-xs font-medium text-muted">HR. Muslim</figcaption>
        </figure>
      </div>
    </main>
  );
}
