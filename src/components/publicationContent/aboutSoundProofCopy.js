/**
 * aboutSoundProofCopy
 * -------------------
 * THE copy authority for the closing About Sound Proof page of both reports.
 *
 * Priority, exactly as the reports require it:
 *   1  the published / admin copy, when it says something
 *   2  the bundled built-in copy, which always exists
 *
 * The fallback ships inside the app bundle, so the printed copy is available
 * SYNCHRONOUSLY: a report export never waits for a read, never prints a waiting
 * state, and never leaves the page out. The page is mandatory, so this function
 * cannot return nothing.
 *
 * Pure module: no React, no network, no async.
 */

import { DEFAULT_ABOUT_SOUND_PROOF_HTML } from "./defaultContent";

/** True when a copy string actually says something. */
export function hasAboutSoundProofCopy(html) {
  return typeof html === "string" && html.trim().length > 0;
}

/**
 * The About copy to render.
 *
 * @param {string|null|undefined} publishedHtml copy read from the canonical
 *   PublicationContent record, or null while it is not yet available.
 * @returns {string} published copy, or the bundled fallback — never empty.
 */
export function resolveAboutSoundProofHtml(publishedHtml) {
  return hasAboutSoundProofCopy(publishedHtml)
    ? publishedHtml
    : DEFAULT_ABOUT_SOUND_PROOF_HTML;
}

// The published site article may also be stored verbatim by the CMS.
// Only substitute the short report edition for that exact stock article.
// A bespoke publication always takes precedence.
export function reportAboutHtml(html) {
  const article = resolveAboutSoundProofHtml(html);
  return article.trim() === DEFAULT_ABOUT_SOUND_PROOF_HTML.trim()
    ? REPORT_ABOUT_HTML
    : article;
}

const REPORT_ABOUT_HTML = `
<p>At Artcoustic, we developed Sound Proof to help cinema designers predict how a proposed system will perform at each seat, while there’s still scope to change the layout.</p>
<h2>Dialogue across the row</h2>
<p>The centre loudspeaker carries most of a film’s dialogue. A listener at the end of the row hears it at a different angle from someone sitting in the middle. How well the loudspeaker covers that angle has a direct bearing on the clarity of speech.</p>
<p>We measure how our loudspeakers perform at different angles. Sound Proof uses those measurements alongside the room dimensions and seating plan to help the designer select and position the centre loudspeaker.</p>
<h2>Bass from seat to seat</h2>
<p>A bass note that sounds powerful in one seat can almost disappear in the next. The difference often comes down to how the sound from the subwoofers combines with reflections from the walls, floor and ceiling.</p>
<p>Sound Proof lets the designer compare subwoofer layouts. In some rooms, moving one subwoofer can do more to even out the bass across the seats than adding another.</p>
<h2>Reading the results</h2>
<p>We use the CEDIA RP22 recommendations to assess how precisely the system can place sounds, how much dynamic range it can deliver and how closely the loudspeakers match in tone as sound moves around the cinema.</p>
<p>This report shows the performance we expect from the design. Once the system is installed, the calibrator measures it at the seats and fine-tunes it in the finished cinema.</p>
`;