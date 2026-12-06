function parameters() {
  const map = {};
  for (let i = 1; i <= 21; i += 1) {
    const key = `p${i}`;
    // The real Level 4 publication carries p14/p18/p19 as provisional: their
    // values are supplied by the version's durable bass contract, which is why
    // the bass authority is satisfied by results OR the durable contract.
    const provisional = [14, 18, 19].includes(i);
    map[key] = { state: provisional ? 'provisional' : 'scored', scope: 'room', level: provisional ? null : 'L3' };
  }
  return map;
}

export function completePublication({ fingerprint = 'eng:v1:c19ceb2efb6c3d9c' } = {}) {
  return {
    engineering_fingerprint: fingerprint,
    published_at: '2026-10-01T23:10:14.308Z',
    engine_version: '1.1',
    rp22_version: '21',
    algorithm_version: '24',
    schema_version: 1,
    publication_reason: 'auto-settled',
    provenance: { snapshot_version: 1, instance_authority_version: 1, summary_schema_version: 1, bass_fingerprint: null },
    engineering_summary: {
      seatPriorityFingerprint: 'seat-r1-c1:secondary|seat-r1-c2:primary',
      parameterAuthority: parameters(),
      roomResultsByParameter: {
        12: { value: 102.5 },
        13: { value: 108 },
        14: { value: null, status: 'no_data' },
        18: { value: null, status: 'no_data' },
        19: { value: null, status: 'no_data' },
      },
      viewing: { perSeatRp23: { 'seat-r1-c1': { p1: 'L4' } } },
      designRating: { rating: { level: 'L3', status: 'ASSESSED' } },
      project: { seatIds: ['seat-r1-c1', 'seat-r1-c2'] },
    },
    report_snapshot: {
      analysisResult: { perSeatRp22: {}, perSeatRp23: {}, seatMetrics: {}, param5: {} },
      priceData: { total: 128400 },
      seatingPositions: [{ id: 'seat-r1-c1' }, { id: 'seat-r1-c2' }],
      placedSpeakers: [{ id: 'lcr-l' }, { id: 'lcr-c' }, { id: 'lcr-r' }],
      showAsdr: true,
    },
  };
}

