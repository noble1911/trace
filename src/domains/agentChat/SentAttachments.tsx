import { useEffect, useState } from "react";
import { I } from "@/components/Icon";
import { existingAttachments } from "@/ipc/composer";
import { isImagePath, shownName } from "./attachmentFiles";
import { useChatView } from "./chatContext";
import { useAttachmentPreview } from "./hooks/useAttachmentPreview";
import type { StripImage } from "./ImageStrip";
import { ImageViewer } from "./ImageViewer";
import { loadPreview } from "./previewCache";

// What went with a message you sent, under its text: a thumbnail per picture, drawn
// as the ones an agent looked at are (click for the whole picture, the message's
// others a step either side), and a chip per other file. A file that's gone since
// shows as a quiet "missing" chip. On a phone they're on the agent's computer, so each is
// a chip.

export function SentAttachments({ paths }: { paths: string[] }) {
  const { remote } = useChatView();
  const files = paths.filter((p) => !isImagePath(p));
  const gone = useGone(files);
  const [viewing, setViewing] = useState<{ images: StripImage[]; index: number } | null>(null);
  const open = (path: string) =>
    void readable(paths.filter(isImagePath)).then((images) => {
      const index = images.findIndex((i) => i.path === path);
      if (index >= 0) setViewing({ images, index });
    });
  return (
    <div className="ac-sent-files">
      {paths.map((path) =>
        isImagePath(path) && !remote ? (
          <SentImage key={path} path={path} onOpen={() => open(path)} />
        ) : (
          <FileChip key={path} path={path} missing={gone.has(path)} image={isImagePath(path)} />
        )
      )}
      {viewing && (
        <ImageViewer
          images={viewing.images}
          index={viewing.index}
          onStep={(index) => setViewing({ ...viewing, index })}
          onClose={() => setViewing(null)}
        />
      )}
    </div>
  );
}

/** The pictures that can be shown, in order (their thumbnails have read them already). */
async function readable(paths: string[]): Promise<StripImage[]> {
  const read = await Promise.all(paths.map(loadPreview));
  return read.flatMap((r, i) =>
    "url" in r ? [{ name: shownName(paths[i]), path: paths[i], url: r.url }] : []
  );
}

function SentImage({ path, onOpen }: { path: string; onOpen: () => void }) {
  const preview = useAttachmentPreview(path);
  if (!preview) return <span className="ac-image-thumb loading" title={path} />;
  if ("error" in preview) {
    return <FileChip path={path} missing={preview.error === "missing"} image />;
  }
  return (
    <button
      type="button"
      className="ac-image-thumb"
      title={path}
      aria-label={`Open ${shownName(path)}`}
      onClick={onOpen}
    >
      <img src={preview.url} alt="" />
    </button>
  );
}

function FileChip({ path, missing, image }: { path: string; missing: boolean; image?: boolean }) {
  const Icon = image ? I.FileImage : I.File;
  return (
    <span className={`ac-sent-file${missing ? " missing" : ""}`} title={path}>
      <Icon size={12} />
      <span className="ac-sent-file-name">{shownName(path)}</span>
      {missing && <span className="ac-sent-file-note">missing</span>}
    </span>
  );
}

/** Of `files`, the ones no longer on disk. Nothing is marked until checked. */
function useGone(files: string[]): Set<string> {
  const key = files.join("\n");
  const [gone, setGone] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    const list = key ? key.split("\n") : [];
    if (list.length === 0) return;
    let live = true;
    existingAttachments(list)
      .then((kept) => {
        const there = new Set(kept);
        if (live) setGone(new Set(list.filter((p) => !there.has(p))));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [key]);
  return gone;
}
