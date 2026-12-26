export function Footer({ onJump }: { onJump(sectionId: string): void }) {
  return (
    <footer className="site-footer">
      <div className="footer-inner">
        <div className="footer-brand">
          <strong>AI Plantx</strong>
          <span>Living plant verification and botanical species identification.</span>
        </div>
        <div className="footer-links">
          <button onClick={() => onJump("identify")}>Identify</button>
          <button onClick={() => onJump("how-it-works")}>How It Works</button>
        </div>
      </div>
    </footer>
  );
}
