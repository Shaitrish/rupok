// Who may embed Rupok's student viewer (`/embed/`, spec/partner-panel.md
// "Student viewer embed") and talk to it with postMessage. Pure: no DOM, so
// test/embed.test.ts runs it under Node.
//
// Two places must agree, and a test checks that they do:
//   1. this list (which parent pages the viewer listens to and answers), and
//   2. `frame-ancestors` for `/embed/` in apps/board/public/_headers (which
//      pages the browser lets frame it at all).
//
// Tenant custom domains (a school on its own domain, served by a partner):
// add the exact origin to EXTRA_EMBED_ORIGINS here AND to the `/embed/`
// frame-ancestors list in public/_headers, by pull request, like a partner.
// Self-hosted builds may also set VITE_RUPOK_EMBED_ORIGINS (comma-separated
// origins) and must add the same origins to their own _headers.

/** Exact origins. */
export const EMBED_ORIGINS: readonly string[] = ["https://course37.com"];
/** Any subdomain of these, over https (`https://*.course37.com`). */
export const EMBED_DOMAINS: readonly string[] = ["course37.com"];
/** Tenant custom domains, exact `https://host` origins. Keep in step with public/_headers. */
export const EXTRA_EMBED_ORIGINS: readonly string[] = [
  "https://aloron.xyz",
  "https://www.aloron.xyz",
  "https://megaprep.org",
  "https://www.megaprep.org",
  "https://mpbian.com",
  "https://www.mpbian.com",
  "https://spchemistry.bd",
  "https://www.spchemistry.bd",
];
/** Partners' local development, any port. */
export const DEV_EMBED_HOSTS: readonly string[] = ["localhost", "127.0.0.1"];

function envOrigins(): string[] {
  try {
    const v = ((import.meta as any).env ?? {}).VITE_RUPOK_EMBED_ORIGINS;
    return typeof v === "string" ? v.split(",").map((s) => s.trim()).filter(Boolean) : [];
  } catch {
    return [];
  }
}

/** May a page from `origin` embed the viewer and talk to it? */
export function embedOriginAllowed(origin: string | null | undefined, extra: readonly string[] = envOrigins()): boolean {
  if (!origin || origin === "null") return false;
  let u: URL;
  try {
    u = new URL(origin);
  } catch {
    return false;
  }
  // An origin, nothing more: no path, credentials, query or fragment.
  if (u.origin !== origin || u.username || u.password) return false;
  if ((u.protocol === "http:" || u.protocol === "https:") && DEV_EMBED_HOSTS.includes(u.hostname)) return true;
  if (u.protocol !== "https:") return false;
  if (EMBED_ORIGINS.includes(origin) || EXTRA_EMBED_ORIGINS.includes(origin) || extra.includes(origin)) return true;
  if (u.port) return false;
  return EMBED_DOMAINS.some((d) => u.hostname.endsWith(`.${d}`));
}

/** The `frame-ancestors` sources public/_headers must list for `/embed/`. */
export function frameAncestors(): string[] {
  return [
    "'self'",
    ...EMBED_ORIGINS,
    ...EMBED_DOMAINS.map((d) => `https://*.${d}`),
    ...EXTRA_EMBED_ORIGINS,
    ...DEV_EMBED_HOSTS.flatMap((h) => [`http://${h}:*`, `https://${h}:*`]),
  ];
}

/** The parent page's origin as the browser reports it, if allowed: Chrome's
 * `location.ancestorOrigins`, else the referrer's origin. */
export function reportedParent(ancestors: ArrayLike<string> | undefined, referrer: string): string | null {
  const first = ancestors && ancestors.length ? ancestors[0] : null;
  if (first) return embedOriginAllowed(first) ? first : null;
  try {
    const o = new URL(referrer).origin;
    return embedOriginAllowed(o) ? o : null;
  } catch {
    return null;
  }
}

export interface ViewerMessage { type: "goto"; page: number }
export interface ViewerRefresh { type: "refresh" }

/** A parent's message to the viewer, checked, or null to ignore it. */
export function readViewerMessage(data: unknown): ViewerMessage | ViewerRefresh | null {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const m = data as Record<string, unknown>;
  if (m.rupokViewer !== 1) return null;
  if (m.type === "goto") {
    const p = m.page;
    return typeof p === "number" && Number.isInteger(p) && p >= 0 && p < 10000 ? { type: "goto", page: p } : null;
  }
  if (m.type === "refresh") return { type: "refresh" };
  return null;
}
