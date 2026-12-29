import { I } from "@/components/Icon";
import { type MobileMachine, mobileAskNotifications, mobileAskUnrestricted } from "@/ipc/mobile";
import { useMobile } from "./store";

/** What would stop an alert reaching you, said at the top of the first screen. */
export function AlertNotice() {
  const ready = useMobile((s) => s.ready);
  if (!ready) return null;
  if (!ready.notifications) {
    return (
      <Notice
        text="Alerts are off: this phone can't tell you when an agent needs you."
        action="Turn on"
        onAction={() => void mobileAskNotifications()}
      />
    );
  }
  if (!ready.unrestricted) {
    return (
      <Notice
        text="Alerts may stop while the phone is idle, unless trace may run in the background."
        action="Allow"
        onAction={() => void mobileAskUnrestricted()}
      />
    );
  }
  return null;
}

/** Why what's shown may be old. */
export function MachineNotice({ machine }: { machine: MobileMachine }) {
  if (machine.status === "connected") return null;
  if (machine.status === "connecting") return <Notice text={`Connecting to ${machine.name}…`} />;
  // The system's own words for a lost connection say nothing here: its card has them.
  const { detail } = machine;
  const why = detail && !/error/i.test(detail) ? detail : `Can't reach ${machine.name}`;
  return <Notice text={`${why.replace(/\.$/, "")}. Still trying.`} />;
}

interface NoticeProps {
  text: string;
  action?: string;
  onAction?: () => void;
  /** Good to know, rather than something wrong. */
  isNews?: boolean;
}

export function Notice({ text, action, onAction, isNews = false }: NoticeProps) {
  return (
    <div className="mo-notice" role="status">
      {isNews ? <I.Download size={14} /> : <I.Alert size={14} />}
      <span className="mo-grow">{text}</span>
      {action && (
        <button type="button" className="btn sm" onClick={onAction}>
          {action}
        </button>
      )}
    </div>
  );
}
