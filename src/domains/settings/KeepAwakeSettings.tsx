import { useEffect, useState } from "react";
import { Switch } from "@/components/Switch";
import {
  CHAT_SLEEP_CHOICES,
  chatSleepMinutes,
  setChatSleepMinutes,
} from "@/domains/agent/defaults";
import { getKeepAwake, setKeepAwake } from "@/ipc/keepAwake";
import { SettingRow } from "./SettingRow";
import { SettingSection } from "./SettingSection";

// Settings → Agents → While agents run. The keep-awake switch is saved backend-side,
// where the hold on the computer starts and ends; this only reads and flips it. The
// sleep delay is the renderer's own (`agentChat/sleep.ts` reads it each sweep).
export function KeepAwakeSettings() {
  // On by default, so it reads as on until the saved answer arrives.
  const [on, setOn] = useState(true);
  const [sleepAfter, setSleepAfter] = useState(chatSleepMinutes);

  useEffect(() => {
    getKeepAwake()
      .then(setOn)
      .catch(() => {});
  }, []);

  const chooseSleep = (next: number) => {
    setSleepAfter(next);
    setChatSleepMinutes(next);
  };

  const choose = (next: boolean) => {
    setOn(next);
    setKeepAwake(next).catch(() => setOn(!next));
  };

  return (
    <SettingSection
      title="While agents run"
      desc="How trace treats this computer while work is going."
    >
      <SettingRow
        label="Keep this computer awake while agents run"
        hint="The display can still sleep. Sleep resumes once no agent is running."
      >
        <Switch on={on} onChange={choose} label="Keep this computer awake while agents run" />
      </SettingRow>
      <SettingRow
        label="Put idle chat agents to sleep"
        hint="A chat agent left Ready this long ends its process to free memory. It stays Ready, and your next message wakes it on the same conversation. One with a shell or task in the background stays up."
      >
        <select
          aria-label="Put idle chat agents to sleep"
          value={sleepAfter}
          onChange={(e) => chooseSleep(Number(e.target.value))}
        >
          {CHAT_SLEEP_CHOICES.map((m) => (
            <option key={m} value={m}>
              {m === 0 ? "Never" : `After ${m} minutes`}
            </option>
          ))}
        </select>
      </SettingRow>
    </SettingSection>
  );
}
