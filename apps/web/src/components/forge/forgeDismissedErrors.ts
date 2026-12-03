export const FORGE_DISMISSED_ERRORS_STORAGE_KEY = "harness:temple-dismissed-errors:v1";

function readStorage(): Storage | null {
  try {
    if (typeof window !== "undefined") {
      return window.localStorage ?? null;
    }
    if (typeof globalThis !== "undefined" && "localStorage" in globalThis) {
      return globalThis.localStorage ?? null;
    }
    return null;
  } catch {
    return null;
  }
}

function readAllScopes(): Map<string, Set<string>> {
  const scopes = new Map<string, Set<string>>();
  const storage = readStorage();
  if (!storage) {
    return scopes;
  }

  let raw: string | null = null;
  try {
    raw = storage.getItem(FORGE_DISMISSED_ERRORS_STORAGE_KEY);
  } catch {
    return scopes;
  }

  if (raw === null || raw.trim().length === 0) {
    return scopes;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return scopes;
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return scopes;
  }

  for (const [scope, value] of Object.entries(parsed)) {
    if (!Array.isArray(value)) {
      continue;
    }
    const validKeys = new Set<string>();
    for (const item of value) {
      if (typeof item === "string" && item.length > 0) {
        validKeys.add(item);
      }
    }
    if (validKeys.size > 0) {
      scopes.set(scope, validKeys);
    }
  }

  return scopes;
}

function writeAllScopes(scopes: Map<string, Set<string>>): void {
  const storage = readStorage();
  if (!storage) {
    return;
  }

  const serialized: Record<string, string[]> = Object.create(null);
  let hasEntries = false;
  for (const [scope, keys] of scopes) {
    if (keys.size > 0) {
      serialized[scope] = [...keys];
      hasEntries = true;
    }
  }

  try {
    if (!hasEntries && typeof storage.removeItem === "function") {
      storage.removeItem(FORGE_DISMISSED_ERRORS_STORAGE_KEY);
      return;
    }
    storage.setItem(FORGE_DISMISSED_ERRORS_STORAGE_KEY, JSON.stringify(serialized));
  } catch {
    // Storage quota or restricted iframe access must never crash the Ancient Temple view.
  }
}

/** Loads persisted dismissed-error keys for a single project scope. */
export function loadDismissedErrorKeys(projectScope: string): ReadonlySet<string> {
  const scopes = readAllScopes();
  return new Set(scopes.get(projectScope) ?? []);
}

/** Persists one dismissed-error key under `projectScope` and returns the updated key set. */
export function saveDismissedErrorKey(projectScope: string, key: string): ReadonlySet<string> {
  const scopes = readAllScopes();
  const nextKeys = new Set(scopes.get(projectScope) ?? []);
  if (key.length > 0 && !nextKeys.has(key)) {
    nextKeys.add(key);
    scopes.set(projectScope, nextKeys);
    writeAllScopes(scopes);
  }
  return nextKeys;
}

/** Removes dismissed-error keys for `projectScope` that are no longer present in `activeKeys`. */
export function pruneDismissedErrorKeys(
  projectScope: string,
  activeKeys: ReadonlySet<string>,
): ReadonlySet<string> {
  const scopes = readAllScopes();
  const existing = scopes.get(projectScope);
  if (!existing || existing.size === 0) {
    return new Set();
  }

  const kept = new Set<string>();
  for (const key of existing) {
    if (activeKeys.has(key)) {
      kept.add(key);
    }
  }

  if (kept.size === existing.size) {
    return existing;
  }

  if (kept.size === 0) {
    scopes.delete(projectScope);
  } else {
    scopes.set(projectScope, kept);
  }
  writeAllScopes(scopes);
  return kept;
}
