// ADI-POS-01B disposable cinemas. Never a dealer project, never stored.
const row = (n, y, xs, priority, z = 1.2) => xs.map((x, i) => ({
  id: `r${n}s${i + 1}`, x, y, z, rowNumber: n, priority: Array.isArray(priority) ? priority[i] : priority, platformHeightM: z - 1.2,
}));
const edges = ['secondary', 'primary', 'secondary'];

export const ROOMS = [
  { name: 'Compact single-row 5.1.2', layout: '5.1.2', dims: [4.0, 5.0, 2.4], rsp: [2.0, 3.0], seats: row(1, 3.2, [1.3, 2.0, 2.7], 'primary') },
  { name: 'Single-row 5.1.4', layout: '5.1.4', dims: [4.5, 6.0, 2.4], rsp: [2.25, 3.6], seats: row(1, 3.8, [1.5, 2.25, 3.0], 'primary') },
  { name: 'Single-row 7.2.4', layout: '7.1.4', dims: [5.0, 6.5, 2.6], rsp: [2.5, 3.8], seats: row(1, 4.0, [1.6, 2.5, 3.4], 'primary') },
  { name: 'Two-row 7.2.4', layout: '7.1.4', dims: [5.0, 7.5, 2.8], rsp: [2.5, 3.8],
    seats: [...row(1, 3.8, [1.6, 2.5, 3.4], 'primary'), ...row(2, 5.6, [1.6, 2.5, 3.4], 'secondary', 1.5)] },
  { name: 'Two-row 9.4.6', layout: '9.1.6', dims: [6.0, 8.5, 3.0], rsp: [3.0, 4.2],
    seats: [...row(1, 4.2, [1.8, 2.6, 3.4, 4.2], 'primary'), ...row(2, 6.1, [1.8, 2.6, 3.4, 4.2], 'secondary', 1.5)] },
  { name: 'Wide shallow 7.2.4', layout: '7.1.4', dims: [7.0, 5.0, 2.6], rsp: [3.5, 3.0], seats: row(1, 3.2, [2.0, 3.0, 4.0, 5.0], 'primary') },
  { name: 'Narrow long 7.2.4', layout: '7.1.4', dims: [3.4, 7.5, 2.5], rsp: [1.7, 3.9],
    seats: [...row(1, 3.9, [1.1, 1.7, 2.3], edges), ...row(2, 5.7, [1.1, 1.7, 2.3], 'secondary', 1.5)] },
  { name: 'Off-centre, low ceiling 5.1.4', layout: '5.1.4', dims: [5.2, 5.6, 2.25], rsp: [2.6, 3.6], seats: row(1, 4.1, [1.7, 2.5, 3.3], 'primary') },
].map(({ dims: [widthM, lengthM, heightM], rsp: [x, y], ...r }) => ({ ...r, dims: { widthM, lengthM, heightM }, rsp: { x, y, z: 1.2 } }));

export const door = (wall, start, extra = {}) => ({
  id: 'door', type: 'door', wall, length_m: 0.9, thickness_m: 0.05, x_m: start, y_m: start, z_m: 0, z_position: 0, height: 2.1, ...extra,
});