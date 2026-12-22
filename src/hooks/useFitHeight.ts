import { type RefObject, useLayoutEffect } from "react";

/**
 * Keeps a textarea as tall as its text, so all of it shows. Measured when `text`
 * changes and when the box's width does: a box that mounts in a panel still sliding
 * open wraps its placeholder to a letter a line, and would keep that height.
 */
export function useFitHeight(ref: RefObject<HTMLTextAreaElement | null>, text: string): void {
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-measure whenever the text changes
  useLayoutEffect(() => {
    if (ref.current) fit(ref.current);
  }, [ref, text]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let width = el.clientWidth;
    const ro = new ResizeObserver(() => {
      // Only a new width: the height is what `fit` sets.
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      fit(el);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
}

function fit(el: HTMLTextAreaElement): void {
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight}px`;
}
