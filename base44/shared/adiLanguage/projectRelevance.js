/**
 * projectRelevance.js (shared)
 * ----------------------------
 * ADI-LANGUAGE-01B: WHAT THIS CINEMA ACTUALLY IS, reduced to the small allow-list
 * of verified facts editorial selection is permitted to consider.
 *
 * WHY IT EXISTS. ADI Language used to be selected from the document type and the
 * requested section names alone, so a compact two-subwoofer family room and a
 * reference four-subwoofer cinema requesting the same sections received the same
 * guidance. This module reads the facts the writer was ALREADY given and states
 * them as a compact signal map, so the selector can offer the guidance this
 * cinema actually needs.
 *
 * WHAT IT IS NOT.
 *   - It is not a second engineering authority. It calculates nothing, grades
 *     nothing, rounds nothing and mints no claim. Every value it reads is copied
 *     from the frozen evidence pack or from the verified interpretation the
 *     writer already holds.
 *   - It is not a product classifier. The only product knowledge here is the
 *     manufacturer-confirmed array classification, read from the shared product
 *     catalogue: a recorded model name that resolves to one of those seven
 *     products is an array; nothing is inferred from family, driver count, naming
 *     pattern, cabinet size or appearance.
 *   - It is not a customer-preference engine. A preference is a signal only
 *     where the approved brief or the verified interpretation records one. It is
 *     never inferred from the product schedule.
 *   - It never mutates the writer input, the pack or any stored project data.
 *
 * TRI-STATE SIGNALS. A signal is true, false, or absent. Absent means the fact
 * was not stated, and a lesson is never excluded because of an absent fact: an
 * unknown project is treated as "no evidence against it", never as a negative.
 * Only a stated fact can exclude guidance.
 *
 * The raw customer text is read here for keyword presence and never leaves this
 * module: only booleans travel onward, so no customer wording can become an
 * instruction to a selection rule.
 *
 * Written without an em dash, because its text reaches the writer prompt.
 *
 * Pure: no React, no SDK, no runtime-specific APIs.
 */

import { PRODUCT_CATALOGUE, catalogueProductsInText } from '../proposalProductCatalogue.js';

/**
 * THE MANUFACTURER-CONFIRMED ARRAY PRODUCTS. Exactly seven current models carry
 * the classification: the EVOLVE 4-2, EVOLVE 6-3 and EVOLVE 8-4, and the Spitfire
 * Q 4-3, Q 6-3, Q 4-5 and Q 8-5. Every other loudspeaker is non-array and must be
 * described on its own characteristics.
 *
 * The list is not repeated here: it is read from the one place the fact is
 * recorded, the shared product catalogue, so a second editorial consumer cannot
 * drift from it. A recorded model name is resolved to a catalogue product through
 * that catalogue's own matcher, which accepts the catalogue spelling, case and
 * spacing variants. Nothing is inferred from a family, a naming pattern, a driver
 * count, a cabinet size or an appearance, and a product added later is non-array
 * until the manufacturer confirms it.
 */
export const ADI_ARRAY_MODEL_KEYS = Object.freeze(
  PRODUCT_CATALOGUE.filter((product) => product.array === true).map((product) => product.key),
);

/** The same seven products, by the label the catalogue gives them. */
export const ADI_ARRAY_MODELS = Object.freeze(
  PRODUCT_CATALOGUE.filter((product) => product.array === true).map((product) => product.label),
);

/**
 * True only when the model recorded in the frozen schedule resolves, through the
 * shared product catalogue, to one of those seven products. A name the catalogue
 * cannot resolve, a model added later, and every other loudspeaker are non-array.
 */
const isApprovedArrayModel = (model) =>
  catalogueProductsInText(model).some((product) => ADI_ARRAY_MODEL_KEYS.includes(product.key));

/** Every signal this module can state, for the audit and the tests. */
export const ADI_RELEVANCE_SIGNAL_IDS = Object.freeze([
  'single_seating_row',
  'multiple_seating_rows',
  'single_subwoofer',
  'multiple_subwoofers',
  'front_rear_subwoofers',
  'identical_screen_speakers',
  'mixed_screen_models',
  'different_sizes_across_roles',
  'array_model_specified',
  'front_projection_screen',
  'acoustically_transparent_screen',
  'front_stage_behind_screen',
  'large_screen',
  'long_listening_distance',
  'compact_room',
  'additional_equipment',
  'strong_dynamic_range',
  'strong_bass_output',
  'published_output_assessment',
  'strong_spatial_resolution',
  'exceptional_bass_consistency',
  'notable_strength',
  'modest_evidence',
  'dialogue_priority',
  'family_shared_use',
  'architectural_priority',
  'bass_priority',
  'recorded_customer_priority',
  'output_demand',
  'multiple_bass_sources',
  'specification_scalability',
]);

/**
 * THE PRIORITY SIGNALS. A recorded customer priority, a recorded architectural or
 * bass priority, or a genuinely exceptional published result says far more about
 * what this copy should be good at than a structural count does. Every design with
 * four overhead loudspeakers has additional equipment; only this customer has told
 * us dialogue matters. Selection therefore weighs these signals above the rest, so
 * a lesson that answers this customer's own priority outranks a generic lesson that
 * merely lists more sections.
 */
export const ADI_PRIORITY_RELEVANCE_SIGNALS = Object.freeze([
  'dialogue_priority',
  'family_shared_use',
  'architectural_priority',
  'bass_priority',
  'recorded_customer_priority',
  'exceptional_bass_consistency',
  'modest_evidence',
]);

/**
 * THE EVIDENCE-CLASSIFICATION SIGNALS. ADI-KNOW-03.
 *
 * These are the only two signals that classify how good this design's published
 * results actually are, rather than what the design is made of or what the
 * customer asked for. A lesson whose own eligibility depends on one of them is
 * guidance about interpreting the strength of the evidence, and it is necessarily
 * narrow: it lists few sections, and its condition is met only by the designs that
 * genuinely qualify.
 *
 * Selection gives that guidance a coverage position (selectAdiLanguageGuidance.js),
 * so evidence strength is never interpreted only by general lessons. The
 * classification is read here and nowhere else: it grades nothing and states no
 * result.
 */
export const ADI_EVIDENCE_CLASSIFICATION_SIGNALS = Object.freeze([
  'notable_strength',
  'modest_evidence',
]);

function asText(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function asNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function asList(value) {
  return Array.isArray(value) ? value : [];
}

/** A model name as it is compared: uppercase, single-spaced. */
function normaliseModel(value) {
  const text = asText(value);
  return text ? text.toUpperCase().replace(/\s+/g, ' ').trim() : null;
}

/** The facts of the primary design: the first option the pack carries. */
function primaryFacts(input) {
  const options = asList(input?.evidence_pack?.options);
  return options[0]?.facts || {};
}

/** The ranked strength stories of the primary design, as the writer was given them. */
function primaryStories(input) {
  const options = asList(input?.evidence?.options);
  return asList(options[0]?.strength_stories);
}

/** Every recorded product row across the design's own schedule. */
function productRows(facts) {
  return asList(facts?.system?.products)
    .map((row) => ({
      area: asText(row?.area) || asText(row?.key) || null,
      value: asText(row?.value) || null,
    }))
    .filter((row) => row.value);
}

/** The model or models a product row states, split on the schedule's separators. */
function rowModels(row) {
  const value = asText(row?.value);
  if (!value) return [];
  return value
    .split(/[+,/]|(?:\s+x\s+)/i)
    .map(normaliseModel)
    .filter(Boolean);
}

/** The row that states the front stage (LCR) model, where the schedule has one. */
function frontStageRow(rows) {
  return rows.find((row) => /^(lcr|front|screen)$/i.test(String(row.area || ''))
    || /front\s*(left|lcr)|screen\s*channel/i.test(String(row.area || ''))) || null;
}

/** The text of the approved brief and the verified interpretation, for keyword presence only. */
function recordedText(input) {
  const brief = input?.editorial_brief || {};
  const view = input?.design_interpretation?.view || {};
  return [
    asText(brief.client_brief),
    asText(brief.narrative_brief),
    asText(brief.designer_notes),
    ...asList(brief.material_objectives).map((entry) => asText(entry?.instruction)),
    asText(view.intended_use),
    asText(view.room_type),
    asText(view.presentation),
    ...asList(view.constraints),
    ...asList(view.design_decisions),
  ].filter(Boolean).join('\n');
}

/** The level the pack states for one parameter, where it states one. */
function levelFor(facts, parameterId) {
  const row = asList(facts?.parameters).find((entry) => Number(entry?.parameter_id) === parameterId);
  return asText(row?.level);
}

/** True for an RP22 level of L3 or L4. */
function isStrong(level) {
  return level === 'L3' || level === 'L4';
}

/** True for L4. */
function isExceptional(level) {
  return level === 'L4';
}

/**
 * Build the compact relevance summary for one writer input.
 *
 * @param {Object|null} input — the writer input the writer was actually given
 * @returns {{available: boolean, signals: Object, stated: Object}}
 */
export function buildProjectRelevance(input) {
  const facts = primaryFacts(input);
  const signals = {};
  const stated = {};

  const set = (id, value) => {
    if (value === true || value === false) signals[id] = value;
  };

  // ---- SEATING ------------------------------------------------------------
  const rowCount = asNumber(facts?.seating?.row_count);
  const seatCount = asNumber(facts?.seating?.seat_count);
  if (rowCount !== null && rowCount > 0) {
    stated.seating_rows = rowCount;
    set('single_seating_row', rowCount === 1);
    set('multiple_seating_rows', rowCount >= 2);
  }
  if (seatCount !== null && seatCount > 0) stated.seat_count = seatCount;

  // ---- SUBWOOFERS ---------------------------------------------------------
  const subCount = asNumber(facts?.system?.channel_layout?.subwoofer_count);
  if (subCount !== null && subCount >= 0) {
    stated.subwoofers = subCount;
    set('single_subwoofer', subCount === 1);
    set('multiple_subwoofers', subCount >= 2);
    set('multiple_bass_sources', subCount >= 3);
  }
  // A front and rear deployment is stated only where the recorded strategy says
  // so. Quantity alone never establishes it.
  const strategyText = [
    asText(facts?.system?.subwoofer_strategy),
    asText(facts?.bass?.subwoofer_strategy_summary),
  ].filter(Boolean).join(' ');
  if (strategyText) {
    const frontRear = /front[\s\S]{0,40}rear|rear[\s\S]{0,40}front/i.test(strategyText);
    set('front_rear_subwoofers', frontRear);
  }

  // ---- CHANNELS -----------------------------------------------------------
  const bed = asNumber(facts?.system?.channel_layout?.bed_channels);
  const overhead = asNumber(facts?.system?.channel_layout?.overhead_channels);
  const discrete = asNumber(facts?.system?.channel_layout?.total_discrete);
  if (bed !== null) stated.bed_channels = bed;
  if (overhead !== null) stated.overhead_channels = overhead;
  if (discrete !== null) stated.discrete_channels = discrete;
  if (bed !== null || overhead !== null || subCount !== null) {
    set('additional_equipment', (overhead !== null && overhead >= 4)
      || (bed !== null && bed >= 7)
      || (subCount !== null && subCount >= 3));
  }

  // ---- PRODUCTS -----------------------------------------------------------
  const rows = productRows(facts);
  const frontRow = frontStageRow(rows);
  const frontModels = rowModels(frontRow);
  const distinctFront = [...new Set(frontModels)];
  if (distinctFront.length > 0) {
    stated.front_stage_models = distinctFront;
    set('identical_screen_speakers', distinctFront.length === 1);
    set('mixed_screen_models', distinctFront.length > 1);
  }
  const allModels = [...new Set(rows.flatMap(rowModels))];
  if (allModels.length > 0) {
    stated.models = allModels;
    set('different_sizes_across_roles', allModels.length >= 2);
    const arrays = allModels.filter(isApprovedArrayModel);
    stated.array_models = arrays;
    set('array_model_specified', arrays.length > 0);
  }

  // ---- SCREEN AND ROOM ----------------------------------------------------
  const displayType = asText(facts?.screen?.display_type);
  if (displayType) {
    set('front_projection_screen', displayType === 'projector_screen');
  }
  const screenType = asText(facts?.screen?.screen_type);
  if (screenType) {
    set('acoustically_transparent_screen', /acoustic|transparent|woven|perforat|micro-?perf/i.test(screenType));
  }
  if (signals.front_projection_screen === true && signals.acoustically_transparent_screen === true) {
    set('front_stage_behind_screen', true);
  } else if (signals.front_projection_screen === false) {
    set('front_stage_behind_screen', false);
  }
  const widthCm = asNumber(facts?.screen?.viewable_width_cm);
  if (widthCm !== null && widthCm > 0) {
    stated.viewable_width_cm = widthCm;
    set('large_screen', widthCm >= 300);
  }
  const volume = asNumber(facts?.room?.volume_m3);
  if (volume !== null && volume > 0) {
    stated.room_volume_m3 = volume;
    set('compact_room', volume <= 60);
  }
  // The furthest assessed seat's own recorded distance. Read, never estimated.
  const distances = asList(facts?.seating?.per_seat)
    .map((seat) => asNumber(seat?.distance_m))
    .filter((value) => value !== null && value > 0);
  if (distances.length > 0) {
    const furthest = Math.max(...distances);
    stated.furthest_seat_m = furthest;
    set('long_listening_distance', furthest >= 5);
  }

  // ---- PUBLISHED RESULTS --------------------------------------------------
  const levels = {
    p12: levelFor(facts, 12),
    p13: levelFor(facts, 13),
    p14: levelFor(facts, 14),
    p20: levelFor(facts, 20),
  };
  const statedLevels = Object.entries(levels).filter(([, level]) => level);
  if (statedLevels.length > 0) {
    stated.levels = Object.fromEntries(statedLevels);
    set('strong_dynamic_range', isStrong(levels.p12) || isStrong(levels.p13));
    set('strong_bass_output', isStrong(levels.p14));
    set('exceptional_bass_consistency', isExceptional(levels.p20));
  }
  // REPORT-08E. A selected output target and a predicted post-equalisation
  // capability are stated together only where the Parameter 14 assessment
  // published both. Read as published, never derived from a level, and a design
  // with a subwoofer but no published pair states the signal false: this is the
  // narrow condition under which the equalisation allowance may be explained.
  const outputRow = asList(facts?.parameters).find((entry) => Number(entry?.parameter_id) === 14);
  if (outputRow) {
    const target = asNumber(outputRow.selected_target_db);
    const capability = asNumber(outputRow.achieved_capability_db);
    if (target !== null && capability !== null) {
      stated.p14_target_db = target;
      stated.p14_capability_db = capability;
      set('published_output_assessment', true);
    } else {
      set('published_output_assessment', false);
    }
  }
  // Spatial resolution is graded by its own parameters (adjacent surround angles,
  // surround and upper SPL differences, wide speaker deviation). They are read as
  // published, and kept in their own group so they never change the output-based
  // modest-evidence reading below.
  const spatial = {
    p5: levelFor(facts, 5),
    p6: levelFor(facts, 6),
    p9: levelFor(facts, 9),
    p10: levelFor(facts, 10),
  };
  const statedSpatial = Object.entries(spatial).filter(([, level]) => level);
  if (statedSpatial.length > 0) {
    stated.spatial_levels = Object.fromEntries(statedSpatial);
    set('strong_spatial_resolution', statedSpatial.some(([, level]) => isStrong(level)));
  }
  // The ranked strength stories are the existing commercial authority for what
  // this design is strongest at. They are read, never re-ranked.
  const stories = primaryStories(input);
  if (stories.length > 0) {
    stated.strength_story_ids = stories.map((story) => asText(story?.story_id)).filter(Boolean);
    const leading = stories.filter((story) => asNumber(story?.rank) !== null && Number(story.rank) <= 3);
    const leadingLevels = leading.map((story) => asText(story?.level)).filter(Boolean);
    if (leadingLevels.length > 0) {
      set('notable_strength', leadingLevels.some(isStrong));
      set('modest_evidence', !leadingLevels.some(isStrong));
    }
  } else if (statedLevels.length > 0) {
    const all = statedLevels.map(([, level]) => level);
    set('notable_strength', all.some(isStrong));
    set('modest_evidence', !all.some(isStrong));
  }

  // ---- RECORDED CUSTOMER AND DEALER INTENT --------------------------------
  const recorded = recordedText(input);
  if (recorded) {
    set('dialogue_priority', /\bdialogue\b|\bspeech\b|\bintelligib/i.test(recorded));
    set('family_shared_use', /\bfamily\b|\bchildren\b|\btogether\b|\bshared\b/i.test(recorded));
    set('architectural_priority', /\barchitect\b|\binterior\b|\bdiscreet\b|\bconceal|\bhidden\b|\bfinish|\blisted\b|\bintegrat|\baesthetic|\bliving\s+room\b/i.test(recorded));
    set('bass_priority', /\bbass\b|\bsubwoofer|\blow[- ]frequency\b|\bimpact\b/i.test(recorded));
  }
  const objectives = asList(input?.editorial_brief?.material_objectives);
  if (objectives.length > 0) set('recorded_customer_priority', true);
  else if (input?.editorial_brief?.supplied === true) set('recorded_customer_priority', false);

  // ---- DERIVED SIGNALS ----------------------------------------------------
  // Two composites, each stated only when the facts behind it are stated. They
  // combine recorded facts; they never introduce one.
  const combine = (id, parts) => {
    const values = parts.map((key) => signals[key]);
    if (values.some((value) => value === true)) set(id, true);
    else if (values.every((value) => value === false)) set(id, false);
  };
  // Is there a stated reason this design needs output or amplification explained?
  // Only a stated output or amplification consideration counts: a long listening
  // distance, a strong published dynamic result, or three or more bass sources. A
  // room merely having four overhead loudspeakers is not an output demand.
  combine('output_demand', ['long_listening_distance', 'strong_dynamic_range', 'multiple_bass_sources']);
  // Is there a stated reason the choice of model size is worth explaining?
  combine('specification_scalability', [
    'different_sizes_across_roles',
    'mixed_screen_models',
    'compact_room',
    'long_listening_distance',
    'large_screen',
  ]);

  return {
    available: Object.keys(signals).length > 0,
    signals,
    stated,
  };
}

export default buildProjectRelevance;