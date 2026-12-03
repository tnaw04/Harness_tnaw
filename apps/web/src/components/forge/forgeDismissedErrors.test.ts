import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  FORGE_DISMISSED_ERRORS_STORAGE_KEY,
  loadDismissedErrorKeys,
  pruneDismissedErrorKeys,
  saveDismissedErrorKey,
} from "./forgeDismissedErrors";

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    clear: () => store.clear(),
    getItem: (key) => store.get(key) ?? null,
    key: (index) => [...store.keys()][index] ?? null,
    get length() {
      return store.size;
    },
    removeItem: (key) => {
      store.delete(key);
    },
    setItem: (key, value) => {
      store.set(key, value);
    },
  };
}

describe("forgeDismissedErrors", () => {
  let storage: Storage;

  beforeEach(() => {
    storage = createMemoryStorage();
    vi.stubGlobal("window", { localStorage: storage });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("uses the expected temple storage key and isolates dismissed keys per projectScope", () => {
    expect(FORGE_DISMISSED_ERRORS_STORAGE_KEY).toBe("harness:temple-dismissed-errors:v1");

    const keyA = "error:bot-1:err-1:2026-12-03T12:00:00.000Z";
    const keyB = "error:bot-1:err-9:2026-12-03T12:05:00.000Z";

    const afterSaveA = saveDismissedErrorKey("env-a:proj-1", keyA);
    expect([...afterSaveA]).toEqual([keyA]);

    const afterSaveB = saveDismissedErrorKey("env-b:proj-2", keyB);
    expect([...afterSaveB]).toEqual([keyB]);

    expect([...loadDismissedErrorKeys("env-a:proj-1")]).toEqual([keyA]);
    expect([...loadDismissedErrorKeys("env-b:proj-2")]).toEqual([keyB]);
    expect([...loadDismissedErrorKeys("env-c:proj-3")]).toEqual([]);
  });

  it("restores saved keys across reloads without hiding a newer error session key", () => {
    const oldKey = "error:bot-1:err-1:2026-12-03T12:00:00.000Z";
    const newerKey = "error:bot-1:err-2:2026-12-03T12:02:00.000Z";

    saveDismissedErrorKey("proj-reload", oldKey);

    const reloaded = loadDismissedErrorKeys("proj-reload");
    expect(reloaded.has(oldKey)).toBe(true);
    expect(reloaded.has(newerKey)).toBe(false);
  });

  it("prunes stale keys for the target scope while keeping active keys and other scopes intact", () => {
    const activeKey = "error:bot-1:err-2:2026-12-03T12:02:00.000Z";
    const staleKey = "error:bot-1:err-1:2026-12-03T12:00:00.000Z";
    const otherScopeKey = "error:bot-2:err-1:2026-12-03T12:00:00.000Z";

    saveDismissedErrorKey("proj-1", staleKey);
    saveDismissedErrorKey("proj-1", activeKey);
    saveDismissedErrorKey("proj-2", otherScopeKey);

    const setItemSpy = vi.spyOn(storage, "setItem");
    const unchanged = pruneDismissedErrorKeys("proj-1", new Set([staleKey, activeKey]));
    expect([...unchanged]).toEqual([staleKey, activeKey]);
    expect(setItemSpy).not.toHaveBeenCalled();

    const pruned = pruneDismissedErrorKeys("proj-1", new Set([activeKey]));
    expect([...pruned]).toEqual([activeKey]);
    expect([...loadDismissedErrorKeys("proj-1")]).toEqual([activeKey]);
    expect([...loadDismissedErrorKeys("proj-2")]).toEqual([otherScopeKey]);

    const emptied = pruneDismissedErrorKeys("proj-1", new Set());
    expect([...emptied]).toEqual([]);
    expect([...loadDismissedErrorKeys("proj-1")]).toEqual([]);
    expect([...loadDismissedErrorKeys("proj-2")]).toEqual([otherScopeKey]);
  });

  it("safely ignores corrupt JSON or invalid stored shapes", () => {
    storage.setItem(FORGE_DISMISSED_ERRORS_STORAGE_KEY, "{not-valid-json");
    expect([...loadDismissedErrorKeys("proj-1")]).toEqual([]);

    storage.setItem(FORGE_DISMISSED_ERRORS_STORAGE_KEY, JSON.stringify(["not-a-record"]));
    expect([...loadDismissedErrorKeys("proj-1")]).toEqual([]);

    storage.setItem(
      FORGE_DISMISSED_ERRORS_STORAGE_KEY,
      JSON.stringify({ "proj-1": [123, "", null, "valid-key"] }),
    );
    expect([...loadDismissedErrorKeys("proj-1")]).toEqual(["valid-key"]);
  });

  it("never throws when localStorage throws SecurityError or QuotaExceededError", () => {
    vi.stubGlobal("window", {
      localStorage: {
        getItem: () => {
          throw new DOMException("Access denied", "SecurityError");
        },
        setItem: () => {
          throw new DOMException("Quota exceeded", "QuotaExceededError");
        },
        removeItem: () => {
          throw new DOMException("Access denied", "SecurityError");
        },
      },
    });

    expect(() => loadDismissedErrorKeys("proj-1")).not.toThrow();
    expect([...loadDismissedErrorKeys("proj-1")]).toEqual([]);

    const saved = saveDismissedErrorKey("proj-1", "error:bot-1:err-1:2026-12-03T12:00:00.000Z");
    expect([...saved]).toEqual(["error:bot-1:err-1:2026-12-03T12:00:00.000Z"]);

    expect(() => pruneDismissedErrorKeys("proj-1", new Set())).not.toThrow();
    expect([...pruneDismissedErrorKeys("proj-1", new Set())]).toEqual([]);

    vi.stubGlobal("window", {
      get localStorage(): Storage {
        throw new DOMException("Storage getter blocked", "SecurityError");
      },
    });
    expect([...loadDismissedErrorKeys("proj-1")]).toEqual([]);
    expect([...saveDismissedErrorKey("proj-1", "k1")]).toEqual(["k1"]);
  });
});
