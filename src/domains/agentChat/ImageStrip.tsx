import { useState } from "react";
import { I } from "@/components/Icon";
import { inlineImageSrc } from "@/ipc/gallery";
import { shownName } from "./attachmentFiles";
import { useChatView } from "./chatContext";
import { useDisclosure } from "./hooks/useDisclosure";
import { ImageViewer } from "./ImageViewer";
import { localImagePath } from "./imagePath";
import { uniqueImages, type ViewedImage } from "./imageViews";

interface ImageStripProps {
  images: ViewedImage[];
  running?: boolean;
}

export interface StripImage {
  name: string;
  path: string;
  url: string;
}

// "Viewed 6 images": what the agent looked at, as thumbnails under one quiet line that
// folds them away. Clicking one opens it whole, with the rest a step either side.
// Shared by the chat and the transcript. Files load through `trace-img`, like an image
// in a reply; one that's gone shows its name.
export function ImageStrip({ images, running = false }: ImageStripProps) {
  const { root } = useChatView();
  const [open, toggle] = useDisclosure(true);
  const [viewing, setViewing] = useState<number | null>(null);
  const shown: StripImage[] = uniqueImages(images).map(({ path, at }) => {
    const file = localImagePath(path, root) ?? path;
    return { name: shownName(path), path: file, url: inlineImageSrc(file, at) };
  });
  return (
    <div className={`ac-images${open ? " open" : ""}`}>
      <div className="tx-tool-line">
        <button type="button" className="tx-tool-toggle" aria-expanded={open} onClick={toggle}>
          <span className="tx-chev">
            <I.Chevron size={12} />
          </span>
          <I.FileImage size={12} />
          <span className="tx-tool-name">{running ? "Viewing" : "Viewed"}</span>
          <span className="tx-tool-target">
            {shown.length === 1 ? shown[0].name : `${shown.length} images`}
          </span>
        </button>
      </div>
      {open && (
        <div className="ac-images-row">
          {shown.map((image, i) => (
            <Thumb key={image.url} image={image} onOpen={() => setViewing(i)} />
          ))}
        </div>
      )}
      {viewing !== null && (
        <ImageViewer
          images={shown}
          index={viewing}
          onStep={setViewing}
          onClose={() => setViewing(null)}
        />
      )}
    </div>
  );
}

function Thumb({ image, onOpen }: { image: StripImage; onOpen: () => void }) {
  const [gone, setGone] = useState(false);
  if (gone) {
    return (
      <span className="ac-image-thumb gone" title={image.path}>
        <I.FileImage size={14} />
        <span>{image.name}</span>
      </span>
    );
  }
  return (
    <button
      type="button"
      className="ac-image-thumb"
      title={image.path}
      aria-label={`Open ${image.name}`}
      onClick={onOpen}
    >
      <img src={image.url} alt="" loading="lazy" onError={() => setGone(true)} />
    </button>
  );
}
