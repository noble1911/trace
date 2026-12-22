import { ImageStrip } from "./ImageStrip";
import { ItemView } from "./ItemView";
import { withImageRuns } from "./imageViews";
import type { ChatItem } from "./projection";

/** A conversation's items in order, the images the agent looked at gathered into strips. */
export function DrawnItems({ items }: { items: readonly ChatItem[] }) {
  return withImageRuns(items).map((d) =>
    d.type === "images" ? (
      <ImageStrip key={d.id} images={d.images} running={d.running} />
    ) : (
      <ItemView key={d.id} item={d.item} />
    )
  );
}
