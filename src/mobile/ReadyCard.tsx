import { Switch } from "@/components/Switch";
import {
  type MobileReadiness,
  mobileAskNotifications,
  mobileAskUnrestricted,
  mobileHoldAwake,
} from "@/ipc/mobile";

interface ReadyCardProps {
  ready: MobileReadiness;
  onChange: () => void;
}

/** What Android has to allow before an alert can arrive with the screen off. */
export function ReadyCard({ ready, onChange }: ReadyCardProps) {
  return (
    <section className="mo-card">
      <h2>Alerts</h2>
      <div className="mo-setting">
        <span className="mo-grow">Show notifications</span>
        {ready.notifications ? (
          <span className="mo-meta">Allowed</span>
        ) : (
          <button type="button" className="btn" onClick={() => void mobileAskNotifications()}>
            Allow
          </button>
        )}
      </div>
      <div className="mo-setting">
        <span className="mo-grow">Stay connected while the phone is idle</span>
        {ready.unrestricted ? (
          <span className="mo-meta">Allowed</span>
        ) : (
          <button type="button" className="btn" onClick={() => void mobileAskUnrestricted()}>
            Allow
          </button>
        )}
      </div>
      <div className="mo-setting">
        <span className="mo-grow">
          Keep the processor awake
          <span className="mo-meta mo-block">Only if alerts arrive late. Uses more battery.</span>
        </span>
        <Switch
          on={ready.holdingAwake}
          label="Keep the processor awake"
          onChange={(on) => void mobileHoldAwake(on).then(onChange)}
        />
      </div>
    </section>
  );
}
