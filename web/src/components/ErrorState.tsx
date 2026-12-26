import { WarningCircle } from "@phosphor-icons/react";

export function ErrorState({ message }: { message: string }) {
  return (
    <div className="card result-card result-rejected" role="alert" data-testid="failed">
      <span className="pill pill-rose">
        <WarningCircle size={15} weight="bold" aria-hidden="true" />
        Error
      </span>
      <div className="species-head">
        <h3>Could not check photo</h3>
        <p className="reason">{message}</p>
      </div>
    </div>
  );
}
