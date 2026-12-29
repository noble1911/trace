import { useEffect } from "react";
import { create } from "zustand";
import { useMobile } from "./store";

// What a computer answered, kept so a screen shows the last answer while it asks again.

export interface Read<T> {
  value: T | null;
  /** Why the latest try failed. */
  error: string | null;
  isReading: boolean;
  /** When `value` was read. Unix ms. */
  at: number;
}

const NOTHING: Read<never> = { value: null, error: null, isReading: false, at: 0 };

/** Going back to a screen this soon shows what it had, without asking again. */
const FRESH_MS = 15_000;

export function reasonOf(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** One kind of answer. `ids` say which: a computer's address, then what's asked about. */
export function createReads<Ids extends string[], T>(ask: (...ids: Ids) => Promise<T>) {
  const useStore = create<Record<string, Read<T>>>(() => ({}));
  const latest = new Map<string, number>();
  const keyOf = (ids: Ids) => ids.join("/");
  const change = (key: string, part: Partial<Read<T>>) =>
    useStore.setState((s) => ({ [key]: { ...(s[key] ?? NOTHING), ...part } }));

  /** Ask again. An older answer never replaces a newer one. */
  async function read(...ids: Ids): Promise<void> {
    const key = keyOf(ids);
    const turn = (latest.get(key) ?? 0) + 1;
    latest.set(key, turn);
    const settle = (part: Partial<Read<T>>) => {
      if (latest.get(key) === turn) change(key, { ...part, isReading: false });
    };
    change(key, { isReading: true });
    await ask(...ids).then(
      (value) => settle({ value, error: null, at: Date.now() }),
      (e) => settle({ error: reasonOf(e) })
    );
  }

  /** Change what's shown ahead of the computer saying so. */
  function patch(ids: Ids, next: (value: T) => T): void {
    const key = keyOf(ids);
    const value = useStore.getState()[key]?.value;
    if (value) change(key, { value: next(value) });
  }

  /** The last answer, asked for again when the screen opens, returns or reconnects. */
  function useRead(isUp: boolean, ...ids: Ids): Read<T> {
    const isVisible = useMobile((s) => s.isVisible);
    const key = keyOf(ids);
    // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for `ids`, a new array each render
    useEffect(() => {
      const last = useStore.getState()[key] ?? NOTHING;
      const isFresh = !last.error && Date.now() - last.at < FRESH_MS;
      if (isUp && isVisible && !isFresh) void read(...ids);
    }, [isUp, isVisible, key]);
    return useStore((s) => s[key]) ?? NOTHING;
  }

  return { read, patch, useRead };
}

import.meta.hot?.accept(() => location.reload());
