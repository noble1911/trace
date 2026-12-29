import { Switch } from "@/components/Switch";
import { type AlertSort, useAlerts } from "./alertStore";
import { MutedAgents } from "./MutedAgents";

interface AlertType {
  id: AlertSort;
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
  const { choices, setSort } = useAlerts();
  if (!choices) return null;

  const group = (title: string, types: AlertType[]) => (
    <>
      <h3 className="mo-label">{title}</h3>
      {types.map((t) => (
        <div key={t.id} className="mo-setting">
          <span className="mo-grow">
            {t.label}
            {t.hint && <span className="mo-meta mo-block">{t.hint}</span>}
          </span>
          <Switch on={choices[t.id]} label={t.label} onChange={(on) => void setSort(t.id, on)} />
        </div>
      ))}
    </>
  );
  return (
    <section className="mo-card">
      <h2>Alert me about</h2>
      {group("Needs you", NEEDS_YOU)}
      {group("Finished", FINISHED)}
      <MutedAgents />
    </section>
  );
}
