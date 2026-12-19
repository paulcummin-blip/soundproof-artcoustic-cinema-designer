// LIBRARY-02 — calculation methodology shipped with every export. Each statement here
// describes what the existing Sound Proof code does (confirmed by reading it) or states
// plainly that something is not done. Nothing describes a capability the code lacks.

export const METHODOLOGY = {
  title: "Sound Proof calculation methodology (as implemented at export time)",
  sections: [
    {
      id: "broadband_spl",
      heading: "Broadband SPL at a seat (Central SPL engine)",
      lines: [
        "Available power = minimum of amplifier power, speaker power handling and, where stated, the recommended amplifier maximum.",
        "Amplifier-limited SPL at 1 m = sensitivity (dB, 1 W / 1 m) + 10 · log10(available power in W).",
        "The 1 m capability is the lower of that value and the continuous SPL cap (half-space first, then the continuous 1 m field, then the legacy maximum SPL field).",
        "Distance loss = 20 · log10(max(1 m, distance)); distance is the 3D speaker-to-seat distance with a 0.10 m floor. Selected quasi-line models (Spitfire Q series, Evolve 6-3, Evolve 8-4) receive a 0 to 2 dB reduction between 2× and 8× cabinet height.",
        "Seat SPL = 1 m capability − distance loss − screen loss − EQ headroom + room support. Room support is a bounded allowance from room volume: 2.0 dB below 60 m³, 1.5 dB below 120 m³, 1.0 dB below 200 m³, otherwise 0.5 dB (1.0 dB when volume is unknown).",
        "The calculation is broadband. It does not use frequency-dependent directivity, phase or driver limits.",
      ],
    },
    {
      id: "pathways",
      heading: "Which values the calculation uses",
      lines: [
        "When the caller supplies metadata (the registry pathway) it is used. Only when none is supplied does the engine look the model up in the speaker data table.",
        "Where the two pathways state different values, both are exported and neither is preferred by the library.",
        "The Evolve SPL override map and the Speaker Database specifications are not read by any room-design calculation.",
      ],
    },
    {
      id: "p17",
      heading: "RP22 P17 coverage windows",
      lines: [
        "Windows are taken, in order, from the product's measured polar dataset (when complete), the product's declared dispersion windows, or an estimate for the role family.",
        "Measured polar slices are combined for a seat by interpolating the horizontal and vertical slices at the seat's off-axis angles and averaging their dB levels. This is an engineering approximation from two orthogonal slices, not a three-dimensional measurement.",
      ],
    },
    {
      id: "bass",
      heading: "Subwoofer output",
      lines: [
        "Subwoofer output uses a frequency-dependent engineering curve. Frequencies outside the curve's span have no product authority.",
        "The curve's measurement source is not recorded, and the registry flags it as a graph-derived design estimate.",
      ],
    },
    {
      id: "crossover",
      heading: "Crossover",
      lines: ["Bass-management crossovers are Linkwitz-Riley filters of 12 or 24 dB per octave. This is a modelling convention for the design prediction, not a statement about any processor."],
    },
    {
      id: "library_derivations",
      heading: "Quantities derived by the library",
      lines: [
        "Beamwidth at −6 dB is derived from measured polar slices where they exist. Per 1/3-octave band (100 Hz to 20 kHz) the mean level of the measured points in the band is compared with the on-axis level; the −6 dB angle is interpolated linearly between measured angles on each side of the axis. Beamwidth is the sum of both half-angles and is blank where −6 dB is not reached within the measured range.",
        "Derived files are kept separate from measured files and are labelled derived.",
      ],
    },
    {
      id: "not_supported",
      heading: "Not provided by Sound Proof",
      lines: [
        "Phase-aware summation of several loudspeakers, impulse responses, directivity index, full-sphere directivity, driver excursion or thermal limits, and frequency-dependent maximum SPL (other than the subwoofer engineering curve).",
      ],
    },
  ],
};

export function methodologyMarkdown() {
  const out = [`# ${METHODOLOGY.title}`, ""];
  for (const s of METHODOLOGY.sections) {
    out.push(`## ${s.heading}`, "");
    s.lines.forEach((l) => out.push(`- ${l}`));
    out.push("");
  }
  return out.join("\n");
}