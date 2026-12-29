import { openUrl } from "@tauri-apps/plugin-opener";
import { useEffect, useState } from "react";
import { toast } from "@/app/toast";
import { type MobileNewer, mobileNewer } from "@/ipc/mobile";
import { Notice } from "./Notices";
import { reasonOf } from "./reads";
import { useMobile } from "./store";

/** Says a newer trace for Android is out, and nothing at all otherwise. */
export function UpdateNotice() {
  const isVisible = useMobile((s) => s.isVisible);
  const [newer, setNewer] = useState<MobileNewer | null>(null);

  // Again each time the app is come back to: it can stay open for days. Rust is what
  // keeps it to one look at GitHub a day.
  useEffect(() => {
    if (!isVisible) return;
    let isGone = false;
    mobileNewer().then(
      (found) => {
        if (!isGone) setNewer(found);
      },
      () => {} // Never worth saying.
    );
    return () => {
      isGone = true;
    };
  }, [isVisible]);

  if (!newer) return null;
  return (
    <Notice
      text={`trace ${newer.version} is out.`}
      isNews
      action="Get it"
      onAction={() => void openUrl(newer.page).catch((e) => toast.error(reasonOf(e)))}
    />
  );
}
