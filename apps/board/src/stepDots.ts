// The page's build steps as dots beside the pager (components/Dock.tsx).
// No DOM here, so node can test it.

/** `of` steps on the page, `at` of them shown. `groups` holds a row of dots for
 * each stepped object, in the order Next goes through them, or null when there
 * are more than `max` dots: then a count says it. */
export function stepDots(objects: { step: number; steps: number }[], max: number): { at: number; of: number; groups: boolean[][] | null } {
  const own = objects.filter((o) => o.steps > 0).map((o) => ({ steps: o.steps, at: Math.min(Math.max(o.step, 0), o.steps) }));
  const of = own.reduce((n, o) => n + o.steps, 0);
  return {
    at: own.reduce((n, o) => n + o.at, 0),
    of,
    groups: of > max ? null : own.map((o) => Array.from({ length: o.steps }, (_, i) => i < o.at)),
  };
}
