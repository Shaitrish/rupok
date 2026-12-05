// The partner registry (spec/partner-panel.md, "Trust model"): the learning
// platforms whose panel Rupok may dock beside the board. Teachers cannot add
// origins; platforms are added by pull request, here AND in the desktop
// app's copy (apps/desktop/src/partner.rs, `PARTNERS`), which enforces the
// same origins in the panel's webview.
//
// Pure data and helpers: no DOM, so test/partner.test.ts runs it in Node.

export interface PartnerEntry {
  /** Stable id ("course37"): settings, agent ops and the desktop registry use it. */
  id: string;
  /** Display name; also attributes its board edits ("Course37: Rahim"). */
  name: string;
  /** The panel's origin, `https://host`, no trailing slash. */
  origin: string;
  /** The panel's path on that origin. */
  path: string;
  /** Other HTTPS origins the panel may navigate to, to sign in. */
  signIn: string[];
  /** A local panel for the partner's developers, used only in dev builds. */
  devOrigin?: string;
  /** One line under its name in Settings → Partners. */
  blurb: string;
  /** What it can do once turned on (the teacher's consent text). */
  canRead: string[];
  /** What "Can add to the board" adds. */
  canWrite: string[];
}

export const PARTNERS: readonly PartnerEntry[] = [
  {
    id: "course37",
    name: "Course37",
    origin: "https://admin.course37.com",
    path: "/rupok-panel",
    // Course37 signs in on its own origin.
    signIn: [],
    devOrigin: "http://localhost:3132",
    blurb: "Live classes: chat, attendance, raised hands, live quizzes and read-aloud, beside your board.",
    canRead: [
      "See the lesson's title, its pages and the page you are on",
      "Make pictures of your slides for your students (with your ink)",
      "Read the questions in quiz cards on your slides and run them",
      "Show a count on its button, small notices and a status chip",
    ],
    canWrite: [
      "Add notes (a student's question) to the board",
      "Show and add a student's ink when you give them the pen",
    ],
  },
];

export function partnerById(id: string | undefined | null): PartnerEntry | undefined {
  return PARTNERS.find((p) => p.id === id);
}

/** Vite's env in the board build; absent under Node (tests). */
function env(): Record<string, string | boolean | undefined> {
  try {
    return ((import.meta as any).env ?? {}) as Record<string, string | boolean | undefined>;
  } catch {
    return {};
  }
}

/**
 * The panel URL to load. Dev builds only: `VITE_RUPOK_PARTNER_URL` may point
 * at the partner's local panel, and only on its registered dev origin
 * (e.g. http://localhost:3132/rupok-panel). Release builds always use the
 * registry URL. `query` is appended (theme, language).
 */
export function panelUrl(p: PartnerEntry, query: Record<string, string> = {}, e = env()): string {
  let base = `${p.origin}${p.path}`;
  const override = e.DEV === true ? e.VITE_RUPOK_PARTNER_URL : undefined;
  if (typeof override === "string" && p.devOrigin) {
    try {
      const u = new URL(override);
      if (u.origin === p.devOrigin && (u.pathname === p.path || u.pathname.startsWith(`${p.path}/`))) base = `${u.origin}${u.pathname}`;
    } catch { /* not a URL: ignore */ }
  }
  const q = new URLSearchParams(query).toString();
  return q ? `${base}?${q}` : base;
}

/** The exact origin a panel URL is served from (postMessage target and check). */
export function originOf(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return "";
  }
}

/** Is `url` this partner's panel page (registry origin, or its dev origin in
 * dev builds; the panel path or below)? Mirrors partner.rs `panel_url_ok`. */
export function isPanelUrl(p: PartnerEntry, url: string, dev = env().DEV === true): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.username || u.password) return false;
  const okOrigin = (u.protocol === "https:" && u.origin === p.origin) || (dev && !!p.devOrigin && u.origin === p.devOrigin);
  return okOrigin && (u.pathname === p.path || u.pathname.startsWith(`${p.path}/`));
}
