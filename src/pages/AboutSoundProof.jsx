import React, { useMemo } from "react";
import { usePublicationContent } from "@/components/publicationContent/usePublicationContent";
import { parseAboutEditorial } from "@/components/publicationContent/aboutEditorialParser";

import "./AboutSoundProof.css";

const LOGO_URL =
  "https://qtrypzzcjebvfcihiynt.supabase.co/storage/v1/object/public/base44-prod/public/a8e555dac_Screenshot2025-08-31at135313.jpg";

function RichP({ html, className }) {
  return <p className={className} dangerouslySetInnerHTML={{ __html: html }} />;
}

function CharacterGrid({ items }) {
  return (
    <div className="about-sp__pillars">
      <div className="about-sp__pillars__grid">
        {items.map(({ label, description }, index) => (
          <div className="about-sp__pillar" key={index}>
            <span className="about-sp__pillar__number">
              {String(index + 1).padStart(2, "0")}
            </span>
            <span className="about-sp__pillar__rule" aria-hidden="true" />
            <h3 className="about-sp__pillar__title">{label}</h3>
            <p className="about-sp__pillar__body">{description}</p>
          </div>
        ))}
      </div>
      <div className="about-sp__pillars__strip">
        Three characteristics. One considered cinema design.
      </div>
    </div>
  );
}

function PhilosophySection({ section }) {
  const nodes = [];
  let charBuf = [];
  const flushChar = () => {
    if (charBuf.length) {
      nodes.push(<CharacterGrid key={`cg-${nodes.length}`} items={charBuf} />);
      charBuf = [];
    }
  };
  section.blocks.forEach((b, i) => {
    if (b.kind === "characteristic") {
      charBuf.push(b);
    } else {
      flushChar();
      nodes.push(
        b.kind === "emphasis" ? (
          <RichP key={i} className="about-sp__emphasis" html={b.html} />
        ) : (
          <RichP key={i} html={b.html} />
        )
      );
    }
  });
  flushChar();
  return (
    <section className="about-sp__section about-sp__section--philosophy">
      <h2>{section.heading}</h2>
      {nodes}
    </section>
  );
}

function StandardSection({ section, isClosing }) {
  return (
    <section className={isClosing ? "about-sp__closing" : "about-sp__section"}>
      <h2>{section.heading}</h2>
      <div className="about-sp__copy">
        {section.blocks.map((block, index) => (
          <RichP
            key={index}
            html={block.html}
            className={isClosing && index === section.blocks.length - 1
              ? "about-sp__conclusion"
              : block.kind === "emphasis" ? "about-sp__emphasis" : undefined}
          />
        ))}
      </div>
    </section>
  );
}

export default function AboutSoundProof() {
  const { html } = usePublicationContent("about_sound_proof");
  const data = useMemo(() => parseAboutEditorial(html), [html]);

  if (!data) {
    return (
      <div className="about-sp">
        <div className="about-sp__frame">
          <div className="about-sp__copy" dangerouslySetInnerHTML={{ __html: html || "" }} />
        </div>
      </div>
    );
  }

  return (
    <article className="about-sp">
      <div className="about-sp__frame">
        <header className="about-sp__header">
          <img className="about-sp__banner" src={LOGO_URL} alt="Sound Proof" />
          <h1>About Sound Proof</h1>
          {data.byline && (
            <p className="about-sp__byline">
              {data.byline.title}
              <span>{data.byline.subtitle}</span>
            </p>
          )}
        </header>
        <div className="about-sp__intro">
          {data.intro.map((block, index) => (
            <RichP
              key={index}
              className={block.kind === "pullQuote" ? "about-sp__pull-quote" : undefined}
              html={block.html}
            />
          ))}
        </div>
        {data.sections.map((section) =>
          section.heading === "Our design philosophy" ? (
            <PhilosophySection key={section.heading} section={section} />
          ) : (
            <StandardSection
              key={section.heading}
              section={section}
              isClosing={section.heading === "Designed by people who understand sound"}
            />
          )
        )}
      </div>
    </article>
  );
}