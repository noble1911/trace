import type { PairedPhone } from "@/ipc/phones";

/** "4:07" from seconds. */
export function timeLeft(secs: number): string {
  const whole = Math.max(0, Math.ceil(secs));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/** Where a phone is: "Connected", "Seen 3h ago", or that it never came back. */
export function phoneWord(
  phone: Pick<PairedPhone, "connected" | "lastSeen">,
  ago: (iso: string) => string
): string {
  if (phone.connected) return "Connected";
  if (phone.lastSeen === null) return "Not connected yet";
  return `Seen ${ago(new Date(phone.lastSeen).toISOString())}`;
}
