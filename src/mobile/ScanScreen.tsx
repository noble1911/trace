import { createPortal } from "react-dom";

/** Laid over the camera, which Android draws behind the page (`mobile.css`, `.mo-scan`). */
export function ScanScreen({ onCancel }: { onCancel: () => void }) {
  return createPortal(
    <div className="mo-scan">
      <div className="mo-scan-frame" />
      <div className="mo-scan-foot">
        <p>Point at the code on your computer.</p>
        <button type="button" className="btn mo-wide" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>,
    document.body
  );
}
