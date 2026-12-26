export function ProcessingStatus({ onCancel }: { onCancel(): void }) {
  return (
    <div className="card action-card" role="status" aria-live="polite">
      <div className="checking-head">
        <h3>Checking photo…</h3>
        <p className="checking-sub">
          Verifying that the image shows a living plant before identifying the species.
        </p>
      </div>
      <progress className="slim-progress" aria-label="Analyzing plant photo" />
      <div>
        <button className="btn btn-secondary" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
