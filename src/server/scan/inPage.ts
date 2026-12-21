/**
 * Functions passed to Playwright are stringified and run in the page.
 * tsx rewrites named functions with a Node-only `__name` helper, which throws in the page.
 * `new Function` keeps the source exactly as written.
 */
export function inPage<T>(params: string[], body: string): T {
  return new Function(...params, body) as T;
}
