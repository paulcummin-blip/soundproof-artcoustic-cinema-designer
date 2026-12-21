/**
 * REPORT-07D.3 — reproduction of the four confirmed evidence-selection defects.
 * Read-only probe: prints the commentary the current authority produces for each
 * isolated input named in the review. No provider call, no entity write.
 */
import { buildPillarCommentary } from '../components/report/projectReport/adiPillarCommentary.js';

const rows = (level, n = 3) => Array.from({ length: n }, (_, i) => ({
  seatId: `r1-c${i + 1}`, row: 1, column: i + 1, level, isPrimary: i === 1, valueFormatted: null,
}));

const sel = (id, level, weight = 10, seat = false) => ({
  id, level, weight, scope: seat ? 'Seat' : 'Room', seats: seat ? rows(level) : null, value: null,
});

const products = {
  rows: [
    { key: 'lcr', value: 'SL-6 × 3' },
    { key: 'surrounds', value: 'C4-6 × 4' },
    { key: 'overheads', value: 'C4-6 × 4' },
    { key: 'subwoofers', value: 'SUB3-12 × 2 (front)' },
  ],
};

const show = (label, pillar, params) => {
  console.log(`\n${label}`);
  console.log(`  ${buildPillarCommentary(pillar, params, { productsSelected: products }) || '(no commentary)'}`);
};

show('CASE 1 — P16 alone L4, Dynamic Range', 'Dynamic Range', [sel(16, 'L4', 12, true)]);
show('CASE 2 — P18 alone L2, Timbre Matching', 'Timbre Matching', [sel(18, 'L2', 10)]);
show('CASE 3 — P11 alone L4, Spatial Resolution', 'Spatial Resolution', [sel(11, 'L4', 10)]);
show('CASE 4 — P20 alone L4, Timbre Matching', 'Timbre Matching', [sel(20, 'L4', 10, true)]);