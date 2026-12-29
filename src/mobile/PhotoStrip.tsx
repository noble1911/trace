import { I } from "@/components/Icon";
import { IconButton } from "@/components/IconButton";
import { PopMenu } from "@/components/PopMenu";
import { Spinner } from "@/components/Spinner";
import { pickPhotos, removePhotos, usePhotos } from "./photos";

interface PhotosProps {
  /** Whose message they go with (`agentKey`). */
  of: string;
  /** It's being sent, so what goes with it is settled. */
  isSending: boolean;
}

/** The photos going with the next message, above its text. */
export function PhotoStrip({ of, isSending }: PhotosProps) {
  const { photos, preparing } = usePhotos(of);
  if (photos.length === 0 && preparing === 0) return null;
  return (
    <div className="mo-photos">
      {photos.map((photo, i) => (
        <div key={photo.id} className="mo-photo">
          <img src={photo.url} alt={`${i + 1} of ${photos.length}`} />
          <IconButton
            size="xs"
            label="Remove photo"
            disabled={isSending}
            onClick={() => removePhotos(of, [photo.id])}
          >
            <I.X size={12} />
          </IconButton>
        </div>
      ))}
      {preparing > 0 && (
        <div className="mo-photo preparing">
          <Spinner />
        </div>
      )}
    </div>
  );
}

/** Add photos to the next message: ones already taken, or a new one. */
export function PhotoButton({ of, isSending }: PhotosProps) {
  return (
    <PopMenu
      align="left"
      up
      trigger={({ open, toggle }) => (
        <IconButton
          className="ac-attach"
          label="Add photos"
          aria-haspopup="menu"
          aria-expanded={open}
          disabled={isSending}
          onClick={toggle}
        >
          <I.Paperclip size={14} />
        </IconButton>
      )}
      sections={[
        {
          items: [
            { label: "Choose photos…", onSelect: () => pickPhotos(of, "gallery") },
            { label: "Take a photo…", onSelect: () => pickPhotos(of, "camera") },
          ],
        },
      ]}
    />
  );
}
