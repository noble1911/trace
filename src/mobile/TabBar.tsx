import { I } from "@/components/Icon";
import { useBoardLooks } from "./boardStore";
import { replace } from "./nav";

const TABS = [
  { name: "agents", label: "Agents", Glyph: I.Agents },
  { name: "boards", label: "Boards", Glyph: I.Kanban },
] as const;

interface TabBarProps {
  shown: "agents" | "boards";
  address: string;
}

/**
 * A computer's two sides. Going between them isn't a step forward, so back from either
 * is your computers. Boards opens the one you last had open there.
 */
export function TabBar({ shown, address }: TabBarProps) {
  const open = (name: TabBarProps["shown"]) => {
    const board = useBoardLooks.getState().last[address];
    replace(name === "boards" && board ? { name: "board", address, board } : { name });
  };
  return (
    <nav className="mo-tabs" aria-label="Screens">
      {TABS.map(({ name, label, Glyph }) => (
        <button
          key={name}
          type="button"
          className="mo-tab"
          aria-current={name === shown ? "page" : undefined}
          onClick={() => name !== shown && open(name)}
        >
          <Glyph size={16} />
          {label}
        </button>
      ))}
    </nav>
  );
}
