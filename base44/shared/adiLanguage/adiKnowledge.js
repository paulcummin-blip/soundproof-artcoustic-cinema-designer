/**
 * adiKnowledge.js (shared)
 * ------------------------
 * THE EXECUTABLE ADI KNOWLEDGE CATALOGUE.
 *
 * ADI-KNOW-03. This is the only part of ADI Knowledge that reaches a writer. The
 * master reference in docs/ADI_KNOWLEDGE.md records far more than is executable
 * here: a record being written down does not make it active knowledge. A record
 * becomes executable only when it is listed in this catalogue, and section 12 of
 * that reference states which records are approved for writer integration, which
 * are consolidated into a record here, and which are deliberately withheld.
 *
 * ADI-KNOW-03 ACTIVATION. Section 12 reconciles the two lists record by record.
 * Every record added here was already written and reviewed in the master
 * reference; what changed is only that it is now executable. A record whose
 * evidence is outstanding, whose source is unverified, that states a project
 * result, that describes the software, or that merely restates a product identity
 * held in the catalogue is not added, and section 12 says which and why.
 *
 * WHAT EACH RECORD IS. Editorial context, never evidence. A record explains why a
 * design decision matters, or what a technology is for, so the writer can explain
 * an observation it has already been given. No record calculates, grades, selects
 * a product or authorises a claim. The frozen evidence pack establishes what is
 * true; the claim validator stays authoritative.
 *
 * WHY IT IS A CATALOGUE AND NOT A LIST OF IF-STATEMENTS. ADI-LANGUAGE-01B's first
 * version offered records in a fixed chain and stopped at three, so the records
 * written earliest occupied the positions and a genuine architectural priority
 * could be left with a single extract. Selection is now scored: a record competes
 * on the sections this writer was given and on this cinema's own verified
 * characteristics, and the order of this file decides nothing. Ties fall to the
 * record's declared editorial weight and then to a stable hash of its id, so
 * reordering the catalogue can never change what a writer receives.
 *
 * NO DUPLICATE AUTHORITIES. The array classification is read from the shared
 * product catalogue, never restated. Withheld material from the master reference
 * (X-excluded, X-unverified, X-historical, W-workflow) is not present here at all,
 * so it cannot be selected by any project. Records whose evidence is still
 * outstanding (a crossover point, a clearance figure, a correction curve) are
 * deliberately absent for the same reason.
 *
 * Pure: no React, no SDK, no runtime-specific APIs, no document retrieval.
 */

import { catalogueProductsInText } from '../proposalProductCatalogue.js';

/** The writer sections a record can attach itself to. */
const SUMMARY = 'decision_summary';
const OVERALL = 'overall_design';
const HIGHLIGHTS = 'key_performance_highlights';
const CHANGES = 'what_changes';
const SAME = 'what_stays_same';
const OPTIONS = 'presented_options';
const SPATIAL = 'spatial_resolution';
const DYNAMIC = 'dynamic_range';
const TIMBRE = 'timbre_matching';

/** The sections that make a document a general statement about the cinema. */
const GENERAL_SECTIONS = Object.freeze([SUMMARY, OVERALL, HIGHLIGHTS]);

/** A recorded customer priority or an exceptional published result. */
/**
 * A recorded customer priority or an exceptional published result.
 *
 * `modest_evidence` is deliberately absent, although the lesson selector weights
 * it: there it makes honest writing about a modest result more likely, which is a
 * different purpose. As a knowledge driver it would pull architectural and
 * cancellation guidance into every ordinary design regardless of what the cinema
 * is actually like, so a record is never offered on the strength of it.
 */
const PRIORITY_SIGNALS = Object.freeze([
  'dialogue_priority',
  'family_shared_use',
  'architectural_priority',
  'bass_priority',
  'recorded_customer_priority',
  'exceptional_bass_consistency',
  // REPORT-08E. A published output assessment is not a customer priority, but it
  // is the one condition under which the equalisation allowance may be explained,
  // and it is stated only where the Parameter 14 assessment published both the
  // selected target and the post-equalisation capability. It therefore carries the
  // same weight as a recorded priority, and it fires for no other design.
  'published_output_assessment',
]);

/**
 * HOW MANY EXTRACTS ONE REQUEST MAY RECEIVE. ADI-KNOW-03.
 *
 * Three was measured against the reviewed set of thirteen records, where the
 * selection was a fixed chain and two fixtures received a single extract. With a
 * scored catalogue the fourth position is what lets a cinema state both its
 * structural facts and its own recorded priority. The records are deliberately
 * short, so the four together cost less than the three longer originals did; the
 * measured contribution is recorded in docs/ADI_KNOWLEDGE.md section 12.
 */
export const ADI_KNOWLEDGE_SELECTION_LIMIT = 4;

/**
 * THE CATALOGUE.
 *
 *   id      stable reference in docs/ADI_KNOWLEDGE.md
 *   klass   K1 general principle, K2 manufacturer philosophy, K3 product
 *           characteristic, K4 conditional application. No K5 record appears: a
 *           project's own result is published engineering, never background.
 *   source  the reviewed source note the principle was read from
 *   topic   the one idea the record makes, so two records never spend two
 *           positions on the same point
 *   sections the writer sections the record is useful for
 *   signals  this cinema's verified characteristics that make it more relevant
 *   requires / excludes  a stated fact that makes the record inapplicable
 *   fact    'arrays' or 'subs': a product fact that must actually be recorded
 *   broad   usable as background when the document makes a general statement
 *   weight  editorial centrality, used only to break an exact tie
 */
export const ADI_KNOWLEDGE_RECORDS = Object.freeze([
  // ---- THE REVIEWED PRODUCTION SET -----------------------------------------
  // These thirteen were the whole executable catalogue before ADI-KNOW-03. Their
  // ids, wording and topics are unchanged.
  {
    id: 'K-A01-03',
    klass: 'K1',
    source: 'DIA pp. 2, 4-5; ART p. 3',
    topic: 'voice',
    weight: 2,
    broad: true,
    sections: [SUMMARY, TIMBRE, SPATIAL, DYNAMIC],
    signals: ['dialogue_priority'],
    text: 'Following a quiet exchange matters whatever the display. Explain the actual centre arrangement. Loudness alone cannot prove intelligibility.',
  },
  {
    id: 'K-B14-01',
    klass: 'K2',
    source: 'ART p. 5',
    topic: 'fit',
    weight: 2,
    broad: true,
    sections: [CHANGES, SAME, OPTIONS, OVERALL],
    signals: ['architectural_priority'],
    text: 'If dimensions and mounting are confirmed, explain what space a shallow cabinet leaves for the interior. Check clearance before suggesting a fit.',
  },
  {
    id: 'K-A08-01',
    klass: 'K1',
    source: 'BAS p. 3',
    topic: 'bass',
    weight: 3,
    broad: true,
    sections: [TIMBRE, DYNAMIC, CHANGES],
    signals: ['exceptional_bass_consistency', 'multiple_subwoofers'],
    text: 'Explain what consistent bass means across the assessed seats. Depth and maximum level need separate evidence.',
  },
  {
    id: 'K-B07-02',
    klass: 'K1',
    source: 'DIA p. 3',
    topic: 'deployment',
    weight: 2,
    broad: true,
    sections: [TIMBRE, DYNAMIC, CHANGES],
    signals: ['multiple_subwoofers', 'bass_priority'],
    text: 'Separate bass sources let the designer explore positions independently of the picture. Explain the actual placement. Quantity alone proves no improvement.',
  },
  {
    id: 'K-A05-01',
    klass: 'K1',
    source: 'DYN pp. 3-4',
    topic: 'contrast',
    weight: 2,
    broad: true,
    sections: [DYNAMIC, OVERALL],
    signals: ['strong_dynamic_range'],
    text: 'A film can cut from conversation to a sudden orchestral peak. Output capability speaks to the peak. Quiet detail also depends on background noise.',
  },
  {
    id: 'K-B04-02',
    klass: 'K4',
    source: 'ART p. 1',
    topic: 'array',
    weight: 2,
    broad: true,
    fact: 'arrays',
    sections: [SPATIAL, CHANGES, OPTIONS],
    signals: ['array_model_specified'],
    text: 'For confirmed arrays only, driver orientation helps shape where sound is directed. Discuss actual coverage only with model and seat evidence. Never generalise across the system.',
  },
  {
    id: 'K-A04-01',
    klass: 'K1',
    source: 'SPA p. 4',
    topic: 'position',
    weight: 2,
    broad: true,
    sections: [SPATIAL],
    signals: ['strong_spatial_resolution'],
    text: 'Describe movement via positions actually present around the listener. Tie any placement benefit to its assessed scope.',
  },
  {
    id: 'K-A10-03',
    klass: 'K1',
    source: 'USE pp. 6-7',
    topic: 'audience',
    weight: 2,
    broad: true,
    sections: [SUMMARY, OVERALL, OPTIONS],
    signals: ['multiple_seating_rows', 'family_shared_use'],
    text: 'Explain a decision that serves the shared audience. Assessments across rows do not establish identical experiences.',
  },
  {
    id: 'K-C01-05',
    klass: 'K3',
    source: 'product owner confirmation 21 Dec 2026; ART p. 2; SCR p. 4',
    topic: 'enclosure',
    weight: 2,
    broad: true,
    fact: 'subs',
    sections: [CHANGES, OVERALL],
    signals: ['architectural_priority', 'bass_priority', 'compact_room'],
    text: 'Artcoustic subwoofers use sixth-order bandpass construction. Usually leave that term out. Explain placement freedom only with verified dimensions and positions. No performance follows from enclosure type alone.',
  },
  {
    id: 'K-A08-03',
    klass: 'K1',
    source: 'USE pp. 13-14; BAS p. 3',
    topic: 'quantity',
    weight: 2,
    broad: true,
    sections: [CHANGES, OPTIONS, SAME],
    signals: ['multiple_subwoofers'],
    text: 'Extra bass positions can help manage differences between seats. Only the seat results establish consistency.',
  },
  {
    id: 'K-A08-04',
    klass: 'K4',
    source: 'BAS p. 4',
    topic: 'routing',
    weight: 1,
    sections: [CHANGES, OPTIONS],
    signals: ['multiple_subwoofers', 'front_rear_subwoofers'],
    text: 'Two sockets can share one feed, and relative arrival times affect summation. Symmetry may suit a shared feed; only the recorded routing shows it.',
  },
  {
    id: 'K-A11-01',
    klass: 'K1',
    source: 'ADI-LANG-001 conditions, D06',
    topic: 'picture',
    weight: 2,
    broad: true,
    sections: [SUMMARY, OVERALL, SPATIAL],
    signals: ['front_projection_screen', 'large_screen'],
    text: 'Explain the scale of the picture from the seating. Projection screen size always means image width.',
  },
  {
    id: 'K-B02-01',
    klass: 'K1',
    source: 'ADI-LANG-027; ARR pp. 2-3; FOC pp. 3-4',
    topic: 'product',
    weight: 2,
    broad: true,
    fact: 'products',
    sections: [OPTIONS, OVERALL, SAME, CHANGES],
    signals: ['long_listening_distance', 'compact_room', 'large_screen'],
    text: 'Consider screen width, listening distance and space when explaining model choice. Only attribute a reason the designer recorded.',
  },
  {
    id: 'K-A07-05',
    klass: 'K4',
    source: 'REPORT-08E',
    topic: 'reserve',
    weight: 2,
    broad: true,
    sections: [DYNAMIC, TIMBRE, OVERALL, SUMMARY],
    // REPORT-08E. Offered only where the Parameter 14 assessment published both a
    // selected target and a post-equalisation capability, which is the one
    // condition the principle describes. A design with a subwoofer but no
    // published pair states the signal false, so this is never general advice
    // about every cinema that happens to own a subwoofer.
    signals: ['published_output_assessment'],
    text: 'Subwoofer capability is specified with allowance for the equalisation this room needs and the safety margin the assessment applies, so the system meets its selected output target at the reference position rather than only on paper. That allowance is already spent in the published capability, so the difference to the target is not spare headroom.',
  },

  // ---- THE CINEMA EXPERIENCE ------------------------------------------------
  {
    id: 'K-A01-01',
    klass: 'K1',
    source: 'DYN pp. 2-3',
    topic: 'experience',
    weight: 1,
    broad: true,
    sections: [SUMMARY, OVERALL, DYNAMIC, SPATIAL, TIMBRE],
    text: 'Where sound comes from, how far its level moves and whether it keeps its character are three separate achievements. Explain the one this decision serves.',
  },
  {
    id: 'K-A01-02',
    klass: 'K1',
    source: 'SPA pp. 2-3',
    topic: 'immersion',
    weight: 1,
    broad: true,
    sections: [SPATIAL, OVERALL, SUMMARY],
    signals: ['strong_spatial_resolution'],
    text: 'Direction and separation let sound suggest a space beyond the picture. Describe the layout that provides it, never the volume.',
  },
  {
    id: 'K-A02-01',
    klass: 'K4',
    source: 'WAL p. 2; SCR p. 2',
    topic: 'behind_screen',
    weight: 1,
    requires: ['front_stage_behind_screen'],
    sections: [SPATIAL, OVERALL, SUMMARY, CHANGES],
    signals: ['front_stage_behind_screen', 'acoustically_transparent_screen'],
    text: 'Where the centre sits inside the picture, dialogue stays with the face. Say this only for a confirmed behind-screen centre.',
  },

  // ---- ADI-KNOW-03 ACTIVATION: the reviewed records that were documented and
  // not yet executable. Each one was already written and reviewed in section 5 or
  // 6 of docs/ADI_KNOWLEDGE.md; nothing here restates a withheld or unverified
  // claim, and no record below asserts a performance characteristic.
  {
    id: 'K-A02-02',
    klass: 'K4',
    source: 'SCR p. 3',
    topic: 'clearance_picture',
    weight: 1,
    sections: [CHANGES, OVERALL],
    signals: ['front_stage_behind_screen'],
    text: 'A subwoofer placed against the screen can move the fabric. Say this only where the design records that position, and claim no immunity from vibration.',
  },
  {
    id: 'K-A02-03',
    klass: 'K4',
    source: 'SPA p. 3',
    topic: 'objects',
    weight: 1,
    sections: [SPATIAL],
    signals: ['additional_equipment'],
    text: 'The layout supplies the positions and the format decides how they are used. More cabinets on a shared feed add no independent position.',
  },
  {
    id: 'K-A04-04',
    klass: 'K4',
    source: 'SPA p. 5',
    topic: 'electronics',
    weight: 1,
    sections: [OPTIONS, CHANGES],
    signals: ['additional_equipment'],
    text: 'Rendered channels, available outputs and powered channels can differ. Explain an amplifier as part of the design rather than an add-on.',
  },
  {
    id: 'K-B09-01',
    klass: 'K1',
    source: 'ART p. 3; DIA p. 2',
    topic: 'dialogue_foundation',
    weight: 1,
    sections: [SUMMARY, OVERALL, TIMBRE],
    signals: ['family_shared_use'],
    text: 'Following dialogue is fundamental whatever the display or the channel count. Explain the arrangement, and claim no intelligibility result.',
  },

  // ---- DIALOGUE, TIMBRE AND THE TWO HALVES OF THE SYSTEM ---------------------
  {
    id: 'K-A03-04',
    klass: 'K4',
    source: 'DIA p. 3',
    topic: 'subsat',
    weight: 1,
    sections: [TIMBRE, DYNAMIC, OVERALL, CHANGES],
    signals: ['multiple_subwoofers'],
    text: 'A crossover hands the low frequencies to sources placed for bass, so the screen loudspeakers keep a narrower duty. Never imply a subwoofer unloads an unfiltered loudspeaker.',
  },
  {
    id: 'K-B07-01',
    klass: 'K4',
    source: 'DIA p. 3; ART p. 3',
    topic: 'subsat',
    weight: 1,
    sections: [TIMBRE, OVERALL, CHANGES],
    signals: ['multiple_subwoofers'],
    text: 'Separating the bass duty lets the screen loudspeakers work in a narrower band while the bass sources sit where the room suits them.',
  },
  {
    id: 'K-B09-03',
    klass: 'K4',
    source: 'DIA p. 3; ART p. 3',
    topic: 'filtering',
    weight: 1,
    sections: [TIMBRE, CHANGES],
    signals: ['multiple_subwoofers'],
    text: 'Filtering the main loudspeakers reduces the low-frequency workload they carry. Explain it only where the filtering is recorded.',
  },
  {
    id: 'K-A06-01',
    klass: 'K1',
    source: 'DYN p. 3',
    topic: 'timbre',
    weight: 1,
    sections: [TIMBRE],
    signals: ['identical_screen_speakers', 'mixed_screen_models'],
    text: 'A sound that moves should keep its character between loudspeakers. Identical screen models help, but only the assessed result shows what each seat hears.',
  },
  {
    id: 'K-A06-02',
    klass: 'K1',
    source: 'USE pp. 3, 7',
    topic: 'coverage_scope',
    weight: 1,
    sections: [TIMBRE],
    signals: ['mixed_screen_models', 'different_sizes_across_roles'],
    text: 'A coverage result cannot reconstruct in-room tone. Explain coverage as coverage, and never as tonal equivalence between loudspeaker groups.',
  },
  {
    id: 'K-B10-01',
    klass: 'K2',
    source: 'DIA pp. 3-4; FOC pp. 3-4',
    topic: 'timbre',
    weight: 1,
    sections: [TIMBRE, OPTIONS, OVERALL],
    signals: ['mixed_screen_models', 'different_sizes_across_roles'],
    text: 'Common tonal intentions let a system be assembled from different formats. Shared intention still needs each model and the assessed coverage checked.',
  },
  {
    id: 'K-B05-01',
    klass: 'K3',
    source: 'ART p. 3; DIA p. 3',
    topic: 'sensitivity',
    weight: 1,
    sections: [DYNAMIC, OVERALL, OPTIONS],
    signals: ['output_demand'],
    text: 'At comparable conditions a more sensitive loudspeaker reaches a given level with less drive. Say nothing about distortion, compression or sound quality.',
  },

  // ---- SPATIAL RESOLUTION AND POSITIONING -----------------------------------
  {
    id: 'K-A04-02',
    klass: 'K4',
    source: 'SPA p. 4',
    topic: 'smaller_layout',
    weight: 1,
    sections: [SPATIAL, OPTIONS, SAME],
    signals: ['compact_room', 'single_seating_row'],
    text: 'Very close rear loudspeakers can dominate and add little separation. A smaller layout can be the better advice within fixed seating.',
  },
  {
    id: 'K-A04-03',
    klass: 'K4',
    source: 'SPA p. 5',
    topic: 'wides',
    weight: 1,
    sections: [SPATIAL, OPTIONS],
    text: 'Front wides bridge the interval between the screen and the side surrounds. Their value depends on the size of that gap.',
  },
  {
    id: 'K-A09-01',
    klass: 'K1',
    source: 'WAL p. 5',
    topic: 'aiming',
    weight: 1,
    sections: [SPATIAL, OVERALL, CHANGES],
    text: 'Aim and dispersion decide coverage together. A wider nominal angle is not automatically a better result at the seats.',
  },
  {
    id: 'K-A09-03',
    klass: 'K1',
    source: 'USE pp. 7-8; FOC pp. 2-3',
    topic: 'limiting_listener',
    weight: 1,
    sections: [SPATIAL, DYNAMIC, OPTIONS],
    signals: ['long_listening_distance'],
    text: 'The nearest or most sharply off-axis seat can be the harder case. Diagnose which listener limits the result before changing a model.',
  },
  {
    id: 'K-A09-04',
    klass: 'K4',
    source: 'USE p. 7',
    topic: 'overhead',
    weight: 1,
    sections: [SPATIAL, CHANGES],
    signals: ['multiple_seating_rows'],
    text: 'Ceiling height, orientation and row spacing decide whether a middle overhead pair adds coverage. The count alone does not.',
  },
  {
    id: 'K-B04-01',
    klass: 'K2',
    source: 'ART p. 1',
    topic: 'array_source',
    weight: 1,
    fact: 'arrays',
    sections: [SPATIAL, OVERALL],
    signals: ['array_model_specified'],
    text: 'Closely spaced, in-phase drive units can work as one source rather than separate cabinets. The result belongs to the specific model.',
  },
  {
    id: 'K-B04-03',
    klass: 'K4',
    source: 'ART p. 1; ARR p. 2',
    topic: 'directivity',
    weight: 1,
    fact: 'arrays',
    sections: [SPATIAL, TIMBRE],
    signals: ['array_model_specified'],
    text: 'Directivity can put energy on the seats instead of the surfaces that serve no listener. Reducing room interaction needs evidence, not the pattern alone.',
  },
  {
    id: 'K-B06-01',
    klass: 'K1',
    source: 'WAL p. 5; FOC pp. 2-3',
    topic: 'coverage',
    weight: 1,
    sections: [SPATIAL, TIMBRE],
    text: 'A published nominal angle is not a coverage result. What reaches a seat depends on axis, distance and frequency.',
  },
  {
    id: 'K-B06-02',
    klass: 'K4',
    source: 'ARR p. 4',
    topic: 'vertical',
    weight: 1,
    sections: [SPATIAL, CHANGES],
    signals: ['multiple_seating_rows'],
    text: 'Narrower vertical radiation can reduce floor and ceiling excitation, and the same pattern can miss a raised row.',
  },

  // ---- BASS AND ROOM BEHAVIOUR ----------------------------------------------
  {
    id: 'K-A07-01',
    klass: 'K1',
    source: 'BAS p. 2',
    topic: 'placement',
    weight: 1,
    sections: [DYNAMIC, CHANGES, OVERALL],
    signals: ['bass_priority', 'multiple_subwoofers'],
    text: 'Model the positions the room allows against the actual seats before choosing a product. Position is the largest free variable in bass design.',
  },
  {
    id: 'K-A07-02',
    klass: 'K1',
    source: 'BAS p. 2',
    topic: 'cancellation',
    weight: 1,
    sections: [DYNAMIC, CHANGES, OPTIONS],
    signals: ['bass_priority'],
    text: 'Moving a source can reduce a deep cancellation where more power cannot. Move before adding output.',
  },
  {
    id: 'K-B08-01',
    klass: 'K2',
    source: 'ART p. 2',
    topic: 'enclosure',
    weight: 1,
    fact: 'subs',
    sections: [CHANGES, OVERALL],
    text: 'The useful band is shaped by the enclosure as well as the driver. Explain placement freedom, not performance.',
  },
  {
    id: 'K-B08-02',
    klass: 'K4',
    source: 'ART p. 2; SCR p. 4',
    topic: 'compactness',
    weight: 1,
    fact: 'subs',
    sections: [CHANGES, OPTIONS, OVERALL],
    signals: ['architectural_priority', 'compact_room'],
    text: 'Useful output from a small enclosure can make more positions physically usable, and position is what the bass result depends on.',
  },

  // ---- SEATING --------------------------------------------------------------
  {
    id: 'K-A10-02',
    klass: 'K4',
    source: 'VAL p. 4',
    topic: 'intervals',
    weight: 1,
    sections: [SPATIAL, OPTIONS],
    signals: ['multiple_seating_rows'],
    text: 'Permitted positions and the gaps between them answer different questions. A long room can be valid and still leave wide intervals.',
  },
  {
    id: 'K-A05-03',
    klass: 'K1',
    source: 'DYN p. 4; ARR p. 4',
    topic: 'distance',
    weight: 1,
    sections: [DYNAMIC, OVERALL, CHANGES],
    signals: ['long_listening_distance'],
    text: 'A longer listening distance raises the requirement for the same level at the seats. Treat distance as a design input.',
  },

  // ---- THE SCREEN WALL AND ARCHITECTURE -------------------------------------
  {
    id: 'K-A12-01',
    klass: 'K4',
    source: 'WAL p. 2',
    topic: 'front_wall',
    weight: 1,
    sections: [CHANGES, OVERALL, OPTIONS],
    signals: ['architectural_priority', 'front_stage_behind_screen'],
    text: 'A separate frame keeps brackets adjustable and serviceable behind the screen. Explain the depth reserved only where the construction provides it.',
  },
  {
    id: 'K-A12-02',
    klass: 'K1',
    source: 'WAL p. 3',
    topic: 'boundary',
    weight: 1,
    sections: [TIMBRE, DYNAMIC, OVERALL],
    signals: ['architectural_priority'],
    text: 'The wall is part of the loudspeaker environment, and its effect reaches above the bass. No correction figure transfers from another room.',
  },
  {
    id: 'K-A12-03',
    klass: 'K4',
    source: 'WAL p. 4',
    topic: 'enclosure_cavity',
    weight: 1,
    sections: [CHANGES, OVERALL, OPTIONS],
    signals: ['architectural_priority'],
    text: 'Volume, damping and rigidity shape the designed response, and a shared cavity can couple two loudspeakers. Avoid blanket judgements about in-wall products.',
  },
  {
    id: 'K-B03-01',
    klass: 'K2',
    source: 'ART pp. 1, 5',
    topic: 'shallow_wall',
    weight: 1,
    sections: [CHANGES, OVERALL, OPTIONS],
    signals: ['architectural_priority'],
    text: 'Shallow cabinets let a cinema be built into a domestic room without the depth a freestanding system needs. Check the recorded wall depth first.',
  },
  {
    id: 'K-B14-02',
    klass: 'K4',
    source: 'ART p. 5; WAL p. 6',
    topic: 'aim_later',
    weight: 1,
    sections: [CHANGES, OPTIONS],
    signals: ['architectural_priority'],
    text: 'Independent mounting lets height and angle be set during installation, which matters where the wall build is fixed or the room is refurbished.',
  },
  {
    id: 'K-B14-03',
    klass: 'K4',
    source: 'ART pp. 4-5',
    topic: 'less_construction',
    weight: 1,
    sections: [OPTIONS, OVERALL, CHANGES],
    signals: ['architectural_priority'],
    text: 'A surface-mounted solution can reduce the construction a room needs while keeping the intended aim. Never promise a saving in cost or time.',
  },
  {
    id: 'K-B14-04',
    klass: 'K4',
    source: 'ART p. 4; WAL p. 3',
    topic: 'mounting',
    weight: 1,
    sections: [TIMBRE, CHANGES, OPTIONS],
    signals: ['architectural_priority'],
    text: 'Flush and surface mounting solve different problems, and the audible difference depends on the loudspeaker, the baffle and the treatment.',
  },

  // ---- SCALABILITY AND PRODUCT SELECTION ------------------------------------
  {
    id: 'K-B01-01',
    klass: 'K2',
    source: 'ART pp. 1-5; DIA pp. 3-4',
    topic: 'range',
    weight: 1,
    sections: [OPTIONS, OVERALL, CHANGES],
    signals: ['different_sizes_across_roles', 'specification_scalability'],
    text: 'The range is a set of related design decisions, not a ladder of models. Explain the format that suits this room.',
  },
  {
    id: 'K-B02-02',
    klass: 'K1',
    source: 'FOC pp. 3-4',
    topic: 'smaller_model',
    weight: 1,
    sections: [OPTIONS, OVERALL, SAME],
    signals: ['different_sizes_across_roles', 'compact_room'],
    text: 'A shorter surround distance can let a smaller model meet the duty. Check coverage, output and tonal fit before assuming a larger cabinet.',
  },

  // ---- DECISIONS BEFORE EXPENDITURE ----------------------------------------
  {
    id: 'K-A13-01',
    klass: 'K1',
    source: 'VAL pp. 2, 6',
    topic: 'sequence',
    weight: 1,
    broad: true,
    sections: [SUMMARY, OPTIONS, OVERALL, CHANGES],
    text: 'Geometry, seating and cable routes are cheaper to change on paper. Put the decisions before the expenditure.',
  },
  {
    id: 'K-A13-03',
    klass: 'K4',
    source: 'VAL p. 5',
    topic: 'processing',
    weight: 1,
    sections: [OPTIONS, CHANGES, SPATIAL],
    signals: ['additional_equipment'],
    text: 'An installed renderer may have useful spare capacity that addresses an identified gap. Confirm the format, the feeds and the amplification first.',
  },
  {
    id: 'K-A14-02',
    klass: 'K4',
    source: 'FOC p. 5',
    topic: 'comparison',
    weight: 1,
    sections: [OPTIONS, SUMMARY],
    text: 'A room with different objectives makes a trade-off audible. Offer a comparison only where the rooms and setups are confirmed.',
  },
]);

/** A stable, order-independent tie rank derived from a record's own id. */
function stableRank(id) {
  const text = String(id || '');
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** Whether a stated project fact rules the record out. An absent fact rules out nothing. */
function passesGates(record, signals) {
  for (const id of record.requires || []) {
    if (signals[id] === false) return false;
  }
  for (const id of record.excludes || []) {
    if (signals[id] === true) return false;
  }
  return true;
}

/**
 * ADI-KNOW-03. How many records may name the same section in one selection.
 *
 * Without a limit the four positions could all be spent on the section that ranks
 * highest, and the document would read as though only one of its subjects had any
 * understanding behind it. Two is enough for a section to be developed properly and
 * few enough that the remaining positions reach a different subject.
 */
export const ADI_KNOWLEDGE_SECTION_CAP = 2;

/**
 * The section a record is chiefly about: the first section it names that this
 * writer was actually given. A broad record that names no requested section is
 * grouped as general, so it never displaces a record written for a real section.
 */
function primarySection(record, wanted) {
  const listed = Array.isArray(record.sections) ? record.sections : [];
  return listed.find((id) => wanted.has(id)) || 'general';
}

/**
 * Select the knowledge this writing task receives.
 *
 * A record is eligible when it matches a section this writer was given, or when
 * this cinema states a characteristic the record is about. A record marked broad
 * is also eligible for a document that makes a general statement about the cinema.
 * Nothing else is offered: knowledge that exists but does not apply is not sent.
 *
 * @param {Object} input
 * @param {Array<string>} input.sections — the writer sections actually requested
 * @param {Object|null} input.signals — this cinema's verified relevance signals
 * @param {Object} [input.stated] — the stated facts behind those signals
 * @returns {Array<{id, topic, klass, source, text}>}
 */
export function selectAdiKnowledge({ sections = [], signals: s, stated = {} } = {}) {
  if (!s || !Array.isArray(sections) || sections.length === 0) return [];
  const wanted = new Set(sections);
  const general = GENERAL_SECTIONS.some((id) => wanted.has(id));

  // A product fact must actually be recorded: a claimed signal is never enough.
  const products = (stated.models || []).flatMap((name) => catalogueProductsInText(name));
  const facts = {
    arrays: products.some((product) => product.array === true),
    subs: products.some((product) => product.kind === 'subwoofer') && stated.subwoofers > 0,
    // A record about explaining model choice is offered only when a model was
    // actually recorded: a claimed signal is never enough.
    products: products.length > 0,
  };

  const candidates = [];
  for (const record of ADI_KNOWLEDGE_RECORDS) {
    if (!passesGates(record, s)) continue;
    if (record.fact && !facts[record.fact]) continue;
    const sectionMatch = record.sections.reduce((total, id) => total + (wanted.has(id) ? 1 : 0), 0);
    const signalMatch = (record.signals || []).reduce((total, id) => {
      if (s[id] !== true) return total;
      return total + (PRIORITY_SIGNALS.includes(id) ? 3 : 1);
    }, 0);
    const broad = record.broad === true && general;
    // The record's own section list is the gate: it is offered for a section it
    // names, or — when it is broad — for a document that makes a general
    // statement about the cinema. A record is never offered for a section it
    // does not name.
    if (sectionMatch === 0 && !broad) continue;
    // A record that declares the characteristics it is about is offered only
    // when this cinema states one of them. A record that declares none is a
    // general principle, and only a broad one reaches a general statement.
    if (record.signals && record.signals.length > 0) {
      if (signalMatch === 0) continue;
    } else if (!broad) continue;
    candidates.push({
      record,
      score: (sectionMatch * 10) + (signalMatch * 45) + ((record.weight || 0) * 3) + (broad ? 2 : 0),
    });
  }

  candidates.sort((a, b) => (b.score - a.score) || (stableRank(a.record.id) - stableRank(b.record.id)));

  const take = (record, section) => ({
    id: record.id,
    topic: record.topic,
    klass: record.klass,
    source: record.source,
    section,
    text: record.text,
  });

  // ADI-KNOW-03. Two passes, both deterministic and both scored by the same
  // ranking, so the writer's understanding is spread across the document rather
  // than spent four times on the section that happens to rank highest.
  //
  // Pass one: one record per topic, and at most ADI_KNOWLEDGE_SECTION_CAP records
  // that name the same section. Pass two fills any remaining position from the
  // same ranking without the section cap, so a document that requests a single
  // section (the Design Intent) still receives its full allowance. Nothing is
  // promoted, nothing leaves score order, and the first position is untouched.
  const picks = [];
  const topics = new Set();
  const perSection = new Map();
  for (const { record } of candidates) {
    if (picks.length >= ADI_KNOWLEDGE_SELECTION_LIMIT) break;
    if (topics.has(record.topic)) continue;
    const section = primarySection(record, wanted);
    const used = perSection.get(section) || 0;
    if (used >= ADI_KNOWLEDGE_SECTION_CAP) continue;
    topics.add(record.topic);
    perSection.set(section, used + 1);
    picks.push(take(record, section));
  }
  if (picks.length < ADI_KNOWLEDGE_SELECTION_LIMIT) {
    for (const { record } of candidates) {
      if (picks.length >= ADI_KNOWLEDGE_SELECTION_LIMIT) break;
      if (topics.has(record.topic)) continue;
      topics.add(record.topic);
      picks.push(take(record, primarySection(record, wanted)));
    }
  }
  return picks;
}

/** Every executable record id, for the audit and the tests. */
export const ADI_KNOWLEDGE_RECORD_IDS = Object.freeze(ADI_KNOWLEDGE_RECORDS.map((record) => record.id));

export default selectAdiKnowledge;