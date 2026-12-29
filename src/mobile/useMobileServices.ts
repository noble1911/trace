import { useEffect } from "react";
import {
  type MobileChatEvent,
  mobileLook,
  mobileOpened,
  onMobileChanged,
  onMobileChat,
  onMobileOpened,
} from "@/ipc/mobile";
import { useAlerts } from "./alertStore";
import { applyChat } from "./chatFeed";
import { go, type Screen } from "./nav";
import { applyScreen } from "./screenFeed";
import { useMobile } from "./store";
import { applyTranscript } from "./transcriptFeed";

/** Each screen takes what's about the thing it has open. */
function applyEvent(address: string, event: MobileChatEvent): void {
  applyChat(address, event);
  applyTranscript(address, event);
  applyScreen(address, event);
}

/** The agent a tapped alert was about, if one was. */
async function showOpened(): Promise<void> {
  const agent = await mobileOpened();
  if (agent) go({ name: "agent", ...agent });
}

/** What runs whatever the screen: the backend's events, and telling it what's shown. */
export function useMobileServices(screen: Screen): void {
  const isVisible = useMobile((s) => s.isVisible);

  useEffect(() => {
    const { show, refresh, setVisible } = useMobile.getState();
    const stops = [
      onMobileChanged(show),
      onMobileChat(applyEvent),
      onMobileOpened(() => void showOpened()),
    ];
    // It may have been hidden and shown behind the lock, with nothing here to notice.
    setVisible(document.visibilityState === "visible");
    void refresh();
    void showOpened();
    void useAlerts.getState().load();
    const look = () => {
      const on = document.visibilityState === "visible";
      setVisible(on);
      if (on) void refresh();
    };
    // Android's own prompts cover the app without hiding it: read again after one.
    const back = () => void refresh();
    document.addEventListener("visibilitychange", look);
    window.addEventListener("focus", back);
    return () => {
      for (const stop of stops) void stop.then((s) => s());
      document.removeEventListener("visibilitychange", look);
      window.removeEventListener("focus", back);
    };
  }, []);

  const address = "address" in screen ? screen.address : null;
  const workspaceId = "workspaceId" in screen ? screen.workspaceId : null;
  useEffect(() => {
    const agent = address && workspaceId ? { address, workspaceId } : null;
    void mobileLook(isVisible, agent);
  }, [isVisible, address, workspaceId]);
}
