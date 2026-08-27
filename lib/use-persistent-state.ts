"use client";

import * as React from "react";

/**
 * localStorage as an external store.
 *
 * The obvious version — `useState` plus a `useEffect` that reads storage after
 * mount — sets state during the effect body, which cascades an extra render on
 * every mount and is what `react-hooks/set-state-in-effect` warns about.
 * `useSyncExternalStore` is the supported way to read something that lives
 * outside React: the server snapshot is the fallback, so SSR and the first
 * client render agree and there is no hydration mismatch.
 */
const listeners = new Set<() => void>();

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  // Another tab writing the same key should update this one.
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

const emit = () => listeners.forEach((l) => l());

export function usePersistentState<T extends string>(
  key: string,
  fallback: T,
  isValid: (value: string) => value is T,
): [T, (value: T) => void] {
  const value = React.useSyncExternalStore(
    subscribe,
    () => {
      try {
        const raw = localStorage.getItem(key);
        return raw !== null && isValid(raw) ? raw : fallback;
      } catch {
        // Private mode or a disabled store: fall back rather than crash.
        return fallback;
      }
    },
    () => fallback, // server snapshot
  );

  const set = React.useCallback(
    (next: T) => {
      try {
        localStorage.setItem(key, next);
      } catch {
        // Quota or private mode — the value still applies for this session.
      }
      emit();
    },
    [key],
  );

  return [value as T, set];
}

/**
 * True only after hydration. Uses the same mechanism rather than a
 * `setState`-in-effect, so it does not cost an extra render pass.
 */
export const useHydrated = (): boolean =>
  React.useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );


/**
 * The same store, for a JSON value. Returns the fallback when the stored value
 * is missing or corrupt, and clears the corrupt entry so it cannot keep failing.
 */
export function usePersistentJson<T>(key: string, fallback: T): [T, (value: T) => void, () => void] {
  const raw = React.useSyncExternalStore(
    subscribe,
    () => {
      try {
        return localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    () => null,
  );

  const value = React.useMemo<T>(() => {
    if (raw === null) return fallback;
    try {
      return JSON.parse(raw) as T;
    } catch {
      // A corrupt draft must not brick the flow.
      try { localStorage.removeItem(key); } catch { /* ignore */ }
      return fallback;
    }
    // `fallback` is intentionally not a dependency: it is a literal at the call
    // site and including it would re-parse on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [raw, key]);

  const set = React.useCallback((next: T) => {
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* quota */ }
    emit();
  }, [key]);

  const clear = React.useCallback(() => {
    try { localStorage.removeItem(key); } catch { /* ignore */ }
    emit();
  }, [key]);

  return [value, set, clear];
}
