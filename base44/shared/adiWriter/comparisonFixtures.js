/**
 * comparisonFixtures.js (shared)
 * ------------------------------
 * ADI-WRITER-02A. THE FROZEN COMPARISON INPUTS.
 *
 * Every fixture is DISPOSABLE, ANONYMISED and NON-PERSISTENT. Each is a frozen
 * evidence pack of the shape the real Phase 1 builder produces, so the real writer
 * input builders, the real prompt builders and the real validator all run against
 * them exactly as they run against a live project. No project record is read at run
 * time, no project is modified and nothing is written.
 *
 * ── OSPREY HOUSE IS NOT INVENTED ─────────────────────────────────────────────
 * The first fixture is a verified copy of one real cinema, read once, read-only,
 * from its own frozen evidence:
 *
 *   project  6b241c800e149bce019b8e16   (Genesis AV / Osprey House)
 *   version  6b241c84c02af55092b239b8   (Original Design)
 *   source   the saved Project Report evidence (generated 2026-12-21T12:31Z) and
 *            the version's own saved design state
 *
 * Every figure below is transcribed from that evidence: the room, the image, the
 * seating, the system format, the product schedule, the RP22 results and their seat
 * scopes, and the recorded reasons for the design. The customer's words come from
 * the approved client brief that is stored against the project. Nothing is rounded
 * up, nothing is added, and where the evidence records no figure the fixture
 * records none.
 *
 * The project and client names are replaced with an anonymous label, and the one
 * place name in the brief is removed. That is the only alteration.
 *
 * THE THREE LATER FIXTURES REMAIN ILLUSTRATIVE. They are consistent, plausible and
 * clearly labelled as such: they exist to test writing against designs that are not
 * this one, and they are never presented as a real project's evidence.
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

/**
 * The genuine customer's own words, condensed from the approved client brief
 * stored against the project. The place name and the client name are removed; no
 * circumstance, priority or constraint has been added.
 */
const OSPREY_BRIEF =
  'Replace the existing 85-inch television with a 120-inch fixed acoustically transparent projection screen in an existing dedicated home cinema, using the existing television recess to accommodate the centre loudspeaker. Front left and right loudspeakers and two subwoofers sit either side of the screen. Retain the existing star ceiling, with the Atmos loudspeakers mounted on the sloping ceiling sections. The priority is an immersive cinematic experience, clear dialogue and well-balanced bass, at an L1 or L2 target. Fabric panelling is desirable but optional, with colour-matched loudspeakers as the alternative. Final room measurements are not available until mid-January, and initial design and product recommendations are required ahead of that.';

/** The reasons the design is as it is, as the project and its brief record them. */
const OSPREY_DECISIONS = Object.freeze([
  'The 120-inch acoustically transparent screen replaces an existing 85-inch television, and the existing recess in the front wall takes the centre loudspeaker behind the screen.',
  'Front left and right loudspeakers and two of the four subwoofers sit either side of the screen, as the brief asked.',
  'The existing star ceiling is retained, so the six overhead loudspeakers are mounted on the sloping ceiling sections rather than in a flat ceiling.',
  'Four SUB2-12 subwoofers are deployed, two at the front of the room and two at the rear, in the arrangement ADI recommended for seat-to-seat bass consistency.',
  'The three screen loudspeakers are EVOLVE 3-1, mounted at 1.42 m to the acoustic centre of the image, with the left and right toed in towards the reference position.',
]);

const osprey = pack({
  id: 'osprey-house',
  facts: {
    customer_priorities: OSPREY_BRIEF,
    room: { length_m: 4.5, width_m: 3.9, height_m: 2.9, volume_m3: 50.9 },
    display: {
      type: 'projector_screen',
      viewable_width_m: 3.048,
      label: '120-inch 16:9 projection screen',
      note: 'Baffle wall construction, screen bottom 0.50 m from the floor, image 3.048 m wide by 1.715 m high.',
    },
    seating: { rows: 1, seats: 5, primary_seats: 1, reference_seat: 'centre seat of the row' },
    system_format: '9.4.6',
    channels: { bed: 9, subwoofers: 4, overhead: 6, total_discrete: 15 },
    products: [
      { role: 'Screen left / right', name: 'Artcoustic EVOLVE 3-1', count: 2 },
      { role: 'Centre', name: 'Artcoustic EVOLVE 3-1', count: 1 },
      { role: 'Surround and wide', name: 'Artcoustic EVOLVE 2-1', count: 6 },
      { role: 'Overhead', name: 'Artcoustic ARCHITECT 2-1', count: 6 },
      { role: 'Subwoofer, front', name: 'Artcoustic SUB2-12', count: 2 },
      { role: 'Subwoofer, rear', name: 'Artcoustic SUB2-12', count: 2 },
    ],
    amplification: { specified: false },
    acoustic_treatment: { enabled: false, quantity: 0 },
  },
  parameters: [
    PARAMETER(1, 'L1', { value: 0.75 }),
    PARAMETER(2, 'L4', { value: 15 }),
    PARAMETER(3, 'L4', { value: 0 }),
    PARAMETER(4, 'L4', { value: 2 }),
    PARAMETER(5, 'L1', { value: 98 }),
    PARAMETER(6, 'L1', { value: 9 }),
    PARAMETER(7, 'L4', { value: 0 }),
    PARAMETER(8, 'L4'),
    PARAMETER(9, 'L4', { value: 34 }),
    PARAMETER(10, 'L3', { value: 3 }),
    PARAMETER(11, 'L4', { value: 0 }),
    PARAMETER(12, 'L2', { value: 102 }),
    PARAMETER(13, 'L3', { value: 103 }),
    // P14: the selected target is Level 2 on the minimum basis, 112 dBC, and it is
    // achieved. The predicted post-EQ capability is a separate engineering fact and
    // is never a commercial margin (see commercialSurplusGuard).
    PARAMETER(14, 'L2', {
      value: 112,
      selected_target_level: 'L2',
      selected_target_db: 112,
      target_basis: 'minimum',
      achieved_capability_db: 120.3,
      capability_level: 'L4',
    }),
    PARAMETER(15, 'L2', { value: 22, assumed: true }),
    PARAMETER(16, 'L4', { value: 0.5 }),
    PARAMETER(17, 'L2', { value: 4 }),
    PARAMETER(18, 'L2', { value: 26.2, basis: 'minimum' }),
    PARAMETER(19, 'L4', { value: 0.6, scope: 'rsp' }),
    PARAMETER(20, 'L4', { value: 2.8 }),
    PARAMETER(21, 'L2', { assumed: true }),
  ],
  claims: [
    CLAIM('claim_osprey_image_scale', 'image scale in the room', 'strength', 'A 120-inch-wide image, 3.05 m across, is specified in a 4.5 m room, and the centre seat sits at a 57.5° horizontal viewing angle to it.', { level: 'L4', scope: 'rsp' }),
    CLAIM('claim_osprey_outer_seats', 'viewing angle at the outer seats', 'modest_result', 'The two outer seats sit at a 98° horizontal viewing angle, wider than the recommended range, so the centre of the row is the reference position.', { level: 'L1', scope: 'secondary' }),
    CLAIM('claim_osprey_channel_count', 'system format', 'factual_change', 'The design is a 9.4.6 system: nine bed channels, four subwoofers and six overhead channels, with fifteen discretely rendered channels.', { level: 'L4' }),
    CLAIM('claim_osprey_screen_matched', 'screen channel consistency', 'strength', 'All three screen channels are the same Artcoustic EVOLVE 3-1, mounted at the same height, so a voice crossing the picture is reproduced by one loudspeaker design.', { level: 'L4' }),
    CLAIM('claim_osprey_p16', 'screen channel tonal consistency', 'strength', 'Screen channel tonal consistency is assessed at ±0.5 dB at the reference position.', { level: 'L4', scope: 'rsp' }),
    CLAIM('claim_osprey_p12', 'screen channel output', 'modest_result', 'The screen channels are assessed at 102 dBC at the reference position, Level 2.', { level: 'L2', scope: 'rsp' }),
    CLAIM('claim_osprey_p13', 'surround and overhead output', 'strength', 'The surround and overhead channels are assessed at 103 dBC at the reference position, Level 3.', { level: 'L3', scope: 'rsp' }),
    CLAIM('claim_osprey_p14', 'bass output', 'strength', 'The four SUB2-12 subwoofers meet the selected Level 2 target of 112 dBC for bass output at the reference position.', { level: 'L2', scope: 'rsp' }),
    CLAIM('claim_osprey_p18', 'bass extension', 'strength', 'The predicted in-room response extends to 26 Hz at the -3 dB point, which is Level 2 on the minimum basis.', { level: 'L2' }),
    CLAIM('claim_osprey_p19', 'bass response at the reference position', 'strength', 'The bass response at the reference position is within 1 dB of the target response, Level 4.', { level: 'L4', scope: 'rsp' }),
    CLAIM('claim_osprey_p20', 'seat-to-seat bass consistency', 'strength', 'Bass consistency across all five assessed seats is within 2.8 dB, Level 4.', { level: 'L4', scope: 'all_seats', seat_count: 5 }),
    CLAIM('claim_osprey_four_subs', 'subwoofer deployment', 'factual_change', 'Four SUB2-12 subwoofers are deployed, two at the front of the room and two at the rear, in the arrangement ADI recommended.', {}),
    CLAIM('claim_osprey_overheads', 'overhead deployment', 'factual_change', 'Six ARCHITECT 2-1 overhead loudspeakers are mounted in three pairs on the sloping ceiling sections, which the existing star ceiling required.', {}),
    CLAIM('claim_osprey_surrounds', 'surround and wide deployment', 'factual_change', 'Six EVOLVE 2-1 loudspeakers cover the side, rear and wide positions.', {}),
    CLAIM('claim_osprey_p2', 'channel count', 'strength', 'Fifteen discretely rendered channels are assessed, Level 4.', { level: 'L4' }),
    CLAIM('claim_osprey_p9', 'overhead angle', 'strength', 'The overhead loudspeakers sit at 34° from the reference position, Level 4.', { level: 'L4', scope: 'rsp' }),
  ],
  blocked: [
    CLAIM('blocked_osprey_amplification', 'amplification', 'blocked', 'Amplification is not specified in this design, so nothing about amplifier power, current delivery or drive capability may be stated.', {}),
    CLAIM('blocked_osprey_treatment', 'acoustic treatment', 'blocked', 'No acoustic treatment is specified in this design, so nothing about absorption, diffusion or a treated room may be stated.', {}),
    CLAIM('blocked_osprey_noise_floor', 'background noise', 'blocked', 'The P15 background noise level of NCB 22 is a design assumption, not a measurement, so it may not be presented as achieved.', {}),
    CLAIM('blocked_osprey_early_reflections', 'early reflections', 'blocked', 'The P21 early reflection level is a design assumption, not a measurement, so it may not be presented as achieved.', {}),
    CLAIM('blocked_osprey_survey', 'room dimensions', 'blocked', 'The room dimensions are the client\'s approximate figures pending a survey, so they may not be presented as measured.', {}),
    CLAIM('blocked_osprey_headroom', 'spare output', 'blocked', 'The difference between the selected P14 target and the predicted post-EQ capability is never a commercial margin, headroom or spare capacity.', {}),
  ],
  stories: [
    { story_id: 'story-osprey-1', rank: 1, title: 'Bass consistency across the row', level: 'L4', evidence_parameter_ids: [20], allowed_claim_ids: ['claim_osprey_p20'] },
    { story_id: 'story-osprey-2', rank: 2, title: 'Bass response at the reference position', level: 'L4', evidence_parameter_ids: [19], allowed_claim_ids: ['claim_osprey_p19'] },
    { story_id: 'story-osprey-3', rank: 3, title: 'Screen channel tonal consistency', level: 'L4', evidence_parameter_ids: [16], allowed_claim_ids: ['claim_osprey_p16'] },
    { story_id: 'story-osprey-4', rank: 4, title: 'Image scale', level: 'L4', evidence_parameter_ids: [1], allowed_claim_ids: ['claim_osprey_image_scale'] },
    { story_id: 'story-osprey-5', rank: 5, title: 'Bass extension', level: 'L2', evidence_parameter_ids: [18], allowed_claim_ids: ['claim_osprey_p18'] },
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
    PARAMETER(14, 'L2', { value: 103, selected_target_level: 'L2', selected_target_db: 103, target_basis: 'minimum' }),
    PARAMETER(18, 'L3', { value: 32 }),
    PARAMETER(19, 'L3', { value: 2, scope: 'rsp' }),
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
    PARAMETER(14, 'L3', { value: 108, selected_target_level: 'L3', selected_target_db: 108, target_basis: 'minimum' }),
    PARAMETER(18, 'L3', { value: 29 }),
    PARAMETER(19, 'L3', { value: 2, scope: 'rsp' }),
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
    PARAMETER(14, 'L3', { value: 110, selected_target_level: 'L3', selected_target_db: 110, target_basis: 'minimum' }),
    PARAMETER(18, 'L3', { value: 27 }),
    PARAMETER(19, 'L2', { value: 3, scope: 'rsp' }),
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

/* ─────────────────────────── THE FOUR FIXTURES ─────────────────────────── */

/**
 * Osprey House's own summary, for the comparison page. It restates the verified
 * facts in the order a reviewer checks them; it adds nothing to them.
 */
const OSPREY_SUMMARY = Object.freeze({
  provenance: 'verified',
  source: {
    project_id: '6b241c800e149bce019b8e16',
    version_id: '6b241c84c02af55092b239b8',
    version_name: 'Original Design',
    report_evidence_generated_at: '2026-12-21T12:31:00.205Z',
    engineering_fingerprint: 'eng:v1:98393da49b57abce',
    brief_source: 'approved client brief, stored against the project',
  },
  room: '4.5 × 3.9 × 2.9 m (L × W × H), 50.9 m³, rectangular',
  screen: '120-inch 16:9 acoustically transparent screen, 3.048 m image width, baffle wall, screen bottom 0.50 m',
  seating: 'One row of five assessed seats; the centre seat is the reference position at 2.78 m',
  system: '9.4.6: nine bed channels, four subwoofers, six overhead channels, fifteen discrete channels',
  products: [
    '3 × EVOLVE 3-1 (left, centre, right)',
    '6 × EVOLVE 2-1 (side, rear and wide)',
    '6 × ARCHITECT 2-1 (overhead, on the sloping ceiling sections)',
    '4 × SUB2-12 (two front, two rear)',
  ],
  results: [
    'P12 screen channels 102 dBC, L2',
    'P13 non-screen channels 103 dBC, L3',
    'P14 bass output: selected target L2 at 112 dBC, achieved; predicted post-EQ capability 120 dBC',
    'P18 extension 26 Hz, L2 on the minimum basis',
    'P19 reference position within 1 dB of target, L4',
    'P20 seat-to-seat consistency ±2.8 dB across five seats, L4',
    'P16 screen tonal consistency ±0.5 dB at the reference position, L4',
    'P5 outer seats at 98° horizontal viewing angle, L1; centre seat 57.5°',
  ],
  assumptions: ['P15 NCB 22 and P21 are design assumptions, not measurements', 'No acoustic treatment and no amplification are specified'],
  disclosures: [
    'The room dimensions are the client\'s approximate figures; a survey is due mid-January.',
    'The two outer seats sit at a 98° horizontal viewing angle, wider than the recommended range.',
  ],
});

/** The three illustrative fixtures carry a summary of what they are for. */
const ILLUSTRATIVE_SUMMARY = (text) => Object.freeze({ provenance: 'illustrative', note: text });

/** The four fixtures, in the order the comparison lists them. */
// Isolated, anonymised report snapshots. No client brief is inferred.
function cableCinema(original, legacy = false) {
  const id = (original ? 'cable-original' : 'cable-level-2') + (legacy ? '' : '-v2');
  const label = original ? 'Cable Smart — Original Design' : 'Cable Smart — Level 2 design';
  const [front, surround, overhead, sub] = original
    ? ['Q6-3','EVOLVE 6-3','SPITFIRE CLOUD','SUB4-12']
    : ['Q4-3','EVOLVE 3-1','ARCHITECT 2-1','SUB3-12'];
  const [screenDb, otherDb, target, extension, screenLevel, otherLevel, extensionLevel] =
    original ? [106,104,115,16.6,'L3','L3','L4'] : [102,96,112,24.4,'L2','L1','L2'];
  const products = [
    ['Left, centre and right',front,3],['Wide, side and rear',surround,6],
    ['Overhead',overhead,6],['Rear subwoofers',sub,2],['Amplification','CPH-1000D',2],
  ].map(([role,name,count]) => ({ role, name, count }));
  const summary = {
    provenance:'verified',
    source:{ engineering_fingerprint: original ? 'eng:v1:ed5791159c538b4f' : 'eng:v1:bb38781c74781276', brief_source:'Engineering evidence only' },
    room:'9.30 × 10.10 × 2.78 m (L × W × H)',
    screen:'4.064 m wide, 2.35:1, baffle wall',
    seating:'One row of five, three primary seats and two outer seats',
    system:'9.2.6 with wide channels, six overheads and two rear subwoofers',
    products:products.map(p => p.count+' × '+p.name+' ('+p.role+')'),
    results:[
      'P12 screen channel output '+screenDb+' dBC, '+screenLevel,
      'P13 non-screen channel output '+otherDb+' dBC, '+otherLevel,
      'P14 selected minimum bass target '+target+' dBC, '+screenLevel,
      'P16 screen tonal consistency ±0.5 dB, L4',
      'P18 predicted bass extension approximately '+extension+' Hz, '+extensionLevel,
      'P19 predicted reference response within 1 dB of target, L4',
      'P20 predicted seat variation approximately ±2.4 dB across five seats, L4',
    ],
    disclosures:legacy ? ['No customer brief supplied for this test. Do not invent preferences. All results are predictions. A design name is not an overall RP22 grade.'] : [],
  };
  const levels = [["L4","L4","L4","L4","L3","L3","L4","L4","L4","L3","L4","L2","L1","L2","L2","L4","L2","L2","L4","L4","L2"],["L4","L4","L4","L4","L3","L3","L3","L4","L4","L3","L4","L3","L3","L3","L2","L4","L2","L4","L4","L4","L2"]][original?1:0];
  const parameters = levels.map((level,i) => PARAMETER(i+1,level,({
    12:{value:screenDb},13:{value:otherDb},14:{value:target,selected_target_db:target,selected_target_level:screenLevel,target_basis:'minimum'},
    15:{assumed:true},16:{value:0.5},18:{value:extension,basis:'minimum'},19:{value:original?0.648:0.885,scope:'rsp'},20:{value:2.4},21:{assumed:true},
  })[i+1] || {}));
  const decisions = [summary.screen, summary.seating, summary.system, ...summary.products];
  const claims = [...summary.results,...decisions].map((statement,i) => {
    const n = Number(statement.match(/^P(\d+)/)?.[1]);
    return CLAIM('claim_'+id.replaceAll('-','_')+'_'+i,n?'P'+n:statement,
      n ? (levels[n-1]==='L4'?'strength':'modest_result') : 'factual_change',statement,
      n?{level:levels[n-1],...(n===20?{scope:'all_seats',seat_count:5}:{})}:{});
  });
  const facts = {
    room:{length_m:9.3,width_m:10.1,height_m:2.78,volume_m3:261.13},
    display:{type:'projector_screen',viewable_width_m:4.064,label:summary.screen},
    seating:{rows:1,seats:5,primary_seats:3},system_format:'9.2.6',
    channels:{bed:9,subwoofers:2,overhead:6,total_discrete:15},products,amplification:{specified:true},
  };
  return { id, label, summary, pack:pack({id,facts,parameters,claims,
    blocked:[CLAIM('blocked_cable_assumptions','assumptions','blocked','Do not claim measured performance, spare headroom or achieved P15 or P21.')],
    stories:[6,3,5].map((i,j)=>({story_id:id+'-'+i,rank:j+1,title:['Bass across five seats','Screen tonal consistency','Bass response at the reference position'][j],level:'L4',evidence_parameter_ids:[[20,16,19][j]],allowed_claim_ids:[claims[i].claim_id]})),
  }), designContext:{design_interpretation:{available:true,view:{design_decisions:decisions,material_disclosures:summary.disclosures}}} };
}

export const COMPARISON_FIXTURES = Object.freeze([
  {
    id: 'osprey-house',
    label: 'Osprey House — dedicated 9.4.6 cinema (verified)',
    pack: osprey,
    summary: OSPREY_SUMMARY,
    // The genuine brief and the recorded reasons travel beside the pack, where the
    // writer reads its design context — exactly as they do for a live report.
    designContext: Object.freeze({
      design_interpretation: {
        available: true,
        view: {
          customer_priorities: OSPREY_BRIEF,
          brief_summary: OSPREY_BRIEF,
          design_decisions: OSPREY_DECISIONS,
          material_disclosures: OSPREY_SUMMARY.disclosures,
        },
      },
    }),
  },
  cableCinema(true),
  cableCinema(false),
  {
    id: 'compact-524',
    label: 'Compact 5.2.4 media room (illustrative)',
    pack: compact,
    summary: ILLUSTRATIVE_SUMMARY('An illustrative compact dual-use room, for writing tests that are not about Osprey House.'),
    designContext: null,
  },
  {
    id: 'family-multirow',
    label: 'Family two-row cinema (illustrative)',
    pack: family,
    summary: ILLUSTRATIVE_SUMMARY('An illustrative two-row family room, for writing tests that are not about Osprey House.'),
    designContext: null,
  },
  {
    id: 'architectural-constraint',
    label: 'Architecturally constrained installation (illustrative)',
    pack: constrained,
    summary: ILLUSTRATIVE_SUMMARY('An illustrative listed room with an unalterable glazed wall.'),
    designContext: null,
  },
]);

/** One fixture by id, or null. */
export function comparisonFixture(id) {
  // Already opened rounds must always replay their original evidence.
  if (id === 'cable-original' || id === 'cable-level-2') return cableCinema(id === 'cable-original', true);
  return COMPARISON_FIXTURES.find((entry) => entry.id === id) || null;
}

/**
 * What the writers are told about the customer and the design, stated separately
 * from the engineering pack so the reviewer can check it before anything is written.
 *
 * The customer's brief is the approved brief's own wording, and the design decisions
 * are the reasons the project records for its own design. A fixture that carries no
 * design context (the illustrative ones) returns null rather than an empty shell.
 */
export function fixtureBriefing(fixture) {
  const view = fixture?.designContext?.design_interpretation?.view || null;
  if (!view) return null;
  return {
    customer_brief: view.customer_priorities || null,
    design_decisions: Array.isArray(view.design_decisions) ? view.design_decisions : [],
    material_disclosures: Array.isArray(view.material_disclosures) ? view.material_disclosures : [],
  };
}

/** The fixture that carries verified, real project evidence. */
export const VERIFIED_FIXTURE_ID = 'osprey-house';

export default COMPARISON_FIXTURES;