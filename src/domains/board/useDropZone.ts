import { type DragEvent, useEffect, useState } from "react";

/**
 * An element that takes a dragged card: its handlers, and whether a card is over
 * it (for the highlight). Leaving for one of its own children (another card, a
 * label) isn't leaving, so the highlight doesn't flicker as the pointer crosses
 * the cards inside. `stopPropagation` keeps a drop on an inner zone from also
 * landing on the column around it.
 */
export function useDropZone(onDrop: () => void) {
  const [over, setOver] = useState(false);
  // A drag cancelled (Esc) over the zone sends no dragleave: any drag ending clears it.
  useEffect(() => {
    if (!over) return;
    const clear = () => setOver(false);
    window.addEventListener("dragend", clear);
    window.addEventListener("drop", clear);
    return () => {
      window.removeEventListener("dragend", clear);
      window.removeEventListener("drop", clear);
    };
  }, [over]);
  const props = {
    onDragOver: (e: DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = "move";
      if (!over) setOver(true);
    },
    onDragLeave: (e: DragEvent) => {
      const to = e.relatedTarget;
      if (to instanceof Node && e.currentTarget.contains(to)) return;
      setOver(false);
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setOver(false);
      onDrop();
    },
  };
  return { over, props };
}
