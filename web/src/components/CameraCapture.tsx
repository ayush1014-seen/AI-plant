import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Camera as CameraIcon,
  CameraRotate,
  CameraSlash,
  ShieldWarning,
  UploadSimple,
  X,
} from "@phosphor-icons/react";
import { toJpeg, validateFile } from "../image.ts";

interface Props {
  onCapture(photo: Blob): void;
  onCancel(): void;
  onUseFile(): void;
}

type Facing = "environment" | "user";

function explain(error: unknown): string {
  switch (error instanceof DOMException ? error.name : "") {
    case "NotAllowedError":
      return "Camera access is blocked. Allow camera permission in your browser settings and try again.";
    case "NotFoundError":
      return "No camera was found on this device.";
    case "NotReadableError":
      return "Another app is using the camera. Close it and try again.";
    default:
      return "The camera could not be started.";
  }
}

export function CameraCapture({ onCapture, onCancel, onUseFile }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [facing, setFacing] = useState<Facing>("environment");
  const [ready, setReady] = useState(false);
  const [flashing, setFlashing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const insecure = !window.isSecureContext || !navigator.mediaDevices?.getUserMedia;

  const stopStream = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };

  useEffect(() => {
    if (insecure) return;
    let cancelled = false;
    setProblem(null);
    setReady(false);
    navigator.mediaDevices
      .getUserMedia({
        audio: false,
        video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      })
      .then((s) => {
        if (cancelled || !video.current) return s.getTracks().forEach((t) => t.stop());
        streamRef.current = s;
        video.current.srcObject = s;
        void video.current.play().catch(() => {});
        s.getVideoTracks()[0]?.addEventListener("ended", () => setProblem("The camera was disconnected."));
      })
      .catch((error: unknown) => !cancelled && setProblem(explain(error)));
    return () => {
      cancelled = true;
      stopStream();
    };
  }, [attempt, facing, insecure]);

  const handleCancel = () => {
    stopStream();
    onCancel();
  };

  const toggleFacing = () => {
    stopStream();
    setFacing((prev) => (prev === "environment" ? "user" : "environment"));
  };

  async function capture() {
    const v = video.current;
    if (!v?.videoWidth) return;
    setFlashing(true);
    const canvas = document.createElement("canvas");
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    canvas.getContext("2d")!.drawImage(v, 0, 0);
    try {
      const blob = await toJpeg(canvas);
      stopStream();
      onCapture(blob);
    } catch {
      setFlashing(false);
      setProblem("The photo could not be saved.");
    }
  }

  if (insecure || problem) {
    return (
      <div className="camera-fallback" role="alert">
        <div className="fallback-icon">
          {insecure ? <ShieldWarning size={24} weight="duotone" /> : <CameraSlash size={24} weight="duotone" />}
        </div>
        <h3>Camera unavailable</h3>
        <p>
          {problem ??
            "Live camera needs a secure (HTTPS) page. Use your phone's camera app or upload a photo instead."}
        </p>
        <div className="btn-row">
          <button className="btn btn-primary" onClick={onUseFile}>
            <UploadSimple size={17} weight="bold" aria-hidden="true" />
            Choose a photo
          </button>
          {insecure ? (
            <label className="btn btn-secondary">
              <CameraIcon size={17} weight="bold" aria-hidden="true" />
              Open camera app
              <input
                className="visually-hidden"
                type="file"
                accept="image/*"
                capture="environment"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  const err = validateFile(file);
                  if (err) setProblem(err);
                  else onCapture(file);
                }}
              />
            </label>
          ) : (
            <button className="btn btn-secondary" onClick={() => setAttempt((n) => n + 1)}>
              Try again
            </button>
          )}
          <button className="btn btn-ghost" onClick={handleCancel}>
            <ArrowLeft size={15} weight="bold" aria-hidden="true" />
            Back
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="camera-box" aria-label="Camera">
      <div className="camera-viewport">
        <video
          ref={video}
          className={facing === "user" ? "is-mirrored" : undefined}
          autoPlay
          playsInline
          muted
          onCanPlay={() => setReady(true)}
          onPlaying={() => setReady(true)}
        />

        <div className="camera-hud-top">
          <button
            type="button"
            className="btn-cam-icon"
            onClick={handleCancel}
            aria-label="Cancel"
            title="Close camera"
          >
            <X size={18} weight="bold" aria-hidden="true" />
          </button>

          <span className={`camera-status ${ready ? "is-live" : ""}`}>
            <span className="status-dot" aria-hidden="true" />
            {ready ? "Live" : "Starting…"}
          </span>

          <button
            type="button"
            className="btn-cam-switch"
            onClick={toggleFacing}
            aria-label={facing === "environment" ? "Switch to front camera" : "Switch to rear camera"}
          >
            <CameraRotate size={16} weight="bold" aria-hidden="true" />
            <span>{facing === "environment" ? "Rear" : "Front"}</span>
          </button>
        </div>

        <div className="camera-reticle" aria-hidden="true">
          <span className="r-tl" />
          <span className="r-tr" />
          <span className="r-bl" />
          <span className="r-br" />
        </div>

        {ready && (
          <div className="camera-hud-bottom" aria-hidden="true">
            <span className="camera-cue">Frame one living plant clearly</span>
          </div>
        )}
        {flashing && <div className="camera-flash" aria-hidden="true" />}
      </div>

      <div className="camera-controls">
        <button type="button" className="btn-cam-pill" onClick={onUseFile}>
          <UploadSimple size={16} weight="bold" aria-hidden="true" />
          <span>Gallery</span>
        </button>

        <button
          type="button"
          className="shutter-btn"
          onClick={capture}
          disabled={!ready}
          aria-label="Take photo"
        >
          <span className="shutter-core" aria-hidden="true" />
        </button>

        <button type="button" className="btn-cam-pill btn-cam-ghost" onClick={handleCancel}>
          <span>Close</span>
        </button>
      </div>
    </div>
  );
}
