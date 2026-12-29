import { cancelScan, scanCode } from "@/ipc/mobile";

export interface Scan {
  /** The code, or null if the user backed out. */
  found: Promise<string | null>;
  cancel: () => void;
}

/** Scan a code, until one is found, `cancel`, or Android's Back. */
export function startScan(): Scan {
  // The plugin never answers a scan that's cancelled, so this side ends it.
  let end = () => {};
  const ended = new Promise<null>((resolve) => {
    end = () => resolve(null);
  });
  const cancel = () => {
    end();
    void cancelScan();
  };
  // Back closes the app from its only page, so give it one to go back from.
  let wentBack = false;
  const onBack = () => {
    wentBack = true;
    cancel();
  };
  history.pushState(null, "");
  window.addEventListener("popstate", onBack);
  const found = Promise.race([scanCode(), ended]).finally(() => {
    window.removeEventListener("popstate", onBack);
    if (!wentBack) history.back();
  });
  return { found, cancel };
}
