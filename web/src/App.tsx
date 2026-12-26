import { type DragEvent, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Camera as CameraIcon, UploadSimple } from "@phosphor-icons/react";
import { ACCEPTED_MIME, type Result } from "../../shared/contract.ts";
import { ApiError, classify } from "./api.ts";
import { CameraCapture } from "./components/CameraCapture.tsx";
import { ErrorState } from "./components/ErrorState.tsx";
import { Footer } from "./components/Footer.tsx";
import { Header } from "./components/Header.tsx";
import { HeroSection } from "./components/HeroSection.tsx";
import { ImagePreview } from "./components/ImagePreview.tsx";
import { ImageUploader } from "./components/ImageUploader.tsx";
import { PlantResult } from "./components/PlantResult.tsx";
import { ProcessingStatus } from "./components/ProcessingStatus.tsx";
import { RejectionResult } from "./components/RejectionResult.tsx";
import { UncertainResult } from "./components/UncertainResult.tsx";
import { validateFile } from "./image.ts";

type Source = "camera" | "file";
type Photo = { blob: Blob; url: string; source: Source; label: string; sizeText: string };
type View =
  | { name: "idle" }
  | { name: "camera" }
  | { name: "review"; photo: Photo }
  | { name: "checking"; photo: Photo }
  | { name: "result"; photo: Photo; result: Result }
  | { name: "failed"; photo: Photo; error: ApiError };

function fmtBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function App() {
  const [view, setView] = useState<View>({ name: "idle" });
  const [fileError, setFileError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const picker = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController | null>(null);
  const answer = useRef<HTMLDivElement>(null);
  const dragDepth = useRef(0);

  const photoUrl = "photo" in view ? view.photo.url : null;
  useEffect(() => () => void (photoUrl && URL.revokeObjectURL(photoUrl)), [photoUrl]);

  useEffect(() => {
    if (view.name === "result" || view.name === "failed") answer.current?.focus();
  }, [view.name]);

  useEffect(() => {
    if (view.name !== "camera") return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [view.name]);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (view.name === "checking") return;
      const file = e.clipboardData?.files?.[0];
      if (file && file.type.startsWith("image/")) {
        e.preventDefault();
        chooseFile(file);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (view.name === "camera") setView({ name: "idle" });
      else if (view.name === "checking") cancel(view.photo);
    };
    window.addEventListener("paste", onPaste);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("paste", onPaste);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [view]);

  const jumpTo = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  async function openReview(blob: Blob, source: Source, label: string) {
    setFileError(null);
    let sizeText = fmtBytes(blob.size);
    try {
      const bmp = await createImageBitmap(blob);
      sizeText = `${bmp.width}×${bmp.height} · ${fmtBytes(blob.size)}`;
      bmp.close();
    } catch {
      // invalid/corrupt files proceed to server pre-check
    }
    setView({ name: "review", photo: { blob, url: URL.createObjectURL(blob), source, label, sizeText } });
    requestAnimationFrame(() => {
      const el = document.getElementById("identify");
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.top < 64 || rect.top > window.innerHeight * 0.65) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    });
  }

  function chooseFile(file: File | undefined) {
    if (!file) return;
    const problem = validateFile(file);
    if (problem) {
      setFileError(problem);
      setView({ name: "idle" });
      jumpTo("identify");
      return;
    }
    void openReview(file, "file", file.name);
  }

  function onDragEnter(e: DragEvent) {
    e.preventDefault();
    dragDepth.current += 1;
    setDragging(true);
  }
  function onDragOver(e: DragEvent) { e.preventDefault(); }
  function onDragLeave(e: DragEvent) {
    e.preventDefault();
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragging(false);
  }
  function onDrop(e: DragEvent) {
    e.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    if (view.name !== "checking") chooseFile(e.dataTransfer.files[0]);
  }

  async function identify(photo: Photo) {
    const controller = new AbortController();
    request.current = controller;
    setView({ name: "checking", photo });
    try {
      const result = await classify(photo.blob, controller.signal);
      if (!controller.signal.aborted) setView({ name: "result", photo, result });
    } catch (error) {
      if (controller.signal.aborted) return;
      setView({
        name: "failed",
        photo,
        error: error instanceof ApiError ? error : new ApiError("Could not check photo. Try again.", true),
      });
    }
  }

  const pickFile = () => picker.current?.click();
  const cancel = (photo: Photo) => {
    request.current?.abort();
    setView({ name: "review", photo });
  };
  const removePhoto = () => {
    request.current?.abort();
    setFileError(null);
    setView({ name: "idle" });
  };

  return (
    <div
      className={`page app-shell ${dragging ? "is-dragging" : ""}`}
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <a href="#identify" className="skip-link visually-hidden">
        Skip to identification workspace
      </a>

      <Header onJump={jumpTo} />

      <input
        ref={picker}
        className="visually-hidden"
        type="file"
        aria-label="Photo file"
        tabIndex={-1}
        accept={ACCEPTED_MIME.join(",")}
        onChange={(e) => {
          chooseFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />

      {dragging && view.name !== "idle" && view.name !== "checking" && (
        <div className="drop-scrim" aria-hidden="true">
          <div className="drop-scrim-box">
            <UploadSimple size={24} weight="duotone" />
            <span>Drop plant photo to identify</span>
          </div>
        </div>
      )}

      <main className="main single-page">
        <HeroSection onStart={() => jumpTo("identify")} onHowItWorks={() => jumpTo("how-it-works")} />

        <section id="identify" className="workspace-shell" aria-labelledby="identify-heading">
          <div className="workspace-header">
            <div>
              <h2 id="identify-heading" className="editorial-h2">Identify a Plant</h2>
              <p className="workspace-desc">
                Upload a gallery image or use your camera. Only verified living plants are classified.
              </p>
            </div>
            <span className="workspace-meta-pill">JPG · PNG · WebP · Max 10 MB</span>
          </div>

          <AnimatePresence mode="wait">
            {(view.name === "idle" || view.name === "camera") && (
              <motion.div
                key="idle"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
              >
                <ImageUploader
                  error={fileError}
                  onCamera={() => setView({ name: "camera" })}
                  onBrowse={pickFile}
                />
              </motion.div>
            )}

            {"photo" in view && (
              <motion.div
                key="workspace"
                className="workspace-split"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
              >
                <figure className="card photo-stage">
                  <div className="photo-frame">
                    <img src={view.photo.url} alt={view.photo.label} />
                    {view.name === "checking" && <div className="scan-line" aria-hidden="true" />}
                  </div>
                  <figcaption className="photo-bar">
                    <span className="bar-name">{view.photo.label}</span>
                    <span className="bar-meta mono">{view.photo.sizeText}</span>
                  </figcaption>
                </figure>

                <div className="panel-col" ref={answer} tabIndex={-1} aria-live="polite">
                  {view.name === "review" && (
                    <ImagePreview
                      source={view.photo.source}
                      onIdentify={() => void identify(view.photo)}
                      onRetake={() => setView({ name: "camera" })}
                      onReplace={pickFile}
                      onRemove={removePhoto}
                    />
                  )}

                  {view.name === "checking" && (
                    <ProcessingStatus onCancel={() => cancel(view.photo)} />
                  )}

                  {view.name === "failed" && <ErrorState message={view.error.message} />}

                  {view.name === "result" && (
                    view.result.status === "rejected_non_plant" ? (
                      <RejectionResult result={view.result} />
                    ) : view.result.status === "classified" ? (
                      <PlantResult result={view.result} />
                    ) : (
                      <UncertainResult result={view.result} />
                    )
                  )}

                  {(view.name === "result" || view.name === "failed") && (
                    <div className="result-actions">
                      <div className="action-grid">
                        {view.name === "failed" && view.error.retryable ? (
                          <button className="btn btn-primary" onClick={() => void identify(view.photo)}>
                            Try again
                          </button>
                        ) : view.name === "result" && view.result.status === "low_confidence" ? (
                          <button className="btn btn-primary" onClick={() => setView({ name: "camera" })}>
                            <CameraIcon size={17} weight="bold" aria-hidden="true" />
                            Retake Photo
                          </button>
                        ) : view.name === "result" && view.result.status === "rejected_non_plant" ? (
                          <button className="btn btn-primary" onClick={pickFile}>
                            <UploadSimple size={17} weight="bold" aria-hidden="true" />
                            Try Another Image
                          </button>
                        ) : (
                          <button className="btn btn-primary" onClick={removePhoto}>
                            Identify Another Plant
                          </button>
                        )}

                        {view.name === "result" && view.result.status === "rejected_non_plant" ? (
                          <button className="btn btn-secondary" onClick={() => setView({ name: "camera" })}>
                            <CameraIcon size={17} weight="bold" aria-hidden="true" />
                            Take a Photo
                          </button>
                        ) : (
                          <button className="btn btn-secondary" onClick={pickFile}>
                            <UploadSimple size={17} weight="bold" aria-hidden="true" />
                            Upload Another Image
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </section>

        <section id="how-it-works" className="land-section" aria-labelledby="how-heading">
          <div className="section-head">
            <h2 id="how-heading" className="editorial-h2">How It Works</h2>
            <p>Each submission passes through three sequential checks before a result is returned.</p>
          </div>
          <ol className="process-list">
            <li className="process-item">
              <span className="process-num mono">01</span>
              <h3>Pre-check &amp; EXIF strip</h3>
              <p>
                Validates real file bytes, strips EXIF metadata in memory, and stops blank, tiny,
                underexposed, or blurred images before calling the AI.
              </p>
            </li>
            <li className="process-item">
              <span className="process-num mono">02</span>
              <h3>Living-plant gatekeeper</h3>
              <p>
                Confirms a real, living plant and rejects artificial plants, screens,
                illustrations, food, and non-plant subjects without guessing a species.
              </p>
            </li>
            <li className="process-item">
              <span className="process-num mono">03</span>
              <h3>Species &amp; trait evidence</h3>
              <p>
                Identifies the binomial name, botanical family, and visible traits—or asks for a
                clearer retake if look-alikes or lighting make the match uncertain.
              </p>
            </li>
          </ol>
        </section>

        <Footer onJump={jumpTo} />
      </main>

      <AnimatePresence>
        {view.name === "camera" && (
          <motion.div
            key="camera-overlay"
            className="camera-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Camera"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
          >
            <div className="camera-wrap">
              <CameraCapture
                onCapture={(blob) => void openReview(blob, "camera", "camera-capture.jpg")}
                onCancel={() => setView({ name: "idle" })}
                onUseFile={pickFile}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
