import { Camera, UploadSimple, WarningCircle } from "@phosphor-icons/react";

interface Props {
  error: string | null;
  onCamera(): void;
  onBrowse(): void;
}

export function ImageUploader({ error, onCamera, onBrowse }: Props) {
  return (
    <div className="intake-wrap">
      <div className="card dropzone-card">
        <div className="dropzone-inner">
          <div className="drop-circle" aria-hidden="true">
            <UploadSimple size={24} weight="duotone" />
          </div>
          <h3>Drop a plant photo here</h3>
          <p className="format-hint">
            JPG, PNG or WebP up to 10 MB · Or paste an image with Ctrl+V
          </p>

          {error && (
            <p className="inline-error" role="alert">
              <WarningCircle size={16} weight="duotone" aria-hidden="true" />
              <span>{error}</span>
            </p>
          )}

          <div className="btn-row">
            <button className="btn btn-primary" onClick={onCamera}>
              <Camera size={17} weight="bold" aria-hidden="true" />
              Take a Photo
            </button>
            <button className="btn btn-secondary" onClick={onBrowse}>
              <UploadSimple size={17} weight="bold" aria-hidden="true" />
              Browse Image
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
