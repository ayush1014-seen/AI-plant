import { useState } from "react";
import { List, X } from "@phosphor-icons/react";

const NAV_ITEMS = [
  { id: "identify", label: "Identify" },
  { id: "how-it-works", label: "How It Works" },
] as const;

export function Header({ onJump }: { onJump(sectionId: string): void }) {
  const [menuOpen, setMenuOpen] = useState(false);

  const go = (id: string) => {
    setMenuOpen(false);
    onJump(id);
  };

  return (
    <header className="navbar">
      <div className="navbar-inner">
        <a
          href="#top"
          className="brand"
          onClick={(e) => {
            e.preventDefault();
            go("top");
          }}
        >
          <span className="brand-mark" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 32 32" fill="none">
              <path
                d="M7 25C6.5 14 13 7 25 7c0 12-6.5 18.5-18 18Z"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinejoin="round"
              />
              <path
                d="M7 25 23 9M12 12l8 8"
                stroke="#DCE8DC"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            </svg>
          </span>
          <span className="brand-name">AI Plantx</span>
        </a>

        <nav className="nav-desktop" aria-label="Primary">
          {NAV_ITEMS.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              className="nav-link"
              onClick={(e) => {
                e.preventDefault();
                go(item.id);
              }}
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="nav-actions">
          <button className="btn btn-primary btn-sm nav-cta" onClick={() => go("identify")}>
            Identify a Plant
          </button>
          <button
            className="menu-toggle"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((o) => !o)}
          >
            {menuOpen ? <X size={20} weight="bold" aria-hidden="true" /> : <List size={20} weight="bold" aria-hidden="true" />}
          </button>
        </div>
      </div>

      {menuOpen && (
        <nav className="nav-mobile" aria-label="Mobile">
          {NAV_ITEMS.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              className="nav-mobile-link"
              onClick={(e) => {
                e.preventDefault();
                go(item.id);
              }}
            >
              {item.label}
            </a>
          ))}
          <button className="btn btn-primary nav-mobile-cta" onClick={() => go("identify")}>
            Identify a Plant
          </button>
        </nav>
      )}
    </header>
  );
}
