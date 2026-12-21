/**
 * test/fixtures/adiSelectionFixtures.mjs
 * --------------------------------------
 * ADI-LANGUAGE-01B. Eight genuinely different cinemas, used to prove that ADI
 * Language selection responds to the design and not only to the section list.
 *
 * Every fixture is DISPOSABLE and NON-PERSISTENT: a frozen evidence pack of the
 * shape the real builder produces, plus an approved brief where the scenario has
 * one. Each is fed through the REAL writer input builders and the REAL prompt
 * builder, so the selection measured here is the selection production performs.
 * No provider is called, no project is read and nothing is written.
 *
 * The packs are internally consistent: the products, quantities, seating, screen
 * and parameter levels describe one coherent cinema each. They are test scenarios,
 * never production templates, and no fixture states a result the others do not.
 */

import { buildWriterInput } from '../../base44/shared/proposalWriter/writerInputBuilder.js';
import { buildDesignIntentWriterInput } from '../../base44/shared/reportDesignIntent/buildDesignIntentWriterInput.js';
import { buildEditorialBrief } from '../../base44/shared/proposalWriter/writerDesignContext.js';

const PROJECTOR = 'projector_screen';

/** One frozen evidence pack of the shape the Phase 1 builder produces. */
function pack({
  id,
  displayType = PROJECTOR,
  screenType = 'Acoustically transparent woven screen',
  viewableWidthCm = 300,
  rows = 1,
  seats = 5,
  distances = [4.2],
  room = { length_m: 5.4, width_m: 3.9, height_m: 2.6, volume_m3: 54.8 },
  bed = 5,
  overhead = 4,
  subs = 2,
  subwooferStrategy = 'Two subwoofers at the front of the room',
  products = [],
  levels = {},
  // REPORT-08E. The published output pair, stated only where a fixture is given
  // one. It is carried exactly as the real evidence pack carries it, so a fixture
  // without a pair behaves like a design whose assessment published no capability.
  capability = {},
}) {
  const parameterRows = Object.entries(levels).map(([parameterId, level]) => ({
    parameter_id: Number(parameterId),
    key: `P${parameterId}`,
    label: `Parameter ${parameterId}`,
    level,
    value: null,
    text: level,
    kind: 'report_parameter',
    ...(capability[parameterId]
      ? {
        selected_target_db: capability[parameterId].target,
        achieved_capability_db: capability[parameterId].capability,
      }
      : {}),
  }));
  const strengthStories = Object.entries(levels)
    .slice(0, 3)
    .map(([parameterId, level], index) => ({
      story_id: `story-p${parameterId}`,
      rank: index + 1,
      title: `Parameter ${parameterId}`,
      level,
      evidence_parameter_ids: [Number(parameterId)],
      allowed_claim_ids: [],
    }));

  return {
    schema_version: 2,
    pack_fingerprint: `fp-adi-01b-${id}`,
    mode: 'single',
    areas: [],
    allowed_claims: [],
    blocked_claims: [],
    options: [{
      version_id: `version-${id}`,
      version_name: `Design ${id.toUpperCase()}`,
      label: null,
      strength_stories: strengthStories,
      omitted_stories: [],
      client_story_pillars: [],
      facts: {
        screen: {
          display_type: displayType,
          display_label: displayType === 'tv' ? '98" TV' : `${viewableWidthCm / 100}m screen`,
          screen_type: screenType,
          viewable_width_cm: viewableWidthCm,
          aspect_ratio: '16:9',
          size_inches: null,
          manual_dimensions: false,
          manual_width_m: null,
          manual_height_m: null,
          interpretation: null,
        },
        seating: {
          row_count: rows,
          seat_count: seats,
          interpretation: null,
          per_seat: distances.map((distance, index) => ({
            seat_id: `seat-${index + 1}`,
            label: `Seat ${index + 1}`,
            row: Math.min(index + 1, rows),
            distance_m: distance,
            horizontal_angle_deg: null,
            vertical_angle_deg: null,
            rp23_level: null,
          })),
        },
        room: { ...room, dimensions_text: null, interpretation: null, acoustic_treatment: null },
        system: {
          layout: null,
          format: null,
          channel_layout: {
            bed_channels: bed,
            overhead_channels: overhead,
            dolby_subwoofer_channels: subs > 0 ? 1 : null,
            total_discrete: bed + overhead + (subs > 0 ? 1 : 0),
            subwoofer_count: subs,
          },
          products,
          products_by_layer: {},
          product_roles: null,
          front_stage: null,
          subwoofer_strategy: subwooferStrategy,
          amplification: null,
          acoustic_treatment: [],
        },
        parameters: parameterRows,
        bass: { available: true, subwoofer_strategy_summary: subwooferStrategy },
      },
    }],
  };
}

const PRODUCT = (key, area, value) => ({ key, area, value });

/** A design context carrying an approved brief, exactly as the real builder does. */
function brief(clientBrief) {
  return { editorial_brief: buildEditorialBrief({ proposal: { client_brief: clientBrief } }) };
}

/** The eight fixtures. */
export const ADI_SELECTION_FIXTURES = Object.freeze([
  {
    id: 'A',
    title: 'Compact cinema, 5.2.4, EVOLVE 3-1, one row',
    designContext: brief('A compact room, and we want to make the most effective use of the space available.'),
    pack: pack({
      id: 'a',
      viewableWidthCm: 260,
      rows: 1,
      seats: 5,
      distances: [3.6, 3.9, 4.1, 3.9, 3.6],
      room: { length_m: 4.6, width_m: 3.4, height_m: 2.5, volume_m3: 39.1 },
      subs: 2,
      subwooferStrategy: 'Two subwoofers at the front of the room',
      products: [
        PRODUCT('lcr', 'LCR', 'EVOLVE 3-1'),
        PRODUCT('surrounds', 'Surrounds', 'EVOLVE 2-1'),
        PRODUCT('overheads', 'Overheads', 'EVOLVE 2-1'),
        PRODUCT('subwoofers', 'Subwoofers', 'SUB3-12'),
      ],
      levels: { 12: 'L2', 13: 'L2', 14: 'L2', 20: 'L2' },
    }),
  },
  {
    id: 'B',
    title: 'Family cinema, 7.2.4, EVOLVE 4-2, two rows',
    designContext: brief('The family want to watch films together, and the children use the room during the day as well.'),
    pack: pack({
      id: 'b',
      viewableWidthCm: 305,
      rows: 2,
      seats: 8,
      distances: [4.4, 4.8, 5.2, 5.6, 5.9, 6.2, 6.5, 6.8],
      room: { length_m: 6.6, width_m: 4.2, height_m: 2.7, volume_m3: 74.8 },
      bed: 7,
      overhead: 4,
      subs: 2,
      subwooferStrategy: 'Two subwoofers at the front of the room',
      products: [
        PRODUCT('lcr', 'LCR', 'EVOLVE 4-2'),
        PRODUCT('surrounds', 'Surrounds', 'EVOLVE 3-1'),
        PRODUCT('overheads', 'Overheads', 'EVOLVE 2-1'),
        PRODUCT('subwoofers', 'Subwoofers', 'SUB3-12'),
      ],
      levels: { 12: 'L3', 13: 'L2', 14: 'L3', 20: 'L2' },
    }),
  },
  {
    id: 'C',
    title: 'Dedicated cinema, 9.4.6, Spitfire Q, four subwoofers',
    designContext: brief('A dedicated cinema room, designed to the highest standard we can achieve.'),
    pack: pack({
      id: 'c',
      viewableWidthCm: 420,
      rows: 2,
      seats: 9,
      distances: [5.0, 5.4, 5.8, 6.2, 6.6, 6.9, 7.2, 7.5, 7.8],
      room: { length_m: 8.2, width_m: 5.4, height_m: 3.0, volume_m3: 132.8 },
      bed: 9,
      overhead: 6,
      subs: 4,
      subwooferStrategy: 'Two subwoofers at the front of the room and two at the rear',
      products: [
        PRODUCT('lcr', 'LCR', 'Spitfire Q6'),
        PRODUCT('surrounds', 'Surrounds', 'Spitfire Q4'),
        PRODUCT('overheads', 'Overheads', 'EVOLVE 6-3'),
        PRODUCT('subwoofers', 'Subwoofers', 'SUB4-15'),
      ],
      levels: { 12: 'L4', 13: 'L4', 14: 'L4', 20: 'L3' },
    }),
  },
  {
    id: 'D',
    title: 'Architect-led living room, discreet integration',
    designContext: brief('The room is being designed by an architect and the cinema has to disappear into the interior. Discreet, and no visible equipment.'),
    pack: pack({
      id: 'd',
      displayType: 'tv',
      screenType: null,
      viewableWidthCm: null,
      rows: 1,
      seats: 5,
      distances: [3.2, 3.5, 3.8, 3.5, 3.2],
      room: { length_m: 6.4, width_m: 4.6, height_m: 2.8, volume_m3: 82.4 },
      bed: 5,
      overhead: 2,
      subs: 1,
      subwooferStrategy: 'One concealed subwoofer',
      products: [
        PRODUCT('lcr', 'LCR', 'EVOLVE 2-1'),
        PRODUCT('surrounds', 'Surrounds', 'EVOLVE 2-1'),
        PRODUCT('subwoofers', 'Subwoofers', 'SUB3-10'),
      ],
      levels: { 12: 'L2', 13: 'L1', 14: 'L2', 20: 'L2' },
    }),
  },
  {
    id: 'E',
    title: 'High-output dedicated cinema, strong P12, P13 and P14',
    designContext: brief('We want a cinema with real scale and impact, and the room is long.'),
    pack: pack({
      id: 'e',
      viewableWidthCm: 380,
      rows: 2,
      seats: 8,
      distances: [5.4, 5.8, 6.2, 6.6, 7.0, 7.3, 7.6, 7.9],
      room: { length_m: 8.0, width_m: 4.8, height_m: 2.9, volume_m3: 111.4 },
      bed: 7,
      overhead: 4,
      subs: 3,
      subwooferStrategy: 'Three subwoofers across the front of the room',
      products: [
        PRODUCT('lcr', 'LCR', 'EVOLVE 8-4'),
        PRODUCT('surrounds', 'Surrounds', 'EVOLVE 4-2'),
        PRODUCT('overheads', 'Overheads', 'EVOLVE 4-2'),
        PRODUCT('subwoofers', 'Subwoofers', 'SUB4-15'),
      ],
      levels: { 12: 'L4', 13: 'L4', 14: 'L3', 20: 'L3' },
    }),
  },
  {
    id: 'F',
    title: 'Exceptional bass consistency, four subwoofers front and rear',
    designContext: brief('Even bass across every seat matters to us, we do not want one good seat and the rest compromised.'),
    pack: pack({
      id: 'f',
      viewableWidthCm: 340,
      rows: 2,
      seats: 8,
      distances: [4.6, 5.0, 5.4, 5.8, 6.2, 6.5, 6.8, 7.1],
      room: { length_m: 7.2, width_m: 4.6, height_m: 2.8, volume_m3: 92.7 },
      bed: 7,
      overhead: 4,
      subs: 4,
      subwooferStrategy: 'Two subwoofers at the front of the room and two at the rear',
      products: [
        PRODUCT('lcr', 'LCR', 'EVOLVE 6-3'),
        PRODUCT('surrounds', 'Surrounds', 'EVOLVE 3-1'),
        PRODUCT('overheads', 'Overheads', 'EVOLVE 2-1'),
        PRODUCT('subwoofers', 'Subwoofers', 'SUB3-12'),
      ],
      levels: { 20: 'L4', 12: 'L3', 13: 'L3', 14: 'L3' },
      // The one fixture that published both a selected output target and a
      // post-equalisation capability, which is the condition the equalisation
      // allowance principle describes.
      capability: { 14: { target: 105, capability: 108.4 } },
    }),
  },
  {
    id: 'G',
    title: 'Dialogue priority, projector and acoustically transparent screen',
    designContext: brief('Our main concern is dialogue. In our last room we often could not follow what people were saying.'),
    pack: pack({
      id: 'g',
      viewableWidthCm: 290,
      rows: 1,
      seats: 5,
      distances: [4.0, 4.3, 4.6, 4.3, 4.0],
      room: { length_m: 5.6, width_m: 4.0, height_m: 2.6, volume_m3: 58.2 },
      bed: 5,
      overhead: 4,
      subs: 2,
      subwooferStrategy: 'Two subwoofers at the front of the room',
      products: [
        PRODUCT('lcr', 'LCR', 'EVOLVE 4-2'),
        PRODUCT('surrounds', 'Surrounds', 'EVOLVE 2-1'),
        PRODUCT('overheads', 'Overheads', 'EVOLVE 2-1'),
        PRODUCT('subwoofers', 'Subwoofers', 'SUB3-12'),
      ],
      levels: { 12: 'L2', 13: 'L2', 14: 'L2', 20: 'L2' },
    }),
  },
  {
    id: 'H',
    title: 'Modest design, minimal brief, modest published results',
    designContext: null,
    pack: pack({
      id: 'h',
      viewableWidthCm: 250,
      rows: 1,
      seats: 4,
      distances: [3.4, 3.7, 4.0, 3.7],
      room: { length_m: 4.4, width_m: 3.2, height_m: 2.4, volume_m3: 33.8 },
      bed: 5,
      overhead: 2,
      subs: 1,
      subwooferStrategy: 'One subwoofer',
      products: [
        PRODUCT('lcr', 'LCR', 'EVOLVE 2-1'),
        PRODUCT('surrounds', 'Surrounds', 'EVOLVE 2-1'),
        PRODUCT('overheads', 'Overheads', 'EVOLVE 2-1'),
        PRODUCT('subwoofers', 'Subwoofers', 'SUB3-10'),
      ],
      levels: { 12: 'L1', 13: 'L1', 14: 'L1', 20: 'L2' },
    }),
  },
]);

/** The writer input for one fixture, built by the real proposal path. */
export function proposalInputFor(fixture) {
  return buildWriterInput({
    pack: fixture.pack,
    designContext: fixture.designContext,
  });
}

/** The section-scoped writer input for one fixture, built by the real report path. */
export function designIntentInputFor(fixture) {
  return buildDesignIntentWriterInput({
    pack: fixture.pack,
    designContext: fixture.designContext,
  });
}

export default ADI_SELECTION_FIXTURES;