import { useEffect } from "react";
import {
  mobileLook,
  mobileOpened,
  onMobileChanged,
  onMobileChat,
  onMobileOpened,
} from "@/ipc/mobile";
import { applyChat } from "./chatFeed";
import { go, type Screen } from "./nav";
import { useMobile } from "./store";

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
      onMobileChat(applyChat),
      onMobileOpened(() => void showOpened()),
    ];
    void refresh();
    void showOpened();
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
