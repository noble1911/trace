import { useEffect, useRef, useState } from "react";
import { I } from "@/components/Icon";
import { Spinner } from "@/components/Spinner";
import { mobileFetch } from "@/ipc/mobile";
import { Bar } from "./Bar";
import { boards, useBoardLooks } from "./boardStore";
import { MachineNotice } from "./Notices";
import { goBack } from "./nav";
import { reasonOf } from "./reads";
import { useMachine } from "./store";

interface AddCardScreenProps {
  address: string;
  board: string;
  /** The column it was opened from, by name. */
  column: string;
}

/** Add a card to one of trace's own boards. */
export function AddCardScreen({ address, board: boardKey, column: from }: AddCardScreenProps) {
  const machine = useMachine(address);
  const isUp = machine?.status === "connected";
  const { value: board } = boards.useRead(isUp, address, boardKey);
  const [title, setTitle] = useState("");
  const [detail, setDetail] = useState("");
  const [column, setColumn] = useState(from);
  const [isAdding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isHere = useRef(false);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);

  const add = async () => {
    setAdding(true);
    setError(null);
    try {
      await mobileFetch(address, {
        type: "addCard",
        board: boardKey,
        column,
        title: title.trim(),
        detail: detail.trim(),
      });
      void boards.read(address, boardKey);
      // The board opens on the column it went to, so it's there to see.
      useBoardLooks.getState().look(address, boardKey, { column });
      if (isHere.current) goBack();
    } catch (e) {
      setError(reasonOf(e));
      setAdding(false);
    }
  };

  const columns = board?.columns.map((c) => c.name) ?? [from];
  return (
    <div className="mo-screen">
      <Bar title="Add a card" detail={board?.name} />
      {machine && <MachineNotice machine={machine} />}
      <form
        className="mo-page mo-form"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <div className="field">
          <label htmlFor="card-title">Title</label>
          <input
            id="card-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            disabled={isAdding}
          />
        </div>
        <div className="field">
          <label htmlFor="card-detail">Description</label>
          <textarea
            id="card-detail"
            className="mo-task"
            value={detail}
            onChange={(e) => setDetail(e.target.value)}
            disabled={isAdding}
          />
        </div>
        <div className="field">
          <label htmlFor="card-column">Column</label>
          <select
            id="card-column"
            className="mo-select"
            value={column}
            onChange={(e) => setColumn(e.target.value)}
            disabled={isAdding}
          >
            {columns.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </div>
        {error && (
          <p className="mo-error" role="alert">
            {error}
          </p>
        )}
        <button
          type="submit"
          className="btn primary mo-wide"
          disabled={!isUp || isAdding || !title.trim()}
        >
          {isAdding ? <Spinner /> : <I.Plus size={14} />}
          {isAdding ? "Adding…" : "Add card"}
        </button>
      </form>
    </div>
  );
}
