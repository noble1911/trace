import { Bar } from "./Bar";
import { goBack } from "./nav";
import { PairForm } from "./PairForm";
import { useMobile } from "./store";

/** Pair with another computer. */
export function AddMachineScreen() {
  const refresh = useMobile((s) => s.refresh);
  return (
    <div className="mo-screen">
      <Bar title="Add a machine" />
      <div className="mo-page">
        <PairForm onPaired={() => void refresh().then(goBack)} />
      </div>
    </div>
  );
}
