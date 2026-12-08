const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";
const PRIVATE_TRIP_PATH = new RegExp(`^/trips/${UUID}/(overview|route|members|expenses|balances|analytics)$`, "i");

function hasControlCharacter(value: string) {
  return [...value].some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127);
}

/** Accept only known same-origin app destinations; no query, hash, or protocol-relative paths. */
export function safeReturnPath(value: string | null | undefined, origin = "https://tripsplit.invalid"): string | null {
  if (!value || value !== value.trim() || !value.startsWith("/") || value.startsWith("//") || value.includes("\\") || hasControlCharacter(value)) return null;
  let parsed: URL;
  try { parsed = new URL(value, origin); } catch { return null; }
  if (parsed.origin !== origin || parsed.search || parsed.hash) return null;
  let path: string;
  try { path = decodeURIComponent(parsed.pathname); } catch { return null; }
  if (path.startsWith("//") || path.includes("\\")) return null;
  if (["/dashboard", "/trips/new", "/join/pending", "/auth/update-password"].includes(path) || PRIVATE_TRIP_PATH.test(path)) return path;
  return null;
}

export function nextPathFromSearch(search: string, origin?: string): string {
  const value = new URLSearchParams(search).get("next");
  return safeReturnPath(value, origin) ?? "/dashboard";
}

export function authUrl(next: string): string {
  const safe = safeReturnPath(next) ?? "/dashboard";
  return `/login?next=${encodeURIComponent(safe)}`;
}
