const STORAGE_KEY = "tripsplit:pending-action:v1";
const MAX_AGE_MS = 30 * 60 * 1000;

export type PendingAction =
  | { kind: "create-trip"; createdAt: number }
  | { kind: "invite"; code: string; createdAt: number };
type PendingActionInput = { kind: "create-trip" } | { kind: "invite"; code: string };

let memoryAction: PendingAction | null = null;

function isCurrent(action: PendingAction | null): action is PendingAction {
  return Boolean(action && action.createdAt <= Date.now() + 60_000 && Date.now() - action.createdAt <= MAX_AGE_MS);
}

function readStoredAction(storage: Storage): PendingAction | null {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || !("kind" in value) || !("createdAt" in value)) return null;
    const action = value as PendingAction;
    if (typeof action.createdAt !== "number" || !isCurrent(action)) return null;
    if (action.kind === "create-trip") return action;
    if (action.kind === "invite" && typeof action.code === "string" && action.code.length > 0 && action.code.length <= 128) return action;
    return null;
  } catch {
    return null;
  }
}

export function savePendingAction(action: PendingActionInput): void {
  const value = { ...action, createdAt: Date.now() } as PendingAction;
  memoryAction = value;
  const serialized = JSON.stringify(value);
  try { localStorage.setItem(STORAGE_KEY, serialized); } catch { /* Use same-tab memory fallback. */ }
  try { sessionStorage.setItem(STORAGE_KEY, serialized); } catch { /* Use same-tab memory fallback. */ }
}

export function consumePendingAction(): PendingAction | null {
  const action = getPendingAction();
  memoryAction = null;
  try { localStorage.removeItem(STORAGE_KEY); } catch { /* Best effort cleanup. */ }
  try { sessionStorage.removeItem(STORAGE_KEY); } catch { /* Best effort cleanup. */ }
  return action;
}

export function getPendingAction(): PendingAction | null {
  const storedAction = typeof localStorage === "undefined" ? null : readStoredAction(localStorage);
  const sessionAction = typeof sessionStorage === "undefined" ? null : readStoredAction(sessionStorage);
  return storedAction ?? sessionAction ?? (isCurrent(memoryAction) ? memoryAction : null);
}

export function clearPendingAction(): void {
  memoryAction = null;
  try { localStorage.removeItem(STORAGE_KEY); } catch { /* Best effort cleanup. */ }
  try { sessionStorage.removeItem(STORAGE_KEY); } catch { /* Best effort cleanup. */ }
}
