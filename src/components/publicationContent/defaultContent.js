/**
 * Default publication content — the fallback text shown when no custom
 * content has been published for a given content_key.
 *
 * These defaults are the original hard-coded copy extracted from the
 * About Sound Proof page and report page. They ensure the application
 * never displays an empty section.
 *
 * Each entry is plain HTML (no JSX) so it can be rendered identically
 * by the About page, Visual Report, Technical Report, and Proposal Centre.
 */

export const DEFAULT_ABOUT_SOUND_PROOF_HTML = `
<p style="text-align:center;margin:0 0 2.6em;"><strong style="font-weight:600;color:#1B1A1A;">Professional Home Cinema Engineering</strong><br><span style="color:#625143;font-size:0.92em;">Powered by Artcoustic Design Intelligence (ADI)</span></p>
<p style="margin:0 0 1.2em;">Sound Proof is a <strong>professional home cinema design assistant</strong> built around the engineering principles of CEDIA RP22.</p>
<p style="margin:0 0 1.2em;">Its purpose is to help designers, integrators and dealers make better engineering decisions before a cinema is built, allowing them to predict how a complete system is expected to perform and explain those decisions clearly to their clients.</p>
<p style="margin:0 0 1.2em;">A beautifully presented drawing can tell us where a loudspeaker is positioned. It tells us very little about how that loudspeaker will sound, whether it has sufficient output, how well it covers the audience or how consistently it performs across different seating positions.</p>
<p style="margin:0 0 1.2em;">These are the questions that led us to develop Sound Proof.</p>
<h2 style="font-family:'Didact Gothic',sans-serif;font-size:clamp(17px,1.35vw,20px);font-weight:600;color:#213428;letter-spacing:0.02em;line-height:1.3;margin:2.6em 0 0.9em;">Engineering knowledge, not just specifications</h2>
<p style="margin:0 0 1.2em;">At Artcoustic, we design, engineer and manufacture loudspeakers. We understand our products in considerably more detail than can be communicated through a conventional specification sheet.</p>
<p style="margin:0 0 1.2em;">Our knowledge of sensitivity, frequency response, horizontal and vertical dispersion, impedance, phase behaviour, crossover design, excursion capability and output limits comes from years of product development, measurement and practical experience.</p>
<p style="margin:0 0 1.2em;">This knowledge informs the detailed, model-specific engineering data used within Sound Proof.</p>
<p style="margin:0 0 1.2em;">Two loudspeakers with seemingly similar published specifications can perform quite differently in the same room. A loudspeaker's maximum output tells us only part of the story. Its ability to deliver that performance across the intended frequency range and listening area is equally important.</p>
<p style="margin:0 0 1.2em;">Understanding the products themselves is fundamental to understanding how the cinema will perform.</p>
<p style="margin:0 0 1.2em;">Rather than relying solely on generic loudspeaker assumptions, Sound Proof brings real manufacturer engineering knowledge into the design process.</p>
<h2 style="font-family:'Didact Gothic',sans-serif;font-size:clamp(17px,1.35vw,20px);font-weight:600;color:#213428;letter-spacing:0.02em;line-height:1.3;margin:2.6em 0 0.9em;">Our design philosophy</h2>
<p style="margin:0 0 1.2em;">Sound Proof evaluates the cinema as a complete system. Room geometry, seating layout, loudspeaker selection, subwoofer placement, predicted calibration adjustments and acoustic performance are considered together.</p>
<p style="margin:0 0 1.2em;">CEDIA RP22 separates audio performance into three key characteristics:</p>
<p style="margin:0 0 0.9em;"><strong>Spatial Resolution</strong><br>The ability to accurately position and move sound throughout the cinema.</p>
<p style="margin:0 0 0.9em;"><strong>Dynamic Range</strong><br>The ability to reproduce everything from the quietest detail to the most demanding cinematic moments.</p>
<p style="margin:0 0 0.9em;"><strong>Timbre Matching</strong><br>Maintaining a consistent tonal character as sound moves around the room and across different listening positions.</p>
<p style="margin:0 0 1.2em;">While every project aims to achieve the highest possible performance, real-world cinema design is always a balance between engineering, aesthetics, practicality and budget.</p>
<p style="margin:0 0 1.2em;">Sound Proof exists to help designers make the <strong>best engineering decisions</strong> within those constraints.</p>
<p style="margin:0 0 1.2em;">Rather than treating RP22 as a pass-or-fail exercise, Sound Proof evaluates design options, predicts their expected performance and helps identify which engineering changes are likely to deliver the greatest improvement.</p>
<p style="margin:0 0 1.2em;">The RP22 parameters are <strong>not the objective</strong> of the design process. They provide the evidence against which we assess the quality of the design.</p>
<p style="margin:0 0 1.2em;">The objective is therefore not necessarily to achieve Level 4 in every parameter. It is to achieve the <strong>highest appropriate performance</strong> that the room, the application, the aesthetics and the available budget allow.</p>
<p style="margin:0 0 1.2em;">The right design is the one that delivers the best possible experience while respecting the client's priorities and practical constraints.</p>
<h2 style="font-family:'Didact Gothic',sans-serif;font-size:clamp(17px,1.35vw,20px);font-weight:600;color:#213428;letter-spacing:0.02em;line-height:1.3;margin:2.6em 0 0.9em;">Intelligence with a purpose</h2>
<p style="margin:0 0 1.2em;">Artcoustic Design Intelligence brings together manufacturer engineering knowledge, acoustic modelling, numerical optimisation and AI-assisted design tools.</p>
<p style="margin:0 0 1.2em;">We use these technologies where they bring genuine value to the design process. Artificial intelligence is not a substitute for acoustic engineering, measured product data or professional experience.</p>
<p style="margin:0 0 1.2em;">Moving a seat, repositioning a subwoofer, selecting a different loudspeaker or refining the system configuration can all have a significant effect on performance. Sound Proof helps the designer explore these decisions and understand their consequences before installation begins.</p>
<p style="margin:0 0 1.2em;">The Bass Design Assistant extends this philosophy further by evaluating practical placement options, product capability and predicted calibration adjustments.</p>
<p style="margin:0 0 1.2em;">It helps designers understand <strong>what to change, why it will help and what improvement can realistically be expected.</strong></p>
<p style="margin:0 0 1.2em;">Sometimes the better solution requires additional investment. Sometimes it simply involves positioning the same equipment more effectively.</p>
<p style="margin:0 0 1.2em;">Knowing the difference is an important part of good cinema design.</p>
<h2 style="font-family:'Didact Gothic',sans-serif;font-size:clamp(17px,1.35vw,20px);font-weight:600;color:#213428;letter-spacing:0.02em;line-height:1.3;margin:2.6em 0 0.9em;">Making better decisions together</h2>
<p style="margin:0 0 1.2em;">A client should be able to understand what they are investing in and why.</p>
<p style="margin:0 0 1.2em;">Why might four subwoofers be preferable to two? Why is a particular loudspeaker more appropriate for their room? What would moving the seating position achieve? What does the additional investment actually bring to the experience?</p>
<p style="margin:0 0 1.2em;">These are conversations that experienced cinema designers have with their clients every day. Sound Proof gives them the engineering evidence to support those conversations.</p>
<p style="margin:0 0 1.2em;">The drawings, technical reports, visualisations and client proposals all play an important role, but their value comes from the engineering and considered decisions behind them.</p>
<p style="margin:0 0 1.2em;">Good presentation should communicate a good design, not disguise a poorly considered one.</p>
<h2 style="font-family:'Didact Gothic',sans-serif;font-size:clamp(17px,1.35vw,20px);font-weight:600;color:#213428;letter-spacing:0.02em;line-height:1.3;margin:2.6em 0 0.9em;">Designed by people who understand sound</h2>
<p style="margin:0 0 1.2em;">Sound Proof is the result of decades of experience developing loudspeakers, designing cinema systems and working alongside professional installers.</p>
<p style="margin:0 0 1.2em;">We continue to develop and challenge our methods against established acoustic principles, recognised industry recommendations and established acoustic measurement and simulation tools.</p>
<p style="margin:0 0 1.2em;">We understand the limitations of computer modelling and the importance of professional judgement. Sound Proof is not intended to replace the expertise of a good cinema designer.</p>
<p style="margin:0 0 1.2em;">It is intended to make that expertise more effective.</p>
<p style="margin:0 0 1.2em;">To help professionals design with greater confidence, explain their decisions more clearly and, ultimately, deliver better home cinemas.</p>
<p style="margin:1.4em 0 0;"><strong>That is why we developed Sound Proof.</strong></p>
`;

/**
 * Registry of all known publication content keys and their defaults.
 * Future keys are added here. The admin CMS lists all keys from this
 * registry so the admin sees every manageable document even if no
 * PublicationContent record exists yet.
 */
export const PUBLICATION_CONTENT_REGISTRY = [
  {
    content_key: "about_sound_proof",
    title: "About Sound Proof",
    description: "The closing 'About Sound Proof' page shown in the app, Visual Report, Technical Report, and future proposals.",
    default_html: DEFAULT_ABOUT_SOUND_PROOF_HTML,
  },
];

/**
 * Returns the default HTML for a content key, or an empty string
 * if the key is not in the registry.
 */
export function getDefaultContentHtml(contentKey) {
  const entry = PUBLICATION_CONTENT_REGISTRY.find((e) => e.content_key === contentKey);
  return entry?.default_html || "";
}

/**
 * Returns the registry entry for a content key, or null.
 */
export function getRegistryEntry(contentKey) {
  return PUBLICATION_CONTENT_REGISTRY.find((e) => e.content_key === contentKey) || null;
}