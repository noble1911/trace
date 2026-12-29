import { Switch } from "@/components/Switch";
import { useLock } from "./lockStore";

/** The lock's setting, and what it costs. Turning it off asks for the fingerprint or PIN. */
export function LockCard() {
  const { lock, isAsking, setOn } = useLock();
  if (!lock) return null;
  return (
    <section className="mo-card">
      <h2>Lock</h2>
      {lock.hasScreenLock ? (
        <div className="mo-setting">
          <span className="mo-grow">
            Ask for your fingerprint, face or PIN
            <span className="mo-meta mo-block">
              When trace opens, and after more than a minute away. While this is on, trace is hidden
              in recent apps, and Android won't take screenshots of it.
            </span>
          </span>
          <Switch
            on={lock.on}
            label="Lock trace"
            disabled={isAsking}
            onChange={(on) => void setOn(on)}
          />
        </div>
      ) : (
        <p className="mo-note">
          This phone has no screen lock, so trace isn't locked either: anyone holding it can use
          your agents. Set a PIN or fingerprint in Android's settings and trace will ask for it.
        </p>
      )}
    </section>
  );
}
