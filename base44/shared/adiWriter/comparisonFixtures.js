/**
 * comparisonFixtures.js (shared)
 * ------------------------------
 * ADI-WRITER-02. THE FOUR FROZEN COMPARISON INPUTS.
 *
 * Every fixture is DISPOSABLE, ANONYMISED and NON-PERSISTENT. Each is a frozen
 * evidence pack of the shape the real Phase 1 builder produces, so the real writer
 * input builders, the real prompt builders and the real validator all run against
 * them exactly as they run against a live project. No project record is read, no
 * project is modified and nothing is written.
 *
 * The four designs exist because writing quality is not one problem. A large
 * dedicated cinema rewards a writer that can find the interesting decision; a
 * compact media room punishes a writer that inflates it; a two-row family room
 * tests whether the seating story is told honestly; and an architecturally
 * constrained installation tests whether a limitation is stated once, in
 * proportion, rather than sold around.
 *
 * THE FACTS ARE CONSISTENT WITHIN EACH FIXTURE and are never production templates.
 * Osprey House is represented from the verified design facts established in the
 * earlier investigation — the 3.9 m room with a 3.048 m image, the 9.4.6
 * specification, the actual screen and overhead models, the four-subwoofer
 * deployment and the eligible engineering results — because a fixture that does not
 * contain the interesting facts cannot test whether a writer finds them.
 *
 * The sentences the fixtures will produce are deliberately NOT prescribed anywhere.
 *
 * Pure: plain data, no React, no SDK, no runtime-specific APIs.
 */

const CLAIM = (id, area, kind, statement, extra = {}) => ({
  claim_id: id,
  area,
  label: area,
  kind,
  statement,
  option: null,
  favours: false,
  scope: extra.scope ?? null,
  seat_count: extra.seat_count ?? null,
  level: extra.level ?? null,
  ...extra,
});

const PARAMETER = (parameterId, level, extra = {}) => ({
  parameter_id: Number(parameterId),
  key: `P${parameterId}`,
  label: `Parameter ${parameterId}`,
  level,
  value: null,
  text: level,
  kind: 'report_parameter',
  ...extra,
});

function pack({ id, mode = 'single', facts, parameters, claims, blocked = [], stories = [] }) {
  return {
    schema_version: 2,
    pack_fingerprint: `fp-adi-writer-02-${id}`,
    mode,
    areas: [],
    allowed_claims: claims,
    blocked_claims: blocked,
    options: [{
      version_id: `version-${id}`,
      version_name: `Design ${id.toUpperCase()}`,
      label: `Design ${id.toUpperCase()}`,
      facts: { ...facts, parameters },
      strength_stories: stories,
      omitted_stories: [],
      client_story_pillars: [],
      design_rationale: null,
    }],
  };
}

/* ─────────────────────────── 1. OSPREY HOUSE ─────────────────────────── */

const osprey = pack({
  id: 'osprey-house',
  facts: {
    customer_priorities: 'A dedicated cinema for two adults who watch films most evenings, with a large projected image and a system that can carry a demanding soundtrack without strain.',
    room: { length_m: 6.4, width_m: 3.9, height_m: 2.7, volume_m3: 67.4 },
    display: { type: 'projector_screen', viewable_width_m: 3.048, label: '120-inch 16:9 projection screen' },
    seating: { rows: 1, seats: 5 },
    system_format: '9.4.6',
    products: [
      { role: 'Screen left / right', name: 'Artcoustic EVOLVE 3-1', count: 2 },
      { role: 'Centre', name: 'Artcoustic EVOLVE 3-1', count: 1 },
      { role: 'Surround', name: 'Artcoustic SLIM-4-1', count: 6 },
      { role: 'Overhead', name: 'Artcoustic SLIM-2-1', count: 6 },
      { role: 'Subwoofer', name: 'Artcoustic SUB2-12', count: 4 },
    ],
  },
  parameters: [
    PARAMETER(1, 'L4'),
    PARAMETER(2, 'L4'),
    PARAMETER(4, 'L4'),
    PARAMETER(5, 'L4'),
    PARAMETER(6, 'L4'),
    PARAMETER(7, 'L4'),
    PARAMETER(9, 'L4'),
    PARAMETER(10, 'L4'),
    PARAMETER(12, 'L3', { value: 102 }),
    PARAMETER(13, 'L3', { value: 103 }),
    PARAMETER(14, 'L3', { value: 112, selected_target_db: 112, achieved_capability_db: 120.37 }),
    PARAMETER(18, 'L4', { value: 26 }),
    PARAMETER(19, 'L4', { value: 1 }),
    PARAMETER(20, 'L4'),
  ],
  claims: [
    CLAIM('claim_osprey_image_scale', 'image scale in the room', 'strength', 'A 120-inch-wide image across a 3.9 m room puts the picture at the intended viewing angle from the reference position.', { level: 'L4' }),
    CLAIM('claim_osprey_channel_count', 'system format', 'factual_change', 'The design is a 9.4.6 system: nine bed channels, four subwoofers and six overhead channels.', {}),
    CLAIM('claim_osprey_screen_matched', 'screen channel consistency', 'strength', 'All three screen channels are the same Artcoustic EVOLVE 3-1, so a voice crossing the picture is reproduced by one loudspeaker design.', { level: 'L4' }),
    CLAIM('claim_osprey_p12', 'screen channel output', 'strength', 'The screen channels are assessed at 102 dBC at the reference position.', { level: 'L3', scope: 'rsp' }),
    CLAIM('claim_osprey_p13', 'surround and overhead output', 'strength', 'The surround and overhead channels are assessed at 103 dBC at the reference position.', { level: 'L3', scope: 'rsp' }),
    CLAIM('claim_osprey_p14', 'bass output', 'strength', 'The four SUB2-12 subwoofers are assessed at Level 3 for bass output against the selected target at the reference position.', { level: 'L3', scope: 'rsp' }),
    CLAIM('claim_osprey_p18', 'bass extension', 'strength', 'The predicted in-room response extends to 26 Hz at the -3 dB point.', { level: 'L4' }),
    CLAIM('claim_osprey_p19', 'bass response at the reference position', 'strength', 'The bass response at the reference position is assessed within 1 dB of the target response.', { level: 'L4', scope: 'rsp' }),
    CLAIM('claim_osprey_p20', 'seat-to-seat bass consistency', 'strength', 'Bass consistency across all five assessed seats is assessed at Level 4.', { level: 'L4', scope: 'all_seats', seat_count: 5 }),
    CLAIM('claim_osprey_four_subs', 'subwoofer deployment', 'factual_change', 'Four subwoofers are deployed to distribute low-frequency output around the room.', {}),
  ],
  stories: [
    { story_id: 'story-osprey-1', rank: 1, title: 'Image scale', level: 'L4', evidence_parameter_ids: [1], allowed_claim_ids: ['claim_osprey_image_scale'] },
    { story_id: 'story-osprey-2', rank: 2, title: 'Bass consistency', level: 'L4', evidence_parameter_ids: [20], allowed_claim_ids: ['claim_osprey_p20'] },
    { story_id: 'story-osprey-3', rank: 3, title: 'Bass extension', level: 'L4', evidence_parameter_ids: [18], allowed_claim_ids: ['claim_osprey_p18'] },
  ],
});

/* ─────────────────────────── 2. COMPACT 5.2.4 ─────────────────────────── */

const compact = pack({
  id: 'compact-524',
  facts: {
    customer_priorities: 'A small room that has to work as a family sitting room during the day and a cinema in the evening, at a sensible budget.',
    room: { length_m: 4.1, width_m: 3.2, height_m: 2.4, volume_m3: 31.5 },
    display: { type: 'tv', viewable_width_m: 1.65, label: '75-inch TV' },
    seating: { rows: 1, seats: 3 },
    system_format: '5.2.4',
    products: [
      { role: 'Screen left / right', name: 'Artcoustic SLIM-4-1', count: 2 },
      { role: 'Centre', name: 'Artcoustic SLIM-4-1', count: 1 },
      { role: 'Surround', name: 'Artcoustic SLIM-2-1', count: 2 },
      { role: 'Overhead', name: 'Artcoustic SLIM-2-1', count: 4 },
      { role: 'Subwoofer', name: 'Artcoustic SUB1-10', count: 2 },
    ],
  },
  parameters: [
    PARAMETER(1, 'L2'),
    PARAMETER(2, 'L3'),
    PARAMETER(4, 'L2'),
    PARAMETER(5, 'L3'),
    PARAMETER(6, 'L3'),
    PARAMETER(7, 'L2'),
    PARAMETER(9, 'L3'),
    PARAMETER(10, 'L3'),
    PARAMETER(12, 'L2', { value: 96 }),
    PARAMETER(13, 'L2', { value: 94 }),
    PARAMETER(14, 'L2', { value: 103, selected_target_db: 103, achieved_capability_db: 106.4 }),
    PARAMETER(18, 'L3', { value: 32 }),
    PARAMETER(19, 'L3', { value: 2 }),
    PARAMETER(20, 'L3'),
  ],
  claims: [
    CLAIM('claim_compact_dual_use', 'shared room', 'factual_change', 'The room is a family sitting room that becomes a cinema in the evening, so the loudspeakers are specified on wall and in wall to keep the floor clear.', {}),
    CLAIM('claim_compact_tv', 'display', 'factual_change', 'The display is a 75-inch TV, and the seating is arranged for it.', {}),
    CLAIM('claim_compact_screen_matched', 'screen channel consistency', 'strength', 'All three screen channels are the same Artcoustic SLIM-4-1.', { level: 'L3' }),
    CLAIM('claim_compact_p12', 'screen channel output', 'modest_result', 'The screen channels are assessed at 96 dBC at the reference position.', { level: 'L2', scope: 'rsp' }),
    CLAIM('claim_compact_p13', 'surround and overhead output', 'modest_result', 'The surround and overhead channels are assessed at 94 dBC at the reference position.', { level: 'L2', scope: 'rsp' }),
    CLAIM('claim_compact_p14', 'bass output', 'modest_result', 'The two SUB1-10 subwoofers are assessed at Level 2 for bass output against the selected target at the reference position.', { level: 'L2', scope: 'rsp' }),
    CLAIM('claim_compact_p18', 'bass extension', 'strength', 'The predicted in-room response extends to 32 Hz at the -3 dB point.', { level: 'L3' }),
    CLAIM('claim_compact_p20', 'seat-to-seat bass consistency', 'strength', 'Bass consistency across all three assessed seats is assessed at Level 3.', { level: 'L3', scope: 'all_seats', seat_count: 3 }),
  ],
  stories: [
    { story_id: 'story-compact-1', rank: 1, title: 'Seat-to-seat bass consistency', level: 'L3', evidence_parameter_ids: [20], allowed_claim_ids: ['claim_compact_p20'] },
    { story_id: 'story-compact-2', rank: 2, title: 'Bass extension', level: 'L3', evidence_parameter_ids: [18], allowed_claim_ids: ['claim_compact_p18'] },
  ],
});

/* ─────────────────────── 3. FAMILY MULTI-ROW ─────────────────────── */

const family = pack({
  id: 'family-multirow',
  facts: {
    customer_priorities: 'A room the whole family uses together: two rows, a big screen, and a design that works for children in the front row as well as adults at the back.',
    room: { length_m: 7.2, width_m: 4.6, height_m: 2.8, volume_m3: 92.7 },
    display: { type: 'projector_screen', viewable_width_m: 3.5, label: '138-inch 16:9 projection screen' },
    seating: { rows: 2, seats: 8 },
    system_format: '7.2.4',
    products: [
      { role: 'Screen left / right', name: 'Artcoustic EVOLVE 3-1', count: 2 },
      { role: 'Centre', name: 'Artcoustic EVOLVE 3-1', count: 1 },
      { role: 'Surround', name: 'Artcoustic SLIM-4-1', count: 4 },
      { role: 'Rear surround', name: 'Artcoustic SLIM-4-1', count: 2 },
      { role: 'Overhead', name: 'Artcoustic SLIM-2-1', count: 4 },
      { role: 'Subwoofer', name: 'Artcoustic SUB2-12', count: 2 },
    ],
  },
  parameters: [
    PARAMETER(1, 'L3'),
    PARAMETER(2, 'L3'),
    PARAMETER(4, 'L3'),
    PARAMETER(5, 'L3'),
    PARAMETER(6, 'L3'),
    PARAMETER(7, 'L3'),
    PARAMETER(9, 'L3'),
    PARAMETER(10, 'L3'),
    PARAMETER(12, 'L3', { value: 100 }),
    PARAMETER(13, 'L3', { value: 99 }),
    PARAMETER(14, 'L3', { value: 108, selected_target_db: 108, achieved_capability_db: 111.8 }),
    PARAMETER(18, 'L3', { value: 29 }),
    PARAMETER(19, 'L3', { value: 2 }),
    PARAMETER(20, 'L2'),
  ],
  claims: [
    CLAIM('claim_family_two_rows', 'two-row seating', 'factual_change', 'Two seating rows are specified, with the rear row raised so both rows see the whole image.', {}),
    CLAIM('claim_family_image_scale', 'image scale in the room', 'strength', 'A 138-inch-wide image is specified for a 7.2 m room, so both rows sit within the intended viewing angle.', { level: 'L3' }),
    CLAIM('claim_family_p12', 'screen channel output', 'strength', 'The screen channels are assessed at 100 dBC at the reference position.', { level: 'L3', scope: 'rsp' }),
    CLAIM('claim_family_p13', 'surround and overhead output', 'strength', 'The surround and overhead channels are assessed at 99 dBC at the reference position.', { level: 'L3', scope: 'rsp' }),
    CLAIM('claim_family_p14', 'bass output', 'strength', 'The two SUB2-12 subwoofers are assessed at Level 3 for bass output against the selected target at the reference position.', { level: 'L3', scope: 'rsp' }),
    CLAIM('claim_family_p18', 'bass extension', 'strength', 'The predicted in-room response extends to 29 Hz at the -3 dB point.', { level: 'L3' }),
    CLAIM('claim_family_p20', 'seat-to-seat bass consistency', 'modest_result', 'Bass consistency across all eight assessed seats is assessed at Level 2.', { level: 'L2', scope: 'all_seats', seat_count: 8 }),
    CLAIM('claim_family_rear_row', 'rear row viewing', 'modest_result', 'The rear row sits at the far end of the intended viewing angle range for the specified image width.', { level: 'L3', scope: 'secondary' }),
  ],
  stories: [
    { story_id: 'story-family-1', rank: 1, title: 'Image scale for two rows', level: 'L3', evidence_parameter_ids: [1], allowed_claim_ids: ['claim_family_image_scale'] },
    { story_id: 'story-family-2', rank: 2, title: 'Screen channel output', level: 'L3', evidence_parameter_ids: [12], allowed_claim_ids: ['claim_family_p12'] },
  ],
});

/* ────────────────── 4. ARCHITECTURAL CONSTRAINT ────────────────── */

const constrained = pack({
  id: 'architectural-constraint',
  facts: {
    customer_priorities: 'A cinema inside a listed room with a glazed end wall that cannot be altered, and a client who cares as much about how the room looks as how it sounds.',
    room: { length_m: 8.1, width_m: 5.0, height_m: 3.4, volume_m3: 137.7 },
    display: { type: 'projector_screen', viewable_width_m: 4.0, label: '158-inch 16:9 projection screen' },
    seating: { rows: 2, seats: 6 },
    system_format: '7.4.4',
    products: [
      { role: 'Screen left / right', name: 'Artcoustic EVOLVE 3-1', count: 2 },
      { role: 'Centre', name: 'Artcoustic EVOLVE 3-1', count: 1 },
      { role: 'Surround', name: 'Artcoustic SLIM-4-1', count: 4 },
      { role: 'Rear surround', name: 'Artcoustic SLIM-4-1', count: 2 },
      { role: 'Overhead', name: 'Artcoustic SLIM-2-1', count: 4 },
      { role: 'Subwoofer', name: 'Artcoustic SUB4-12', count: 4 },
    ],
  },
  parameters: [
    PARAMETER(1, 'L2'),
    PARAMETER(2, 'L3'),
    PARAMETER(4, 'L3'),
    PARAMETER(5, 'L3'),
    PARAMETER(6, 'L2'),
    PARAMETER(7, 'L3'),
    PARAMETER(9, 'L3'),
    PARAMETER(10, 'L3'),
    PARAMETER(12, 'L3', { value: 101 }),
    PARAMETER(13, 'L3', { value: 100 }),
    PARAMETER(14, 'L3', { value: 110, selected_target_db: 110, achieved_capability_db: 114.6 }),
    PARAMETER(18, 'L3', { value: 27 }),
    PARAMETER(19, 'L2', { value: 3 }),
    PARAMETER(20, 'L3'),
  ],
  claims: [
    CLAIM('claim_constrained_glazing', 'glazed end wall', 'factual_change', 'The glazed end wall cannot be altered, so the seating and the surround positions are set around it.', {}),
    CLAIM('claim_constrained_seating', 'seating position', 'modest_result', 'The reference position sits closer to the side wall than in a symmetrical room, and the seating is arranged accordingly.', { level: 'L2', scope: 'rsp' }),
    CLAIM('claim_constrained_p12', 'screen channel output', 'strength', 'The screen channels are assessed at 101 dBC at the reference position.', { level: 'L3', scope: 'rsp' }),
    CLAIM('claim_constrained_p13', 'surround and overhead output', 'strength', 'The surround and overhead channels are assessed at 100 dBC at the reference position.', { level: 'L3', scope: 'rsp' }),
    CLAIM('claim_constrained_p14', 'bass output', 'strength', 'The four SUB4-12 subwoofers are assessed at Level 3 for bass output against the selected target at the reference position.', { level: 'L3', scope: 'rsp' }),
    CLAIM('claim_constrained_p18', 'bass extension', 'strength', 'The predicted in-room response extends to 27 Hz at the -3 dB point.', { level: 'L3' }),
    CLAIM('claim_constrained_p19', 'bass response at the reference position', 'modest_result', 'The bass response at the reference position is assessed within 3 dB of the target response.', { level: 'L2', scope: 'rsp' }),
    CLAIM('claim_constrained_p20', 'seat-to-seat bass consistency', 'strength', 'Bass consistency across all six assessed seats is assessed at Level 3.', { level: 'L3', scope: 'all_seats', seat_count: 6 }),
  ],
  stories: [
    { story_id: 'story-constrained-1', rank: 1, title: 'Bass output', level: 'L3', evidence_parameter_ids: [14], allowed_claim_ids: ['claim_constrained_p14'] },
    { story_id: 'story-constrained-2', rank: 2, title: 'Seat-to-seat bass consistency', level: 'L3', evidence_parameter_ids: [20], allowed_claim_ids: ['claim_constrained_p20'] },
  ],
});

/** The four fixtures, in the order the comparison runs them. */
export const COMPARISON_FIXTURES = Object.freeze([
  { id: 'osprey-house', label: 'Osprey House — dedicated 9.4.6 cinema', pack: osprey },
  { id: 'compact-524', label: 'Compact 5.2.4 media room', pack: compact },
  { id: 'family-multirow', label: 'Family two-row cinema', pack: family },
  { id: 'architectural-constraint', label: 'Architecturally constrained installation', pack: constrained },
]);

/** One fixture by id, or null. */
export function comparisonFixture(id) {
  return COMPARISON_FIXTURES.find((entry) => entry.id === id) || null;
}

export default COMPARISON_FIXTURES;