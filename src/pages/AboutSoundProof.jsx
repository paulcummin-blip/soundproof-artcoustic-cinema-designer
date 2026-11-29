import React, { useMemo } from "react";
import { usePublicationContent } from "@/components/publicationContent/usePublicationContent";
import { parseAboutEditorial } from "@/components/publicationContent/aboutEditorialParser";

const BRAND_GREEN = "#213428";
const TEXT_DARK = "#1B1A1A";
const TEXT_BODY = "#3E4349";
const MUTED = "#625143";
const QUOTE_BG = "#F5F3EF";
const RULE = "#E6E2DA";
const HEADING_FONT = "'Didact Gothic', sans-serif";

const LOGO_URL =
  "https://qtrypzzcjebvfcihiynt.supabase.co/storage/v1/object/public/base44-prod/public/a8e555dac_Screenshot2025-08-31at135313.jpg";

const h2Style = {
  fontFamily: HEADING_FONT,
  color: BRAND_GREEN,
  fontSize: "clamp(18px, 1.3vw, 22px)",
  fontWeight: 600,
  letterSpacing: "0.01em",
  lineHeight: 1.25,
};

const bodyPStyle = {
  margin: "0 0 1.2em",
  color: TEXT_BODY,
  lineHeight: 1.8,
  fontSize: "clamp(14px, 0.9vw, 15.5px)",
};

function RichP({ html, style }) {
  return (
    <p
      style={{ ...bodyPStyle, ...style }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

function EmphasisP({ html }) {
  return (
    <div
      className="my-8"
      style={{ borderTop: `1px solid ${RULE}`, borderBottom: `1px solid ${RULE}`, padding: "20px 0" }}
    >
      <p
        style={{
          margin: 0,
          color: BRAND_GREEN,
          fontFamily: HEADING_FONT,
          fontSize: "clamp(16px, 1.1vw, 19px)",
          fontWeight: 600,
          lineHeight: 1.5,
          textAlign: "center",
        }}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  );
}

function CharacterGrid({ items }) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 my-7">
      {items.map((c, i) => (
        <div key={i}>
          <div
            style={{
              fontFamily: HEADING_FONT,
              fontWeight: 600,
              color: BRAND_GREEN,
              fontSize: "clamp(15px, 1vw, 17px)",
              marginBottom: 8,
            }}
          >
            {c.label}
          </div>
          <p
            style={{
              color: TEXT_BODY,
              lineHeight: 1.7,
              fontSize: "clamp(13.5px, 0.85vw, 15px)",
              margin: 0,
            }}
          >
            {c.description}
          </p>
        </div>
      ))}
    </div>
  );
}

function StandardSection({ section }) {
  return (
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-x-10 gap-y-5 mb-16">
      <div className="lg:col-span-4">
        <h2 style={h2Style}>{section.heading}</h2>
      </div>
      <div className="lg:col-span-8">
        {section.blocks.map((b, i) =>
          b.kind === "emphasis" ? (
            <EmphasisP key={i} html={b.html} />
          ) : (
            <RichP key={i} html={b.html} />
          )
        )}
      </div>
    </section>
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
          <EmphasisP key={i} html={b.html} />
        ) : (
          <RichP key={i} html={b.html} />
        )
      );
    }
  });
  flushChar();
  return (
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-x-10 gap-y-5 mb-16">
      <div className="lg:col-span-4">
        <h2 style={h2Style}>{section.heading}</h2>
      </div>
      <div className="lg:col-span-8">{nodes}</div>
    </section>
  );
}

function FooterSection({ section }) {
  const blocks = section.blocks;
  const lastIdx = blocks.length - 1;
  return (
    <section style={{ marginTop: "3rem" }}>
      <div style={{ background: BRAND_GREEN, padding: "clamp(36px, 5vw, 72px)", color: "#FFFFFF" }}>
        <div className="mx-auto" style={{ maxWidth: 760 }}>
          <h2
            style={{
              fontFamily: HEADING_FONT,
              color: "#FFFFFF",
              fontSize: "clamp(20px, 1.5vw, 26px)",
              fontWeight: 600,
              letterSpacing: "0.01em",
              lineHeight: 1.25,
              marginBottom: "1.2em",
              textAlign: "center",
            }}
          >
            {section.heading}
          </h2>
          {blocks.map((b, i) =>
            i === lastIdx ? (
              <p
                key={i}
                style={{
                  margin: "1.6em 0 0",
                  textAlign: "center",
                  color: "#FFFFFF",
                  fontFamily: HEADING_FONT,
                  fontSize: "clamp(17px, 1.25vw, 21px)",
                  fontWeight: 600,
                  lineHeight: 1.5,
                }}
                dangerouslySetInnerHTML={{ __html: b.html }}
              />
            ) : (
              <RichP key={i} html={b.html} style={{ color: "#E6E2DA" }} />
            )
          )}
        </div>
      </div>
    </section>
  );
}

export default function AboutSoundProof() {
  const { html } = usePublicationContent("about_sound_proof");
  const data = useMemo(() => parseAboutEditorial(html), [html]);

  if (!data) {
    return (
      <div className="w-full min-h-full px-4 sm:px-8 py-12">
        <div className="mx-auto" style={{ maxWidth: 680 }}>
          <div
            style={{ color: TEXT_BODY, lineHeight: 1.8, fontSize: "clamp(14px, 0.9vw, 15.5px)" }}
            dangerouslySetInnerHTML={{ __html: html || "" }}
          />
        </div>
      </div>
    );
  }

  const introNormal = data.intro.filter((b) => b.kind === "paragraph");
  const pullQuote = data.intro.find((b) => b.kind === "pullQuote");
  const questions = data.intro.find((b) => b.kind === "questions");

  return (
    <div className="w-full min-h-full px-4 sm:px-8 lg:px-12 py-10 sm:py-14">
      <div className="mx-auto" style={{ maxWidth: 1150 }}>
        {/* Header */}
        <header className="flex flex-col items-center text-center mb-10 sm:mb-12">
          <img
            src={LOGO_URL}
            alt="Sound Proof"
            style={{ maxWidth: 200, width: "42%", objectFit: "contain", marginBottom: 16 }}
          />
          <h1
            style={{
              fontFamily: HEADING_FONT,
              fontSize: "clamp(24px, 2.4vw, 34px)",
              fontWeight: 600,
              color: TEXT_DARK,
              letterSpacing: "0.01em",
              lineHeight: 1.2,
            }}
          >
            About Sound Proof
          </h1>
          {data.byline && (
            <p style={{ marginTop: 14 }}>
              <span style={{ fontWeight: 600, color: TEXT_DARK, fontSize: "clamp(13px, 0.9vw, 15px)" }}>
                {data.byline.title}
              </span>
              <br />
              <span style={{ color: MUTED, fontSize: "clamp(12px, 0.8vw, 13.5px)" }}>
                {data.byline.subtitle}
              </span>
            </p>
          )}
        </header>

        {/* Opening paragraphs — centred reading column */}
        <div className="mx-auto" style={{ maxWidth: 680 }}>
          {introNormal.map((b, i) => (
            <RichP key={i} html={b.html} />
          ))}
        </div>

        {/* Pull-quote */}
        {pullQuote && (
          <figure
            className="mx-auto my-12"
            style={{ maxWidth: 920, background: QUOTE_BG, padding: "clamp(28px, 4vw, 56px)" }}
          >
            <p
              style={{
                margin: 0,
                color: TEXT_DARK,
                fontFamily: HEADING_FONT,
                fontSize: "clamp(18px, 1.6vw, 24px)",
                fontWeight: 600,
                lineHeight: 1.5,
                textAlign: "center",
              }}
              dangerouslySetInnerHTML={{ __html: pullQuote.html }}
            />
          </figure>
        )}

        {/* Closing intro line */}
        {questions && (
          <div className="mx-auto text-center mb-16" style={{ maxWidth: 680 }}>
            <RichP html={questions.html} style={{ textAlign: "center", marginBottom: 0 }} />
          </div>
        )}

        {/* Sections */}
        {data.sections.map((section) => {
          if (section.heading === "Designed by people who understand sound") {
            return <FooterSection key={section.heading} section={section} />;
          }
          if (section.heading === "Our design philosophy") {
            return <PhilosophySection key={section.heading} section={section} />;
          }
          return <StandardSection key={section.heading} section={section} />;
        })}
      </div>
    </div>
  );
}