import { useEffect, useState } from "react";
import { toast } from "@/app/toast";
import { Switch } from "@/components/Switch";
import { type AlertChoices, mobileChoices, mobileChoose } from "@/ipc/mobile";

interface AlertType {
  id: keyof AlertChoices;
  label: string;
  hint?: string;
}

const NEEDS_YOU: AlertType[] = [
  { id: "permission", label: "Permissions", hint: "It wants to run or change something" },
  { id: "question", label: "Questions", hint: "And anything else it waits for you to do" },
  { id: "plan", label: "Plans to approve" },
];

const FINISHED: AlertType[] = [
  { id: "finished", label: "Ready", hint: "Its turn is over" },
  {
    id: "stillRunning",
    label: "Ready, with something running",
    hint: "Its turn is over, and a dev server or the like is still going",
  },
];

/** Which alerts this phone raises, by what they're about. */
export function AlertTypes() {
  const [choices, setChoices] = useState<AlertChoices | null>(null);
  useEffect(() => {
    void mobileChoices().then(setChoices);
  }, []);
  if (!choices) return null;

  const set = async (id: keyof AlertChoices, on: boolean) => {
    const next = { ...choices, [id]: on };
    setChoices(next);
    try {
      await mobileChoose(next);
    } catch (e) {
      setChoices(choices);
      toast.error(String(e));
    }
  };
  const group = (title: string, types: AlertType[]) => (
    <>
      <h3 className="mo-label">{title}</h3>
      {types.map((t) => (
        <div key={t.id} className="mo-setting">
          <span className="mo-grow">
            {t.label}
            {t.hint && <span className="mo-meta mo-block">{t.hint}</span>}
          </span>
          <Switch on={choices[t.id]} label={t.label} onChange={(on) => void set(t.id, on)} />
        </div>
      ))}
    </>
  );
  return (
    <section className="mo-card">
      <h2>Alert me about</h2>
      {group("Needs you", NEEDS_YOU)}
      {group("Finished", FINISHED)}
    </section>
  );
}
