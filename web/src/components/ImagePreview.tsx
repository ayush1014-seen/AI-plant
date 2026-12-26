import { ArrowsClockwise, Camera, Check, Image, Plant, Trash } from "@phosphor-icons/react";

interface Props {
  source: "camera" | "file";
  onIdentify(): void;
  onRetake(): void;
  onReplace(): void;
  onRemove(): void;
}

export function ImagePreview({ source, onIdentify, onRetake, onReplace, onRemove }: Props) {
  return (
    <div className="card action-card">
      <div className="action-card-head">
        <span className="studio-badge">
          {source === "camera" ? (
            <Camera size={15} weight="bold" aria-hidden="true" />
          ) : (
            <Image size={15} weight="bold" aria-hidden="true" />
          )}
          {source === "camera" ? "Camera capture" : "Gallery upload"}
        </span>
        <h3>Confirm your plant photo</h3>
        <p className="action-sub">
          Verify the specimen is sharp and well-lit before running the 2-stage AI check.
        </p>
      </div>

      <ul className="review-checklist" aria-label="Photo check">
        <li>
          <span className="check-dot" aria-hidden="true">
            <Check size={12} weight="bold" />
          </span>
          <span>Leaves, stems, or flowers are clearly in focus</span>
        </li>
        <li>
          <span className="check-dot" aria-hidden="true">
            <Check size={12} weight="bold" />
          </span>
          <span>Real, living plant fills most of the frame</span>
        </li>
      </ul>

      <div className="action-cta-stack">
        <button className="btn btn-primary btn-full" onClick={onIdentify}>
          <Plant size={17} weight="bold" aria-hidden="true" />
          Identify Plant
        </button>
        <div className="action-grid">
          {source === "camera" ? (
            <button className="btn btn-secondary" onClick={onRetake}>
              <ArrowsClockwise size={16} weight="bold" aria-hidden="true" />
              Retake
            </button>
          ) : (
            <button className="btn btn-secondary" onClick={onReplace}>
              <ArrowsClockwise size={16} weight="bold" aria-hidden="true" />
              Replace
            </button>
          )}
          <button className="btn btn-ghost" onClick={onRemove}>
            <Trash size={16} weight="bold" aria-hidden="true" />
            Remove
          </button>
        </div>
      </div>
    </div>
  );
}
