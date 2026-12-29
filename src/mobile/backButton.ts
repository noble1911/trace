import { mobileLeave, onMobileBack } from "@/ipc/mobile";
import { useLock } from "./lockStore";
import { goBack } from "./nav";

// Android's back button and gesture. Left to itself the WebView skips a screen nobody
// touched, so back from an agent an alert opened would close the app instead of showing
// the list behind it.

/** What lies over the screen, in the order it's drawn: menus, sheets and pictures. */
const OVER = '[aria-modal="true"], .pop-menu-pop';

/** Whether a screen lies behind this one; what Android says where the page can't tell. */
function hasScreenBehind(said: boolean): boolean {
  const { navigation } = window as { navigation?: { canGoBack?: unknown } };
  return typeof navigation?.canGoBack === "boolean" ? navigation.canGoBack : said;
}

function pressBack(said: boolean): void {
  // The screens behind the lock stay as they were left.
  if (!useLock.getState().lock?.locked) {
    const over = [...document.querySelectorAll(OVER)].pop();
    if (over) {
      over.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      return;
    }
    if (hasScreenBehind(said)) {
      goBack();
      return;
    }
  }
  void mobileLeave();
}

/** Take over Android's back, until the returned function is called. */
export function watchBack(): () => void {
  const watching = onMobileBack(pressBack);
  return () => void watching.then((stop) => stop());
}
