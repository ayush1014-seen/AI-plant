import { motion } from "motion/react";
import { ArrowDown } from "@phosphor-icons/react";

interface Props {
  onStart(): void;
  onHowItWorks(): void;
}

export function HeroSection({ onStart, onHowItWorks }: Props) {
  return (
    <section id="top" className="hero">
      <motion.div
        className="hero-copy"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
      >
        <p className="hero-kicker">Botanical Species Classifier</p>
        <h1 className="editorial-h1">Discover the science behind every leaf.</h1>
        <p className="hero-lead">
          Capture a live photo or upload from your gallery. Every image is checked for clarity and
          living-plant authenticity before a species is named.
        </p>
        <div className="hero-ctas">
          <button className="btn btn-primary" onClick={onStart}>
            Identify a Plant
            <ArrowDown size={16} weight="bold" aria-hidden="true" />
          </button>
          <button className="btn btn-secondary" onClick={onHowItWorks}>
            How It Works
          </button>
        </div>
        <p className="hero-subnote">JPG, PNG or WebP up to 10 MB · Rear &amp; front camera</p>
      </motion.div>

      <motion.div
        className="hero-showcase"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
      >
        <figure className="hero-specimen-card">
          <div className="hero-specimen-frame">
            <img
              src="/botanical/monstera-leaf.jpg"
              alt="Monstera deliciosa foliage in natural daylight"
            />
          </div>
          <figcaption className="hero-specimen-caption">
            <i>Monstera deliciosa</i>
            <span>Araceae</span>
          </figcaption>
        </figure>
      </motion.div>
    </section>
  );
}
