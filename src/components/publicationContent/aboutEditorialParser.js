/**
 * aboutEditorialParser — reads the canonical "about_sound_proof" published HTML
 * (the single source of truth shared with the Technical and Client reports) and
 * structures it into sections so the About page can render a responsive editorial
 * layout without duplicating the approved copy.
 *
 * The structure is controlled and stable (the approved editorial text), so the
 * parser keys off heading/lead-in text rather than fragile markup. If anything is
 * unexpected it returns null and the page falls back to the raw HTML.
 */
const CHARACTERISTIC_LABELS = ["Spatial Resolution", "Dynamic Range", "Timbre Matching"];
const BYLINE_TITLE = "Professional Home Cinema Engineering";

function textOf(el) {
  return (el?.textContent || "").trim();
}

function classifyParagraph(p) {
  const strong = p.querySelector("strong");
  const strongText = strong ? textOf(strong) : "";
  if (CHARACTERISTIC_LABELS.includes(strongText)) return "characteristic";
  const t = textOf(p);
  if (t.startsWith("The RP22 parameters are") && t.includes("not the objective")) return "emphasis";
  if (t.startsWith("These are the questions")) return "questions";
  if (t.startsWith("A beautifully presented drawing")) return "pullQuote";
  return "paragraph";
}

export function parseAboutEditorial(html) {
  if (!html || typeof window === "undefined" || !window.DOMParser) return null;
  let doc;
  try {
    doc = new DOMParser().parseFromString(`<div id="__root">${html}</div>`, "text/html");
  } catch (e) {
    return null;
  }
  const root = doc.getElementById("__root");
  if (!root || !root.children.length) return null;
  const children = Array.from(root.children);

  // Byline element + title/subtitle.
  let bylineEl = null;
  let byline = null;
  for (const c of children) {
    if (c.tagName === "P") {
      const strong = c.querySelector("strong");
      if (strong && textOf(strong) === BYLINE_TITLE) {
        bylineEl = c;
        byline = {
          title: BYLINE_TITLE,
          subtitle: c.textContent.replace(BYLINE_TITLE, "").trim(),
        };
        break;
      }
    }
  }

  const intro = [];
  const sections = [];
  let current = null;

  for (const c of children) {
    if (c === bylineEl) continue;
    if (c.tagName === "H2") {
      current = { heading: textOf(c), blocks: [] };
      sections.push(current);
    } else if (c.tagName === "P") {
      const kind = classifyParagraph(c);
      if (current) {
        if (kind === "characteristic") {
          const label = textOf(c.querySelector("strong"));
          const description = c.textContent.replace(label, "").trim();
          current.blocks.push({ kind: "characteristic", label, description });
        } else {
          current.blocks.push({ kind, html: c.innerHTML });
        }
      } else {
        intro.push({ kind, html: c.innerHTML });
      }
    }
  }

  return { byline, intro, sections };
}