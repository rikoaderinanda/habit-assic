/**
 * Thin fetch wrapper for the same-origin API. Every request sends the session cookie and the
 * CSRF header the server requires on state-changing requests (X-Requested-With: fetch).
 */

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fieldErrors: Record<string, string> = {},
  ) {
    super(message);
    this.name = "ApiError";
  }

  /** No session, or the account was deactivated / the session expired. */
  get isAuth(): boolean {
    return this.status === 401;
  }
}

const GROUP_KEY = "habit-group";

/** The group a SUPER_USER is looking at in the admin pages (sent as X-Habit-Group; others ignore it). */
export function selectedGroupId(): string | null {
  try {
    return localStorage.getItem(GROUP_KEY);
  } catch {
    return null;
  }
}

export function setSelectedGroupId(id: string | null) {
  try {
    if (id) localStorage.setItem(GROUP_KEY, id);
    else localStorage.removeItem(GROUP_KEY);
  } catch {
    // storage unavailable (private mode): the server falls back to the user's own group
  }
}

const NETWORK_MESSAGE = "Tidak dapat terhubung ke server. Periksa koneksi Anda lalu coba lagi.";

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  const group = selectedGroupId();
  try {
    response = await fetch(path, {
      method,
      credentials: "same-origin",
      headers: {
        Accept: "application/json",
        "X-Requested-With": "fetch",
        ...(group && { "X-Habit-Group": group }),
        ...(body !== undefined && { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "NETWORK", NETWORK_MESSAGE);
  }

  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(
      response.status,
      data?.code ?? "UNKNOWN",
      data?.message ?? "Terjadi kesalahan. Silakan coba lagi.",
      data?.fieldErrors ?? {},
    );
  }
  return data as T;
}

export const api = {
  get: <T>(path: string) => request<T>("GET", path),
  post: <T>(path: string, body?: unknown) => request<T>("POST", path, body ?? {}),
  put: <T>(path: string, body: unknown) => request<T>("PUT", path, body),
  patch: <T>(path: string, body: unknown) => request<T>("PATCH", path, body),
  delete: <T>(path: string) => request<T>("DELETE", path),
};

/** Builds "/path?a=1&b=2", skipping empty values. */
export function withQuery(
  path: string,
  params: Record<string, string | number | null | undefined>,
) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== null && value !== undefined && value !== "") search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `${path}?${qs}` : path;
}

export function loginUrl(returnUrl?: string) {
  return withQuery("/api/auth/login", { returnUrl });
}
