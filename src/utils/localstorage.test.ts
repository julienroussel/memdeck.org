import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { subscribeToAppReset } from "./app-reset";

const mockNotifyLocalDbCorruption = vi.fn<(key: string) => void>();
const mockReportLocalDbNotifyFailed =
  vi.fn<(key: string, cause: unknown) => void>();

vi.mock("./localstorage-telemetry", () => ({
  notifyLocalDbCorruption: mockNotifyLocalDbCorruption,
  reportLocalDbNotifyFailed: mockReportLocalDbNotifyFailed,
}));

const { getStoredValue, probeStoredValue, useLocalDb } = await import(
  "./localstorage"
);

const isString = (value: unknown): value is string => typeof value === "string";

const isNumber = (value: unknown): value is number => typeof value === "number";

const isBool = (value: unknown): value is boolean => typeof value === "boolean";

const isNumberArray = (value: unknown): value is number[] =>
  Array.isArray(value) && value.every((v) => typeof v === "number");

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((v) => typeof v === "string");

interface TestObj {
  name: string;
  value: number;
}
const isTestObj = (value: unknown): value is TestObj =>
  typeof value === "object" &&
  value !== null &&
  "name" in value &&
  "value" in value &&
  typeof value.name === "string" &&
  typeof value.value === "number";

const isPositiveNumber = (value: unknown): value is number =>
  typeof value === "number" && value > 0;

const mockGetItem = vi.fn<(key: string) => string | null>();
const stubGetItem = (): void => {
  vi.stubGlobal("localStorage", { getItem: mockGetItem });
};
const storeValue = (value: unknown): void => {
  mockGetItem.mockReturnValue(
    value === undefined ? null : JSON.stringify(value)
  );
};

describe("getStoredValue", () => {
  beforeEach(stubGetItem);

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("returns stored value when it exists", () => {
    storeValue("stored-value");

    const result = getStoredValue("test-key", "default", isString);

    expect(result).toBe("stored-value");
    expect(mockGetItem).toHaveBeenCalledWith("test-key");
  });

  it("returns default value when stored value is undefined", () => {
    storeValue(undefined);

    const result = getStoredValue("test-key", "default", isString);

    expect(result).toBe("default");
  });

  it("returns default value when stored value is null", () => {
    storeValue(null);

    const result = getStoredValue("test-key", "default", isString);

    expect(result).toBe("default");
  });

  it("returns stored number value", () => {
    storeValue(42);

    const result = getStoredValue("test-key", 0, isNumber);

    expect(result).toBe(42);
  });

  it("returns stored boolean value", () => {
    storeValue(true);

    const result = getStoredValue("test-key", false, isBool);

    expect(result).toBe(true);
  });

  it("returns stored object value", () => {
    const storedObject = { name: "test", value: 123 };
    storeValue(storedObject);

    const result = getStoredValue(
      "test-key",
      { name: "", value: 0 },
      isTestObj
    );

    expect(result).toEqual(storedObject);
  });

  it("returns stored array value", () => {
    const storedArray = [1, 2, 3];
    storeValue(storedArray);

    const result = getStoredValue("test-key", [], isNumberArray);

    expect(result).toEqual([1, 2, 3]);
  });

  it("returns default value when localStorage.getItem throws", () => {
    mockGetItem.mockImplementation(() => {
      throw new Error("Storage error");
    });

    const result = getStoredValue("test-key", "default", isString);

    expect(result).toBe("default");
  });

  it("logs warning in dev mode when error occurs", () => {
    const originalDev = import.meta.env.DEV;
    import.meta.env.DEV = true;

    const consoleWarnSpy = vi.spyOn(console, "warn").mockImplementation(() => {
      // Suppress console output
    });

    mockGetItem.mockImplementation(() => {
      throw new Error("Storage error");
    });

    getStoredValue("test-key", "default", isString);

    expect(consoleWarnSpy).toHaveBeenCalledWith(
      '[localStorage] Failed to read key "test-key":',
      expect.any(Error)
    );

    consoleWarnSpy.mockRestore();
    import.meta.env.DEV = originalDev;
  });

  it("preserves false as a valid stored value", () => {
    storeValue(false);

    const result = getStoredValue("test-key", true, isBool);

    expect(result).toBe(false);
  });

  it("preserves zero as a valid stored value", () => {
    storeValue(0);

    const result = getStoredValue("test-key", 100, isNumber);

    expect(result).toBe(0);
  });

  it("preserves empty string as a valid stored value", () => {
    storeValue("");

    const result = getStoredValue("test-key", "default", isString);

    expect(result).toBe("");
  });

  it("preserves empty array as a valid stored value", () => {
    storeValue([]);

    const result = getStoredValue("test-key", [1, 2, 3], isNumberArray);

    expect(result).toEqual([]);
  });
});

describe("getStoredValue with validate", () => {
  beforeEach(stubGetItem);

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("returns stored value when validator passes", () => {
    storeValue("valid-string");

    const result = getStoredValue("test-key", "default", isString);

    expect(result).toBe("valid-string");
  });

  it("returns default value when validator rejects stored value", () => {
    storeValue(42);

    const result = getStoredValue("test-key", "default", isString);

    expect(result).toBe("default");
  });

  it("returns default value when stored number fails a stricter validator", () => {
    storeValue(-5);

    const result = getStoredValue("test-key", 1, isPositiveNumber);

    expect(result).toBe(1);
  });

  it("returns stored number when it passes a stricter validator", () => {
    storeValue(10);

    const result = getStoredValue("test-key", 1, isPositiveNumber);

    expect(result).toBe(10);
  });

  it("returns default value when stored value is undefined with validator", () => {
    storeValue(undefined);

    const result = getStoredValue("test-key", "default", isString);

    expect(result).toBe("default");
  });

  it("returns default value when stored value is null with validator", () => {
    storeValue(null);

    const result = getStoredValue("test-key", "default", isString);

    expect(result).toBe("default");
  });

  it("returns default value when localStorage.getItem throws with validator", () => {
    mockGetItem.mockImplementation(() => {
      throw new Error("Storage error");
    });

    const result = getStoredValue("test-key", "default", isString);

    expect(result).toBe("default");
  });

  it("logs warning in dev mode when validation fails", () => {
    const originalDev = import.meta.env.DEV;
    import.meta.env.DEV = true;

    const consoleWarnSpy = vi.spyOn(console, "warn").mockImplementation(() => {
      // Suppress console output
    });

    storeValue(123);

    getStoredValue("test-key", "default", isString);

    expect(consoleWarnSpy).toHaveBeenCalledWith(
      '[localStorage] Validation failed for key "test-key":',
      123
    );

    consoleWarnSpy.mockRestore();
    import.meta.env.DEV = originalDev;
  });

  it("does not call validator when stored value is undefined", () => {
    storeValue(undefined);

    // vi.fn cannot carry a type-predicate signature, which getStoredValue requires.
    const validator = vi.fn(() => true) as unknown as (
      value: unknown
    ) => value is string;

    getStoredValue("test-key", "default", validator);

    expect(validator).not.toHaveBeenCalled();
  });

  it("does not call validator when stored value is null", () => {
    storeValue(null);

    // vi.fn cannot carry a type-predicate signature, which getStoredValue requires.
    const validator = vi.fn(() => true) as unknown as (
      value: unknown
    ) => value is string;

    getStoredValue("test-key", "default", validator);

    expect(validator).not.toHaveBeenCalled();
  });

  it("works with object validators", () => {
    const isSettings = (
      value: unknown
    ): value is { theme: string; fontSize: number } =>
      typeof value === "object" &&
      value !== null &&
      "theme" in value &&
      "fontSize" in value &&
      typeof value.theme === "string" &&
      typeof value.fontSize === "number";

    storeValue({
      fontSize: 14,
      theme: "dark",
    });

    const result = getStoredValue(
      "settings",
      { fontSize: 12, theme: "light" },
      isSettings
    );

    expect(result).toEqual({ fontSize: 14, theme: "dark" });
  });

  it("rejects invalid object shape with object validator", () => {
    const isSettings = (
      value: unknown
    ): value is { theme: string; fontSize: number } =>
      typeof value === "object" &&
      value !== null &&
      "theme" in value &&
      "fontSize" in value &&
      typeof value.theme === "string" &&
      typeof value.fontSize === "number";

    storeValue({
      fontSize: "not-a-number",
      theme: 123,
    });

    const result = getStoredValue(
      "settings",
      { fontSize: 12, theme: "light" },
      isSettings
    );

    expect(result).toEqual({ fontSize: 12, theme: "light" });
  });

  it("preserves falsy values that pass validation", () => {
    storeValue(0);

    const result = getStoredValue("test-key", 100, isNumber);

    expect(result).toBe(0);
  });

  it("preserves empty string that passes validation", () => {
    storeValue("");

    const result = getStoredValue("test-key", "default", isString);

    expect(result).toBe("");
  });
});

describe("probeStoredValue", () => {
  beforeEach(stubGetItem);

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("returns { status: 'valid' } when stored value passes validation", () => {
    storeValue("ok");

    const probe = probeStoredValue("test-key", isString);

    expect(probe).toEqual({ status: "valid", value: "ok" });
  });

  it("returns { status: 'absent' } when stored value is undefined", () => {
    storeValue(undefined);

    const probe = probeStoredValue("test-key", isString);

    expect(probe).toEqual({ status: "absent" });
  });

  it("returns { status: 'absent' } when stored value is null", () => {
    storeValue(null);

    const probe = probeStoredValue("test-key", isString);

    expect(probe).toEqual({ status: "absent" });
  });

  it("returns { status: 'corrupt' } when stored value fails validation", () => {
    storeValue(123);

    const probe = probeStoredValue("test-key", isString);

    expect(probe).toEqual({ raw: 123, status: "corrupt" });
  });

  it("returns { status: 'read-error', error } when localStorage.getItem throws", () => {
    const readError = new Error("SecurityError: ITP read denied");
    mockGetItem.mockImplementation(() => {
      throw readError;
    });

    const probe = probeStoredValue("test-key", isString);

    expect(probe).toEqual({ error: readError, status: "read-error" });
  });

  it("returns { status: 'read-error', error } when accessing window.localStorage itself throws", () => {
    const accessError = new DOMException("Access denied", "SecurityError");
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get: () => {
        throw accessError;
      },
    });

    const probe = probeStoredValue("test-key", isString);

    expect(probe).toEqual({ error: accessError, status: "read-error" });
  });

  it("logs a DEV warning when the read throws", () => {
    const originalDev = import.meta.env.DEV;
    import.meta.env.DEV = true;

    const consoleWarnSpy = vi.spyOn(console, "warn").mockImplementation(() => {
      // Suppress console output
    });

    mockGetItem.mockImplementation(() => {
      throw new Error("Storage error");
    });

    probeStoredValue("test-key", isString);

    expect(consoleWarnSpy).toHaveBeenCalledWith(
      '[localStorage] Failed to read key "test-key":',
      expect.any(Error)
    );

    consoleWarnSpy.mockRestore();
    import.meta.env.DEV = originalDev;
  });
});

// happy-dom here exposes `window.localStorage` as a plain `{}` without the
// Storage methods, so each test stubs an in-memory one.
describe("useLocalDb", () => {
  let store: Record<string, string>;
  let getItemMock: ReturnType<typeof vi.fn>;
  let setItemMock: ReturnType<typeof vi.fn>;
  let removeItemMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    store = {};
    getItemMock = vi.fn((k: string) => (k in store ? store[k] : null));
    setItemMock = vi.fn((k: string, v: string) => {
      store[k] = String(v);
    });
    removeItemMock = vi.fn((k: string) => {
      delete store[k];
    });
    vi.stubGlobal("localStorage", {
      clear: () => {
        for (const k of Object.keys(store)) {
          delete store[k];
        }
      },
      getItem: getItemMock,
      key: (i: number) => Object.keys(store)[i] ?? null,
      get length() {
        return Object.keys(store).length;
      },
      removeItem: removeItemMock,
      setItem: setItemMock,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  describe("read path", () => {
    it("returns defaultValue when the key is absent", () => {
      const { result } = renderHook(() =>
        useLocalDb("missing", "default", isString)
      );
      expect(result.current[0]).toBe("default");
    });

    it("returns the parsed stored value when validation passes", () => {
      window.localStorage.setItem("k", JSON.stringify("hello"));
      const { result } = renderHook(() => useLocalDb("k", "default", isString));
      expect(result.current[0]).toBe("hello");
    });

    it("returns defaultValue when stored bytes fail the type guard", () => {
      window.localStorage.setItem("k", JSON.stringify(42));
      const { result } = renderHook(() => useLocalDb("k", "default", isString));
      expect(result.current[0]).toBe("default");
    });

    it("returns defaultValue when stored bytes are malformed JSON", () => {
      window.localStorage.setItem("k", "{not valid");
      const { result } = renderHook(() => useLocalDb("k", "default", isString));
      expect(result.current[0]).toBe("default");
    });

    it("returns defaultValue when localStorage.getItem throws (storage-blocked environments)", () => {
      getItemMock.mockImplementation(() => {
        throw new DOMException("Access denied", "SecurityError");
      });
      const onCorrupt = vi.fn();

      const { result } = renderHook(() =>
        useLocalDb("k", "default", isString, { onCorrupt })
      );

      expect(result.current[0]).toBe("default");
      expect(onCorrupt).not.toHaveBeenCalled();
    });

    it("works with number type", () => {
      window.localStorage.setItem("counter", JSON.stringify(42));
      const { result } = renderHook(() => useLocalDb("counter", 0, isNumber));
      expect(result.current[0]).toBe(42);
    });

    it("works with boolean type", () => {
      window.localStorage.setItem("enabled", JSON.stringify(true));
      const { result } = renderHook(() => useLocalDb("enabled", false, isBool));
      expect(result.current[0]).toBe(true);
    });

    it("works with object type", () => {
      const stored = { name: "test", value: 123 };
      window.localStorage.setItem("settings", JSON.stringify(stored));
      const { result } = renderHook(() =>
        useLocalDb("settings", { name: "", value: 0 }, isTestObj)
      );
      expect(result.current[0]).toEqual(stored);
    });

    it("works with array type", () => {
      window.localStorage.setItem("items", JSON.stringify(["a", "b"]));
      const { result } = renderHook(() =>
        useLocalDb<string[]>("items", [], isStringArray)
      );
      expect(result.current[0]).toEqual(["a", "b"]);
    });
  });

  describe("mount-time corrupt blob preservation (issue #639)", () => {
    type Rec = Record<string, number>;
    const isRec = (v: unknown): v is Rec =>
      typeof v === "object" && v !== null && !Array.isArray(v);

    it("does not overwrite a typeguard-failing JSON blob on mount", () => {
      const corrupt = JSON.stringify("garbage-not-a-record");
      window.localStorage.setItem("k", corrupt);

      renderHook(() => useLocalDb<Rec>("k", {}, isRec));

      expect(window.localStorage.getItem("k")).toBe(corrupt);
    });

    it("does not overwrite a malformed JSON blob on mount", () => {
      const garbage = "{not valid json";
      window.localStorage.setItem("k", garbage);

      renderHook(() => useLocalDb("k", "default", isString));

      expect(window.localStorage.getItem("k")).toBe(garbage);
    });

    it("does not write defaultValue to disk when the key is absent", () => {
      renderHook(() => useLocalDb("missing", "default", isString));

      expect(window.localStorage.getItem("missing")).toBeNull();
    });

    it("does not overwrite the corrupt blob across many re-renders", () => {
      const corrupt = JSON.stringify(42);
      window.localStorage.setItem("k", corrupt);

      const { rerender } = renderHook(() =>
        useLocalDb("k", "default", isString)
      );
      for (let i = 0; i < 10; i += 1) {
        rerender();
      }

      expect(window.localStorage.getItem("k")).toBe(corrupt);
    });
  });

  describe("onCorrupt callback", () => {
    it("does not invoke onCorrupt when the stored value is valid", () => {
      window.localStorage.setItem("k", JSON.stringify("ok"));
      const onCorrupt = vi.fn();

      renderHook(() => useLocalDb("k", "default", isString, { onCorrupt }));

      expect(onCorrupt).not.toHaveBeenCalled();
    });

    it("does not invoke onCorrupt when the stored value is absent", () => {
      const onCorrupt = vi.fn();

      renderHook(() => useLocalDb("k", "default", isString, { onCorrupt }));

      expect(onCorrupt).not.toHaveBeenCalled();
    });

    it("invokes onCorrupt with the parsed value when validation fails", () => {
      window.localStorage.setItem("k", JSON.stringify(123));
      const onCorrupt = vi.fn();

      renderHook(() => useLocalDb("k", "default", isString, { onCorrupt }));

      expect(onCorrupt).toHaveBeenCalledTimes(1);
      expect(onCorrupt).toHaveBeenCalledWith("k", 123);
    });

    it("invokes onCorrupt with the raw bytes on JSON.parse failure", () => {
      const garbage = "{not valid json";
      window.localStorage.setItem("k", garbage);
      const onCorrupt = vi.fn();

      renderHook(() => useLocalDb("k", "default", isString, { onCorrupt }));

      expect(onCorrupt).toHaveBeenCalledTimes(1);
      expect(onCorrupt).toHaveBeenCalledWith("k", garbage);
    });

    it("does not throw when no onCorrupt is provided on a corrupt blob", () => {
      window.localStorage.setItem("k", JSON.stringify(123));

      expect(() =>
        renderHook(() => useLocalDb("k", "default", isString))
      ).not.toThrow();
    });

    it("fires onCorrupt only once across many re-renders for the same corrupt key", () => {
      window.localStorage.setItem("k", JSON.stringify(123));
      const onCorrupt = vi.fn();

      const { rerender } = renderHook(() =>
        useLocalDb("k", "default", isString, { onCorrupt })
      );
      for (let i = 0; i < 20; i += 1) {
        rerender();
      }

      expect(onCorrupt).toHaveBeenCalledTimes(1);
      expect(onCorrupt).toHaveBeenCalledWith("k", 123);
    });

    it("re-fires onCorrupt when the key changes to another corrupt blob", () => {
      window.localStorage.setItem("key-a", JSON.stringify(1));
      window.localStorage.setItem("key-b", JSON.stringify(2));
      const onCorrupt = vi.fn();

      const { rerender } = renderHook(
        ({ k }: { k: string }) =>
          useLocalDb(k, "default", isString, { onCorrupt }),
        { initialProps: { k: "key-a" } }
      );

      rerender({ k: "key-b" });

      expect(onCorrupt).toHaveBeenCalledTimes(2);
      expect(onCorrupt).toHaveBeenNthCalledWith(1, "key-a", 1);
      expect(onCorrupt).toHaveBeenNthCalledWith(2, "key-b", 2);
    });

    it("invokes onCorrupt with the thrown error when the validator itself throws (read-error branch)", () => {
      window.localStorage.setItem("k", JSON.stringify({ ok: true }));
      const validatorError = new TypeError("validator boom");
      const validateThrows = (_v: unknown): _v is string => {
        throw validatorError;
      };
      const onCorrupt = vi.fn();

      renderHook(() =>
        useLocalDb("k", "default", validateThrows, { onCorrupt })
      );

      expect(onCorrupt).toHaveBeenCalledTimes(1);
      expect(onCorrupt).toHaveBeenCalledWith("k", validatorError);
    });
  });

  describe("setter (probedSetValue)", () => {
    it("writes the JSON-serialized value to localStorage", () => {
      const { result } = renderHook(() => useLocalDb("k", "default", isString));

      result.current[1]("next-value");

      expect(window.localStorage.getItem("k")).toBe(
        JSON.stringify("next-value")
      );
    });

    it("supports function-updater form with prev = current parsed value", () => {
      window.localStorage.setItem("counter", JSON.stringify(10));
      const { result } = renderHook(() =>
        useLocalDb<number>("counter", 0, isNumber)
      );

      result.current[1]((prev) => prev + 5);

      expect(window.localStorage.getItem("counter")).toBe(JSON.stringify(15));
    });

    it("function-updater receives defaultValue when the key is absent", () => {
      const { result } = renderHook(() =>
        useLocalDb<number>("counter", 7, isNumber)
      );

      result.current[1]((prev) => prev * 2);

      expect(window.localStorage.getItem("counter")).toBe(JSON.stringify(14));
    });

    it("dispatches a same-tab CustomEvent on a successful write", () => {
      const listener = vi.fn<(event: Event) => void>();
      window.addEventListener("memdeck-localstorage", listener);
      try {
        const { result } = renderHook(() =>
          useLocalDb("k", "default", isString)
        );

        result.current[1]("next");

        expect(listener).toHaveBeenCalledTimes(1);
        const event = listener.mock.calls[0]?.[0];
        if (!(event instanceof CustomEvent)) {
          throw new Error(
            "expected memdeck-localstorage event to be a CustomEvent"
          );
        }
        expect(event.detail).toEqual({ key: "k" });
      } finally {
        window.removeEventListener("memdeck-localstorage", listener);
      }
    });

    it("returns a stable setter reference across re-renders for the same key", () => {
      const { result, rerender } = renderHook(() =>
        useLocalDb("k", "default", isString)
      );
      const [, initial] = result.current;

      rerender();
      rerender();

      expect(result.current[1]).toBe(initial);
    });

    it("returns a new setter when the key changes", () => {
      const { result, rerender } = renderHook(
        ({ k }: { k: string }) => useLocalDb(k, "default", isString),
        { initialProps: { k: "a" } }
      );
      const [, initial] = result.current;

      rerender({ k: "b" });

      expect(result.current[1]).not.toBe(initial);
    });

    it("fires onSuccess (not onWriteFailed) when a same-tab listener throws after a successful write", () => {
      const onSuccess = vi.fn();
      const onWriteFailed = vi.fn();
      const throwingListener = (): void => {
        throw new Error("listener boom");
      };
      window.addEventListener("memdeck-localstorage", throwingListener);
      try {
        const { result } = renderHook(() =>
          useLocalDb("k", "default", isString, { onWriteFailed })
        );

        expect(() =>
          result.current[1]("next-value", { onSuccess })
        ).not.toThrow();

        expect(window.localStorage.getItem("k")).toBe(
          JSON.stringify("next-value")
        );
        expect(onSuccess).toHaveBeenCalledTimes(1);
        expect(onWriteFailed).not.toHaveBeenCalled();
      } finally {
        window.removeEventListener("memdeck-localstorage", throwingListener);
      }
    });
  });

  // Security: every other test still passes if the reviver is dropped or its
  // key list shortened, because only the prototype chain is poisoned.
  describe("safeJsonReviver / prototype pollution", () => {
    type Bag = Record<string, unknown>;
    const isBag = (value: unknown): value is Bag =>
      typeof value === "object" && value !== null && !Array.isArray(value);

    it("strips a top-level `__proto__` key without polluting Object.prototype", () => {
      window.localStorage.setItem(
        "k",
        '{"__proto__":{"polluted":"yes"},"a":1}'
      );

      const { result } = renderHook(() => useLocalDb<Bag>("k", {}, isBag));
      const [parsed] = result.current;

      // `Object.keys`, not `in`: `in` walks the prototype chain.
      expect(Object.keys(parsed)).not.toContain("polluted");
      expect(parsed.polluted).toBeUndefined();
      expect(parsed.a).toBe(1);
      // A fresh object must not inherit `polluted` from Object.prototype.
      const fresh: Bag = {};
      expect(fresh.polluted).toBeUndefined();
    });

    it("strips a nested `__proto__` key", () => {
      window.localStorage.setItem(
        "k",
        '{"a":{"__proto__":{"polluted":"yes"},"b":2}}'
      );

      const { result } = renderHook(() => useLocalDb<Bag>("k", {}, isBag));
      const [parsed] = result.current;
      const inner = parsed.a;
      if (!isBag(inner)) {
        throw new Error("Expected `a` to be a nested object");
      }

      expect(Object.keys(inner)).not.toContain("polluted");
      expect(inner.polluted).toBeUndefined();
      expect(inner.b).toBe(2);
      const fresh: Bag = {};
      expect(fresh.polluted).toBeUndefined();
    });

    it("strips `constructor` and `prototype` keys at any depth", () => {
      window.localStorage.setItem(
        "k",
        '{"constructor":{"prototype":{"polluted":"yes"}},"prototype":"top","x":42}'
      );

      const { result } = renderHook(() => useLocalDb<Bag>("k", {}, isBag));
      const [parsed] = result.current;

      // `Object.keys`: `"constructor" in parsed` is true through inheritance.
      const ownKeys = Object.keys(parsed);
      expect(ownKeys).not.toContain("constructor");
      expect(ownKeys).not.toContain("prototype");
      expect(parsed.x).toBe(42);
      const fresh: Bag = {};
      expect(fresh.polluted).toBeUndefined();
    });

    it("preserves array elements (integer keys never match the strip list)", () => {
      window.localStorage.setItem("items", JSON.stringify([1, 2, 3]));

      const { result } = renderHook(() =>
        useLocalDb<number[]>("items", [], isNumberArray)
      );

      expect(result.current[0]).toEqual([1, 2, 3]);
    });
  });

  describe("setter overwrites a corrupt blob (reset-on-write)", () => {
    it("overwrites a typeguard-failing blob when the consumer calls the setter", () => {
      window.localStorage.setItem("k", JSON.stringify(42));
      const { result } = renderHook(() => useLocalDb("k", "default", isString));

      result.current[1]("recovered");

      expect(window.localStorage.getItem("k")).toBe(
        JSON.stringify("recovered")
      );
    });

    it("overwrites an unparseable blob when the consumer calls the setter", () => {
      window.localStorage.setItem("k", "{not valid");
      const { result } = renderHook(() => useLocalDb("k", "default", isString));

      result.current[1]("recovered");

      expect(window.localStorage.getItem("k")).toBe(
        JSON.stringify("recovered")
      );
    });

    it("function-updater receives defaultValue (not the corrupt parsed value) when the on-disk blob is corrupt", () => {
      window.localStorage.setItem("counter", JSON.stringify("not a number"));
      const { result } = renderHook(() =>
        useLocalDb<number>("counter", 7, isNumber)
      );

      result.current[1]((prev) => prev + 1);

      expect(window.localStorage.getItem("counter")).toBe(JSON.stringify(8));
    });
  });

  describe("removeValue", () => {
    it("removes the key from localStorage", () => {
      window.localStorage.setItem("k", JSON.stringify("v"));
      const { result } = renderHook(() => useLocalDb("k", "default", isString));

      result.current[2]();

      expect(window.localStorage.getItem("k")).toBeNull();
    });

    it("dispatches the same-tab CustomEvent so peer subscribers re-read", () => {
      window.localStorage.setItem("k", JSON.stringify("v"));
      const listener = vi.fn<(event: Event) => void>();
      window.addEventListener("memdeck-localstorage", listener);
      try {
        const { result } = renderHook(() =>
          useLocalDb("k", "default", isString)
        );

        result.current[2]();

        expect(listener).toHaveBeenCalledTimes(1);
        const event = listener.mock.calls[0]?.[0];
        if (!(event instanceof CustomEvent)) {
          throw new Error(
            "expected memdeck-localstorage event to be a CustomEvent"
          );
        }
        expect(event.detail).toEqual({ key: "k" });
      } finally {
        window.removeEventListener("memdeck-localstorage", listener);
      }
    });

    it("does not throw when removeItem itself throws", () => {
      window.localStorage.setItem("k", JSON.stringify("v"));
      removeItemMock.mockImplementation(() => {
        throw new DOMException("removeItem blocked", "SecurityError");
      });
      const { result } = renderHook(() => useLocalDb("k", "default", isString));

      expect(() => result.current[2]()).not.toThrow();
    });
  });

  describe("reactivity", () => {
    it("updates same-tab peer subscribers when one consumer writes", () => {
      const { result } = renderHook(() => ({
        a: useLocalDb("k", "default", isString),
        b: useLocalDb("k", "default", isString),
      }));

      expect(result.current.a[0]).toBe("default");
      expect(result.current.b[0]).toBe("default");

      act(() => {
        result.current.a[1]("hello");
      });

      expect(result.current.a[0]).toBe("hello");
      expect(result.current.b[0]).toBe("hello");
    });

    it("updates on a cross-tab `storage` event", () => {
      const { result } = renderHook(() => useLocalDb("k", "default", isString));
      expect(result.current[0]).toBe("default");

      act(() => {
        window.localStorage.setItem("k", JSON.stringify("from-other-tab"));
        window.dispatchEvent(
          new StorageEvent("storage", {
            key: "k",
            newValue: JSON.stringify("from-other-tab"),
            storageArea: window.localStorage,
          })
        );
      });

      expect(result.current[0]).toBe("from-other-tab");
    });

    it("falls back to defaultValue when storage.clear() arrives via storage event (key === null)", () => {
      window.localStorage.setItem("k", JSON.stringify("hello"));
      const { result } = renderHook(() => useLocalDb("k", "default", isString));
      expect(result.current[0]).toBe("hello");

      act(() => {
        window.localStorage.removeItem("k");
        window.dispatchEvent(
          new StorageEvent("storage", {
            key: null,
            newValue: null,
            storageArea: window.localStorage,
          })
        );
      });

      expect(result.current[0]).toBe("default");
    });

    it("forwards another tab's clear as an app reset before any later storage listener runs", () => {
      renderHook(() => useLocalDb("k", "default", isString));
      const onReset = vi.fn();
      const resetsSeenByNextListener: number[] = [];
      const nextListener = (): void => {
        resetsSeenByNextListener.push(onReset.mock.calls.length);
      };
      window.addEventListener("storage", nextListener);
      const unsubscribe = subscribeToAppReset(onReset);

      act(() => {
        window.dispatchEvent(
          new StorageEvent("storage", {
            key: null,
            storageArea: window.localStorage,
          })
        );
      });
      unsubscribe();
      window.removeEventListener("storage", nextListener);

      expect(resetsSeenByNextListener).toEqual([1]);
      expect(onReset).toHaveBeenCalledOnce();
    });
  });

  describe("cross-tab corruption preserves in-memory state (issue #628)", () => {
    interface Rec {
      a: number;
      b: number;
    }
    const isRec = (value: unknown): value is Rec =>
      typeof value === "object" &&
      value !== null &&
      "a" in value &&
      "b" in value &&
      typeof value.a === "number" &&
      typeof value.b === "number";

    const fireCrossTabRaw = (key: string, bytes: string): void => {
      window.localStorage.setItem(key, bytes);
      window.dispatchEvent(
        new StorageEvent("storage", {
          key,
          newValue: bytes,
          storageArea: window.localStorage,
        })
      );
    };

    beforeEach(() => {
      mockNotifyLocalDbCorruption.mockClear();
      mockReportLocalDbNotifyFailed.mockClear();
    });

    it("preserves the in-memory value across a cross-tab corrupt write (read side)", () => {
      window.localStorage.setItem("k", JSON.stringify("user-edit"));
      const { result } = renderHook(() => useLocalDb("k", "default", isString));
      expect(result.current[0]).toBe("user-edit");

      act(() => {
        fireCrossTabRaw("k", "{not valid json");
      });

      expect(result.current[0]).toBe("user-edit");
    });

    it("preserves in-memory state for a functional setter's `prev` after cross-tab corruption (write side)", () => {
      const initial: Rec = { a: 1, b: 2 };
      window.localStorage.setItem("rec", JSON.stringify(initial));

      const { result } = renderHook(() =>
        useLocalDb<Rec>("rec", { a: 0, b: 0 }, isRec)
      );

      act(() => {
        fireCrossTabRaw("rec", "{not valid json");
      });

      act(() => {
        result.current[1]((prev) => ({ ...prev, a: 99 }));
      });

      const persisted: unknown = JSON.parse(
        window.localStorage.getItem("rec") ?? "null"
      );
      expect(persisted).toEqual({ a: 99, b: 2 });
    });

    it("does not toast on a mount-time corrupt blob", () => {
      window.localStorage.setItem("k", "{not valid json");

      renderHook(() => useLocalDb("k", "default", isString));

      expect(mockNotifyLocalDbCorruption).not.toHaveBeenCalled();
    });

    it("toasts once on a valid→corrupt cross-tab transition", () => {
      window.localStorage.setItem("k", JSON.stringify("ok"));
      renderHook(() => useLocalDb("k", "default", isString));

      expect(mockNotifyLocalDbCorruption).not.toHaveBeenCalled();

      act(() => {
        fireCrossTabRaw("k", "{not valid json");
      });

      expect(mockNotifyLocalDbCorruption).toHaveBeenCalledTimes(1);
      expect(mockNotifyLocalDbCorruption).toHaveBeenCalledWith("k");
    });

    it("does not re-toast on consecutive corrupt events without an intervening valid", () => {
      window.localStorage.setItem("k", JSON.stringify("ok"));
      renderHook(() => useLocalDb("k", "default", isString));

      act(() => {
        fireCrossTabRaw("k", "{bad-1");
      });
      act(() => {
        fireCrossTabRaw("k", "{bad-2");
      });
      act(() => {
        fireCrossTabRaw("k", "{bad-3");
      });

      expect(mockNotifyLocalDbCorruption).toHaveBeenCalledTimes(1);
    });

    it("re-toasts after a corrupt→valid→corrupt sequence", () => {
      window.localStorage.setItem("k", JSON.stringify("ok"));
      renderHook(() => useLocalDb("k", "default", isString));

      act(() => {
        fireCrossTabRaw("k", "{bad-1");
      });
      expect(mockNotifyLocalDbCorruption).toHaveBeenCalledTimes(1);

      act(() => {
        fireCrossTabRaw("k", JSON.stringify("recovered"));
      });
      expect(mockNotifyLocalDbCorruption).toHaveBeenCalledTimes(1);

      act(() => {
        fireCrossTabRaw("k", "{bad-2");
      });
      expect(mockNotifyLocalDbCorruption).toHaveBeenCalledTimes(2);
    });

    it("does not toast on an absent→corrupt sequence (cross-tab clear() then cross-tab corrupt write)", () => {
      window.localStorage.setItem("k", JSON.stringify("ok"));
      renderHook(() => useLocalDb("k", "default", isString));

      act(() => {
        window.localStorage.removeItem("k");
        window.dispatchEvent(
          new StorageEvent("storage", {
            key: null,
            newValue: null,
            storageArea: window.localStorage,
          })
        );
      });
      expect(mockNotifyLocalDbCorruption).not.toHaveBeenCalled();

      act(() => {
        fireCrossTabRaw("k", "{not valid json");
      });
      expect(mockNotifyLocalDbCorruption).not.toHaveBeenCalled();
    });

    it("does not toast on a cross-tab `clear()` (absent), and falls back to defaultValue", () => {
      window.localStorage.setItem("k", JSON.stringify("user-edit"));
      const { result } = renderHook(() => useLocalDb("k", "default", isString));
      expect(result.current[0]).toBe("user-edit");

      act(() => {
        window.localStorage.removeItem("k");
        window.dispatchEvent(
          new StorageEvent("storage", {
            key: null,
            newValue: null,
            storageArea: window.localStorage,
          })
        );
      });

      expect(result.current[0]).toBe("default");
      expect(mockNotifyLocalDbCorruption).not.toHaveBeenCalled();
    });

    it("still invokes `onCorrupt` on the valid→corrupt transition (telemetry semantics preserved)", () => {
      window.localStorage.setItem("k", JSON.stringify("ok"));
      const onCorrupt = vi.fn();
      renderHook(() => useLocalDb("k", "default", isString, { onCorrupt }));
      expect(onCorrupt).not.toHaveBeenCalled();

      act(() => {
        fireCrossTabRaw("k", "{bad");
      });

      expect(onCorrupt).toHaveBeenCalledTimes(1);
      expect(onCorrupt).toHaveBeenCalledWith("k", "{bad");
    });

    it("does not surface the previous key's last-known-valid value when `key` changes to a corrupt blob (read side)", () => {
      window.localStorage.setItem("key-a", JSON.stringify("from-a"));
      window.localStorage.setItem("key-b", "{not valid json");

      const { result, rerender } = renderHook(
        ({ k }: { k: string }) => useLocalDb(k, "default", isString),
        { initialProps: { k: "key-a" } }
      );
      expect(result.current[0]).toBe("from-a");

      rerender({ k: "key-b" });

      expect(result.current[0]).toBe("default");
    });

    it("does not fire the toast when `key` changes from a valid blob to a key whose blob is corrupt", () => {
      window.localStorage.setItem("key-a", JSON.stringify("from-a"));
      window.localStorage.setItem("key-b", "{not valid json");

      const { rerender } = renderHook(
        ({ k }: { k: string }) => useLocalDb(k, "default", isString),
        { initialProps: { k: "key-a" } }
      );
      expect(mockNotifyLocalDbCorruption).not.toHaveBeenCalled();

      rerender({ k: "key-b" });

      expect(mockNotifyLocalDbCorruption).not.toHaveBeenCalled();
    });

    it("does not feed the previous key's last-known-valid value to a functional setter when the new key's blob is corrupt", () => {
      const initial: Rec = { a: 1, b: 2 };
      window.localStorage.setItem("key-a", JSON.stringify(initial));
      window.localStorage.setItem("key-b", "{not valid json");

      const { result, rerender } = renderHook(
        ({ k }: { k: string }) => useLocalDb<Rec>(k, { a: 0, b: 0 }, isRec),
        { initialProps: { k: "key-a" } }
      );

      rerender({ k: "key-b" });

      act(() => {
        result.current[1]((prev) => ({ ...prev, a: 99 }));
      });

      const persisted: unknown = JSON.parse(
        window.localStorage.getItem("key-b") ?? "null"
      );
      expect(persisted).toEqual({ a: 99, b: 0 });
    });

    it("preserves the in-memory value across a cross-tab read-error event (validator throws)", () => {
      window.localStorage.setItem("k", JSON.stringify("user-edit"));
      const validatorError = new TypeError("validator boom");
      let throwOnNext = false;
      // Throws only after mount, so a valid value is cached first; otherwise
      // only the mount-time path runs.
      const validateMaybeThrows = (value: unknown): value is string => {
        if (throwOnNext) {
          throw validatorError;
        }
        return typeof value === "string";
      };

      const { result } = renderHook(() =>
        useLocalDb("k", "default", validateMaybeThrows)
      );
      expect(result.current[0]).toBe("user-edit");

      throwOnNext = true;
      act(() => {
        fireCrossTabRaw("k", JSON.stringify("post-image"));
      });

      expect(result.current[0]).toBe("user-edit");
    });

    it("toasts on a valid→read-error cross-tab transition (validator throws)", () => {
      window.localStorage.setItem("k", JSON.stringify("user-edit"));
      let throwOnNext = false;
      const validateMaybeThrows = (value: unknown): value is string => {
        if (throwOnNext) {
          throw new TypeError("validator boom");
        }
        return typeof value === "string";
      };

      renderHook(() => useLocalDb("k", "default", validateMaybeThrows));
      expect(mockNotifyLocalDbCorruption).not.toHaveBeenCalled();

      throwOnNext = true;
      act(() => {
        fireCrossTabRaw("k", JSON.stringify("post-image"));
      });

      expect(mockNotifyLocalDbCorruption).toHaveBeenCalledTimes(1);
      expect(mockNotifyLocalDbCorruption).toHaveBeenCalledWith("k");
    });

    it("uses the latest in-memory value as `prev` for a functional setter when the setter's own re-read hits read-error", () => {
      const initial: Rec = { a: 1, b: 2 };
      window.localStorage.setItem("rec", JSON.stringify(initial));
      let throwOnNext = false;
      const validateMaybeThrows = (value: unknown): value is Rec => {
        if (throwOnNext) {
          throw new TypeError("validator boom");
        }
        return isRec(value);
      };

      const { result } = renderHook(() =>
        useLocalDb<Rec>("rec", { a: 0, b: 0 }, validateMaybeThrows)
      );

      throwOnNext = true;
      act(() => {
        fireCrossTabRaw("rec", JSON.stringify({ a: "tampered" }));
      });

      // `throwOnNext` stays true so the setter's own re-read takes the
      // read-error branch, not the corrupt one.
      act(() => {
        result.current[1]((prev) => ({ ...prev, a: 99 }));
      });

      const persisted: unknown = JSON.parse(
        window.localStorage.getItem("rec") ?? "null"
      );
      expect(persisted).toEqual({ a: 99, b: 2 });
    });

    it("re-fires the toast on corrupt→valid→corrupt while `onCorrupt` stays once (asymmetry pin)", () => {
      window.localStorage.setItem("k", JSON.stringify("ok"));
      const onCorrupt = vi.fn();
      renderHook(() => useLocalDb("k", "default", isString, { onCorrupt }));

      act(() => {
        fireCrossTabRaw("k", "{bad-1");
      });
      expect(mockNotifyLocalDbCorruption).toHaveBeenCalledTimes(1);
      expect(onCorrupt).toHaveBeenCalledTimes(1);

      act(() => {
        fireCrossTabRaw("k", JSON.stringify("recovered"));
      });

      act(() => {
        fireCrossTabRaw("k", "{bad-2");
      });

      expect(mockNotifyLocalDbCorruption).toHaveBeenCalledTimes(2);
      expect(onCorrupt).toHaveBeenCalledTimes(1);
    });

    it("does not pollute `latestValidRef` with corrupt-probe data (valid → corrupt → valid')", () => {
      window.localStorage.setItem("k", JSON.stringify("first-valid"));
      const { result } = renderHook(() => useLocalDb("k", "default", isString));
      expect(result.current[0]).toBe("first-valid");

      act(() => {
        fireCrossTabRaw("k", "{not valid json");
      });
      expect(result.current[0]).toBe("first-valid");

      act(() => {
        fireCrossTabRaw("k", JSON.stringify("second-valid"));
      });
      expect(result.current[0]).toBe("second-valid");

      act(() => {
        fireCrossTabRaw("k", "{another corrupt blob");
      });
      expect(result.current[0]).toBe("second-valid");
    });

    it("uses the most recent setter-written value (not the mount-time value) as `latestValid` after multiple writes", () => {
      const initial: Rec = { a: 1, b: 2 };
      window.localStorage.setItem("rec", JSON.stringify(initial));

      const { result } = renderHook(() =>
        useLocalDb<Rec>("rec", { a: 0, b: 0 }, isRec)
      );

      act(() => {
        result.current[1]({ a: 10, b: 20 });
      });
      act(() => {
        result.current[1]({ a: 100, b: 200 });
      });

      act(() => {
        fireCrossTabRaw("rec", "{not valid json");
      });

      act(() => {
        result.current[1]((prev) => ({ ...prev, a: 999 }));
      });

      const persisted: unknown = JSON.parse(
        window.localStorage.getItem("rec") ?? "null"
      );
      expect(persisted).toEqual({ a: 999, b: 200 });
    });

    it("preserves both peer subscribers' in-memory values when a cross-tab corrupt event fires", () => {
      window.localStorage.setItem("k", JSON.stringify("seed"));

      const { result } = renderHook(() => ({
        a: useLocalDb("k", "default", isString),
        b: useLocalDb("k", "default", isString),
      }));
      expect(result.current.a[0]).toBe("seed");
      expect(result.current.b[0]).toBe("seed");

      act(() => {
        fireCrossTabRaw("k", "{not valid json");
      });

      expect(result.current.a[0]).toBe("seed");
      expect(result.current.b[0]).toBe("seed");
      // One call per instance: the notification's `id` dedups them in the UI.
      expect(mockNotifyLocalDbCorruption).toHaveBeenCalledTimes(2);
    });

    it('does not toast on a cross-tab targeted removal (`event.key === "k"`, `newValue === null`)', () => {
      window.localStorage.setItem("k", JSON.stringify("user-edit"));
      const { result } = renderHook(() => useLocalDb("k", "default", isString));
      expect(result.current[0]).toBe("user-edit");

      act(() => {
        window.localStorage.removeItem("k");
        window.dispatchEvent(
          new StorageEvent("storage", {
            key: "k",
            newValue: null,
            storageArea: window.localStorage,
          })
        );
      });

      expect(result.current[0]).toBe("default");
      expect(mockNotifyLocalDbCorruption).not.toHaveBeenCalled();
    });

    it("clears `wasValid` BEFORE invoking `notifyLocalDbCorruption` so a throw doesn't pin re-toast on every subsequent probe", () => {
      const consoleWarnSpy = vi
        .spyOn(console, "warn")
        .mockImplementation(() => {
          // Intentionally swallow the dev-only warn from the wrapper's catch.
        });
      try {
        mockNotifyLocalDbCorruption.mockImplementationOnce(() => {
          throw new Error("notifications provider not mounted");
        });
        window.localStorage.setItem("k", JSON.stringify("ok"));
        renderHook(() => useLocalDb("k", "default", isString));

        act(() => {
          fireCrossTabRaw("k", "{bad-1");
        });
        expect(mockNotifyLocalDbCorruption).toHaveBeenCalledTimes(1);

        // Different bytes, so the snapshot changes and the effect runs again.
        act(() => {
          fireCrossTabRaw("k", "{bad-2");
        });
        expect(mockNotifyLocalDbCorruption).toHaveBeenCalledTimes(1);
        expect(mockReportLocalDbNotifyFailed).toHaveBeenCalledTimes(1);
        expect(mockReportLocalDbNotifyFailed).toHaveBeenCalledWith(
          "k",
          expect.any(Error)
        );
      } finally {
        consoleWarnSpy.mockRestore();
      }
    });

    it("does not fire the toast when `key` changes to a key whose blob triggers a read-error (validator throws)", () => {
      let throwForKey: string | null = null;
      const validateMaybeThrows = (value: unknown): value is string => {
        if (throwForKey !== null) {
          throw new TypeError("validator boom");
        }
        return typeof value === "string";
      };

      window.localStorage.setItem("key-a", JSON.stringify("from-a"));
      window.localStorage.setItem("key-b", JSON.stringify("from-b"));

      const { rerender } = renderHook(
        ({ k }: { k: string }) => useLocalDb(k, "default", validateMaybeThrows),
        { initialProps: { k: "key-a" } }
      );
      expect(mockNotifyLocalDbCorruption).not.toHaveBeenCalled();

      throwForKey = "key-b";
      rerender({ k: "key-b" });

      expect(mockNotifyLocalDbCorruption).not.toHaveBeenCalled();
    });

    it("preserves each peer subscriber's last-known-valid value independently when one peer wrote fresh state before a cross-tab corrupt event", () => {
      window.localStorage.setItem("k", JSON.stringify("seed"));

      const { result } = renderHook(() => ({
        a: useLocalDb("k", "default", isString),
        b: useLocalDb("k", "default", isString),
      }));

      act(() => {
        result.current.a[1]("fresh-from-a");
      });
      expect(result.current.a[0]).toBe("fresh-from-a");
      expect(result.current.b[0]).toBe("fresh-from-a");

      act(() => {
        fireCrossTabRaw("k", "{not valid json");
      });

      expect(result.current.a[0]).toBe("fresh-from-a");
      expect(result.current.b[0]).toBe("fresh-from-a");
    });
  });

  describe("write failures", () => {
    const quotaError = (): DOMException =>
      new DOMException("quota", "QuotaExceededError");

    it("forwards quota errors to onWriteFailed", () => {
      const onWriteFailed = vi.fn();
      const err = quotaError();
      setItemMock.mockImplementation(() => {
        throw err;
      });

      const { result } = renderHook(() =>
        useLocalDb("k", "default", isString, { onWriteFailed })
      );

      result.current[1]("next");

      expect(onWriteFailed).toHaveBeenCalledTimes(1);
      expect(onWriteFailed).toHaveBeenCalledWith("k", err);
    });

    it("dedup: fires onWriteFailed once across consecutive failures for the same key", () => {
      const onWriteFailed = vi.fn();
      setItemMock.mockImplementation(() => {
        throw quotaError();
      });

      const { result } = renderHook(() =>
        useLocalDb("k", "default", isString, { onWriteFailed })
      );

      result.current[1]("a");
      result.current[1]("b");
      result.current[1]("c");

      expect(onWriteFailed).toHaveBeenCalledTimes(1);
      expect(setItemMock).toHaveBeenCalledTimes(3);
    });

    it("re-fires after a successful write resets the streak", () => {
      const onWriteFailed = vi.fn();
      setItemMock
        .mockImplementationOnce(() => {
          throw quotaError();
        })
        .mockImplementationOnce(() => {
          // The second write succeeds.
        })
        .mockImplementationOnce(() => {
          throw quotaError();
        });

      const { result } = renderHook(() =>
        useLocalDb("k", "default", isString, { onWriteFailed })
      );

      result.current[1]("a");
      result.current[1]("b");
      result.current[1]("c");

      expect(onWriteFailed).toHaveBeenCalledTimes(2);
    });

    it("dedup resets when the key changes", () => {
      const onWriteFailed = vi.fn();
      setItemMock.mockImplementation(() => {
        throw quotaError();
      });

      const { result, rerender } = renderHook(
        ({ k }: { k: string }) =>
          useLocalDb(k, "default", isString, { onWriteFailed }),
        { initialProps: { k: "key-a" } }
      );

      result.current[1]("x");
      rerender({ k: "key-b" });
      result.current[1]("y");

      expect(onWriteFailed).toHaveBeenCalledTimes(2);
      expect(onWriteFailed).toHaveBeenNthCalledWith(
        1,
        "key-a",
        expect.any(Error)
      );
      expect(onWriteFailed).toHaveBeenNthCalledWith(
        2,
        "key-b",
        expect.any(Error)
      );
    });

    it("does not throw when no onWriteFailed callback is provided", () => {
      setItemMock.mockImplementation(() => {
        throw quotaError();
      });

      const { result } = renderHook(() => useLocalDb("k", "default", isString));

      expect(() => result.current[1]("next")).not.toThrow();
      expect(() => result.current[1]("again")).not.toThrow();
    });

    it("isolates onWriteFailed exceptions: setter does not throw and dedup latch is still set", () => {
      const onWriteFailed = vi.fn(() => {
        throw new Error("notifications provider not mounted");
      });
      setItemMock.mockImplementation(() => {
        throw quotaError();
      });

      const { result } = renderHook(() =>
        useLocalDb("k", "default", isString, { onWriteFailed })
      );

      expect(() => result.current[1]("next")).not.toThrow();
      expect(() => result.current[1]("again")).not.toThrow();

      expect(onWriteFailed).toHaveBeenCalledTimes(1);
    });

    it("does not fire onSuccess when the write throws", () => {
      const onSuccess = vi.fn();
      const onWriteFailed = vi.fn();
      setItemMock.mockImplementation(() => {
        throw quotaError();
      });

      const { result } = renderHook(() =>
        useLocalDb("k", "default", isString, { onWriteFailed })
      );

      result.current[1]("next", { onSuccess });

      expect(onSuccess).not.toHaveBeenCalled();
      expect(onWriteFailed).toHaveBeenCalledTimes(1);
    });

    it("isolates onSuccess exceptions: setter does not throw and onWriteFailed is not invoked", () => {
      const onSuccess = vi.fn(() => {
        throw new Error("downstream emit threw");
      });
      const onWriteFailed = vi.fn();

      const { result } = renderHook(() =>
        useLocalDb("k", "default", isString, { onWriteFailed })
      );

      expect(() => result.current[1]("next", { onSuccess })).not.toThrow();
      expect(onSuccess).toHaveBeenCalledTimes(1);
      expect(onWriteFailed).not.toHaveBeenCalled();
    });
  });

  describe("onSuccess", () => {
    it("fires once per successful setter call", () => {
      const onSuccess = vi.fn();
      const { result } = renderHook(() => useLocalDb("k", "default", isString));

      result.current[1]("next", { onSuccess });

      expect(onSuccess).toHaveBeenCalledTimes(1);
    });
  });
});
