import { create } from "zustand";
import { toast } from "@/app/toast";
import { firstThatFits, fitWithin } from "./photoSize";

// The photos going with each agent's next message. In memory only: unlike what's typed,
// they aren't saved on the phone a second time.

export interface Photo {
  id: string;
  /** A JPEG `data:` URL, as it will be sent. */
  url: string;
}

/** As many as one message takes. The computer keeps no more than this waiting. */
const MAX_PHOTOS = 6;

interface Waiting {
  photos: Photo[];
  /** How many are still being made ready. */
  preparing: number;
}

let made = 0;
/** Unlike any other this phone sends while it's connected. */
const nextId = () => `${Date.now()}-${made++}`;

const NONE: Waiting = { photos: [], preparing: 0 };

const useStore = create<Record<string, Waiting>>(() => ({}));

function change(key: string, next: (was: Waiting) => Waiting): void {
  useStore.setState((s) => ({ [key]: next(s[key] ?? NONE) }));
}

export const usePhotos = (key: string) => useStore((s) => s[key]) ?? NONE;

export function removePhotos(key: string, ids: string[]): void {
  change(key, (was) => ({ ...was, photos: was.photos.filter((p) => !ids.includes(p.id)) }));
}

/** What goes to the computer: the picture without the URL around it. */
export const base64Of = (photo: Photo) => photo.url.slice(photo.url.indexOf(",") + 1);

function load(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("That isn't a picture trace can read."));
    img.src = url;
  });
}

/**
 * The picture drawn again, smaller, as a JPEG. Always, even when it's small already: only
 * what can be seen is drawn, so where and when it was taken never leave the phone.
 */
async function redraw(file: File): Promise<string> {
  const source = URL.createObjectURL(file);
  try {
    const img = await load(source);
    const canvas = document.createElement("canvas");
    const pen = canvas.getContext("2d");
    const url = firstThatFits((edge, quality) => {
      if (!pen) return "";
      [canvas.width, canvas.height] = fitWithin(img.naturalWidth, img.naturalHeight, edge);
      // A JPEG has no transparency, and what was see-through would come out black.
      pen.fillStyle = "white";
      pen.fillRect(0, 0, canvas.width, canvas.height);
      pen.drawImage(img, 0, 0, canvas.width, canvas.height);
      const drawn = canvas.toDataURL("image/jpeg", quality);
      return drawn.startsWith("data:image/jpeg") ? drawn : "";
    });
    if (!url) throw new Error("That picture couldn't be made small enough to send.");
    return url;
  } finally {
    URL.revokeObjectURL(source);
  }
}

async function add(key: string, files: File[]): Promise<void> {
  const { photos, preparing } = useStore.getState()[key] ?? NONE;
  const taken = files.slice(0, Math.max(0, MAX_PHOTOS - photos.length - preparing));
  if (taken.length < files.length) toast.info(`A message takes up to ${MAX_PHOTOS} photos.`);
  change(key, (was) => ({ ...was, preparing: was.preparing + taken.length }));
  // One at a time: a camera's picture takes a lot of memory opened up.
  for (const file of taken) {
    const url = await redraw(file).catch((e) => {
      toast.error(e instanceof Error ? e.message : String(e));
      return null;
    });
    change(key, (was) => ({
      photos: url ? [...was.photos, { id: nextId(), url }] : was.photos,
      preparing: was.preparing - 1,
    }));
  }
}

/** The picker that's open. Held here, not on the page: the app may lock while you choose,
 * which takes the page down, and the photos should still be there after. */
let picker: HTMLInputElement | null = null;

/** Open Android's photo picker, or its camera. */
export function pickPhotos(key: string, from: "gallery" | "camera"): void {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "image/*";
  if (from === "camera") input.setAttribute("capture", "environment");
  else input.multiple = true;
  input.addEventListener("change", () => {
    picker = null;
    void add(key, [...(input.files ?? [])]);
  });
  picker?.remove();
  picker = input;
  input.click();
}

import.meta.hot?.accept(() => location.reload());
