import { useEffect } from "react";
import { createPortal } from "react-dom";
import { I } from "@/components/Icon";
import { IconButton } from "@/components/IconButton";
import { Modal } from "@/components/Modal";
import type { StripImage } from "./ImageStrip";

interface ImageViewerProps {
  images: StripImage[];
  index: number;
  onStep: (index: number) => void;
  onClose: () => void;
}

/** One image of a strip, whole; the arrow keys (or the buttons) step through the rest. */
export function ImageViewer({ images, index, onStep, onClose }: ImageViewerProps) {
  const image = images[index];
  const count = images.length;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" && index > 0) onStep(index - 1);
      if (e.key === "ArrowRight" && index < count - 1) onStep(index + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, count, onStep]);
  if (!image) return null;
  return createPortal(
    <Modal
      title={image.name}
      onClose={onClose}
      className="ac-image-modal"
      footer={
        count > 1 && (
          <div className="ac-image-steps">
            <IconButton
              className="prev"
              label="Previous image"
              disabled={index === 0}
              onClick={() => onStep(index - 1)}
            >
              <I.Chevron size={14} />
            </IconButton>
            <span>
              {index + 1} of {count}
            </span>
            <IconButton
              label="Next image"
              disabled={index === count - 1}
              onClick={() => onStep(index + 1)}
            >
              <I.Chevron size={14} />
            </IconButton>
          </div>
        )
      }
    >
      <img className="ac-image-full" src={image.url} alt={image.name} />
    </Modal>,
    document.body
  );
}
