import { isImagePath } from "./attachmentFiles.ts";
import type { ChatItem, ToolItem } from "./projection.ts";
import { summarizeTool } from "./toolSummary.ts";

// The images an agent looked at (its screenshots, renders, mock-ups), drawn as a strip
// of thumbnails (`ImageStrip`) instead of a "Read shot.png" line each. Calls next to
// each other share a strip. Folding a finished turn leaves its images out, so what was
// between them goes and they come together in one.

/** An image a call opened. */
export interface ViewedImage {
  path: string;
  /** When (unix ms), so a file rewritten since isn't served from the cache. */
  at: number;
}

/** The image a call to `name` opens, or null when it's any other call. */
export function imageOpened(name: string, input: unknown): string | null {
  const { category, path } = summarizeTool(name, input);
  return category === "read" && path && isImagePath(path) ? path : null;
}

/** A call to draw as a thumbnail: one that failed, or asked first, keeps its own line. */
export function isImageView(item: ChatItem): item is ToolItem {
  return (
    item.type === "tool" &&
    item.call.state !== "failed" &&
    item.approval === null &&
    imageOpened(item.call.name, item.call.input) !== null
  );
}

export interface ImageRun {
  type: "images";
  /** Its first call's row, so a strip keeps its place as more join it. */
  id: string;
  images: ViewedImage[];
  /** One is still being read. */
  running: boolean;
}

export type Drawn = { type: "item"; id: string; item: ChatItem } | ImageRun;

/** `items` in order, each run of image views as one. */
export function withImageRuns(items: readonly ChatItem[]): Drawn[] {
  const out: Drawn[] = [];
  for (const item of items) {
    if (!isImageView(item)) {
      out.push({ type: "item", id: item.row.id, item });
      continue;
    }
    const path = imageOpened(item.call.name, item.call.input) ?? "";
    const image = { path, at: item.row.at };
    const running = item.call.state === "running";
    const last = out[out.length - 1];
    if (last?.type === "images") {
      last.images.push(image);
      last.running ||= running;
    } else out.push({ type: "images", id: item.row.id, images: [image], running });
  }
  return out;
}

/** Each file once, where it was first seen, as it was last seen. */
export function uniqueImages(images: readonly ViewedImage[]): ViewedImage[] {
  const byPath = new Map<string, ViewedImage>();
  for (const image of images) byPath.set(image.path, image);
  return [...byPath.values()];
}
