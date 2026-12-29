import { useEffect } from "react";
import { toast } from "@/app/toast";
import { InlineConfirm } from "@/components/InlineConfirm";
import { Switch } from "@/components/Switch";
import { relTime } from "@/domains/prs/relTime";
import type { PairedPhone } from "@/ipc/phones";
import { PairPhone } from "./PairPhone";
import { phoneWord } from "./phoneWords";
import { usePhonesStore } from "./store";

const report = (work: Promise<void>) => void work.catch((e) => toast.error(String(e)));

function PhoneRow({ phone }: { phone: PairedPhone }) {
  const forget = usePhonesStore((s) => s.forget);
  return (
    <li className="ph-phone">
      <span className="ig-device-name">{phone.name}</span>
      <span className={phone.connected ? "ig-device-on" : "ig-device-off"}>
        {phoneWord(phone, relTime)}
      </span>
      <InlineConfirm
        label="Remove"
        message={`Remove ${phone.name}?`}
        confirmLabel="Remove"
        className="btn xs"
        size="xs"
        onConfirm={() => report(forget(phone.id))}
      />
    </li>
  );
}

// Mobile control: whether paired phones may see and run this computer's agents. Shown
// in the Tailscale card, apart from sharing this computer with other computers.
export function MobileSection() {
  const control = usePhonesStore((s) => s.control);
  const load = usePhonesStore((s) => s.load);
  const setEnabled = usePhonesStore((s) => s.setEnabled);
  const setKeepAwake = usePhonesStore((s) => s.setKeepAwake);
  const on = control?.enabled ?? false;

  useEffect(() => report(load()), [load]);

  return (
    <div className="ig-sub">
      <h3>Mobile control</h3>
      <div className="pr-switch">
        <span>Control this computer's agents from my phone</span>
        <Switch
          on={on}
          disabled={control === null}
          label="Control this computer's agents from my phone"
          onChange={(next) => report(setEnabled(next))}
        />
      </div>
      {on && (
        <>
          <div className="ig-note">
            {control?.waitingFor
              ? `Phones can't connect yet: ${control.waitingFor}.`
              : "A paired phone can read, answer, start and stop every session and ticket agent here. Keep trace open."}
          </div>
          <div className="pr-switch">
            <span>Keep this computer awake so my phone can reach it</span>
            <Switch
              on={control?.keepAwake ?? false}
              label="Keep this computer awake so my phone can reach it"
              onChange={(next) => report(setKeepAwake(next))}
            />
          </div>
          {control && control.phones.length > 0 && (
            <ul className="ig-devices">
              {control.phones.map((p) => (
                <PhoneRow key={p.id} phone={p} />
              ))}
            </ul>
          )}
          <PairPhone phoneCount={control?.phones.length ?? 0} />
        </>
      )}
    </div>
  );
}
