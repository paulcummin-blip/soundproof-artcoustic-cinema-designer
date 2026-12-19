// LIBRARY-02 — shared vocabulary for the Speaker Data Library.
// Presentation and export metadata only. No engineering value lives here.

export const EVIDENCE_CLASSES = {
  measured: { label: "Measured", tone: "green", meaning: "Measurement data held by Sound Proof." },
  manufacturer: { label: "Manufacturer-supplied", tone: "green", meaning: "Approved Speaker Database record with a recorded source." },
  database_unapproved: { label: "Database record, not approved", tone: "amber", meaning: "A Speaker Database value that has not been approved." },
  engineering_curve: { label: "Engineering curve, source not recorded", tone: "amber", meaning: "A curve used by the Sound Proof engine. Its measurement source is not recorded in the application." },
  application_stored: { label: "Unverified provenance", tone: "amber", meaning: "A value stored in application code. The manufacturer source is not recorded." },
  derived: { label: "Derived by the library", tone: "blue", meaning: "Calculated by the library from measured data. Not itself a measurement." },
  unavailable: { label: "Not held", tone: "gray", meaning: "Sound Proof holds no data of this kind for the product." },
};

export const FIELD_STATUS = {
  missing: { label: "Missing", tone: "gray" },
  single: { label: "Available · one source", tone: "green" },
  consistent: { label: "Available · sources agree", tone: "green" },
  descriptive: { label: "Available · descriptive", tone: "green" },
  conflicting: { label: "Conflicting values", tone: "red" },
  role_specific: { label: "Role-specific difference", tone: "blue" },
};

// Where each value can come from. `consumed` states whether any calculation module
// imports the source (confirmed by repository search for LIBRARY-02).
export const SOURCES = {
  registry: {
    label: "Speaker registry",
    module: "src/components/models/speakers/registry.jsx",
    consumed: true,
    usedBy: "Room Designer geometry, SPL metadata adapter (resolveSpeakerSplMeta), RP22 P17 coverage windows, bass engine product curves.",
  },
  speakerData: {
    label: "Speaker data table",
    module: "src/components/data/speakerData.jsx",
    consumed: true,
    usedBy: "Central SPL engine (model-name lookup when no metadata is supplied), SPL Calculator, Product Master.",
  },
  subwooferData: {
    label: "Subwoofer performance table",
    module: "src/components/data/subwooferData.jsx",
    consumed: true,
    usedBy: "Bass response engine, subwoofer placement.",
  },
  bassCapability: {
    label: "Subwoofer bass capability",
    module: "src/components/data/subwooferBassCapabilities.js",
    consumed: true,
    usedBy: "Frequency-dependent subwoofer output used by the bass engine (through the registry).",
  },
  crossover: {
    label: "Crossover authority",
    module: "src/components/room/bass/crossoverAuthority.js",
    consumed: true,
    usedBy: "Bass management crossover limits.",
  },
  dimensions: {
    label: "Dimension catalogue",
    module: "src/components/models/SpeakerData.jsx",
    consumed: false,
    usedBy: "No application module imports this file.",
  },
  overrides: {
    label: "Evolve SPL overrides",
    module: "src/components/models/speakers/overrides/evolve-spl.jsx",
    consumed: false,
    usedBy: "No application module imports this file.",
  },
  database: {
    label: "Speaker Database",
    module: "SpeakerProduct / SpeakerSpecification entities",
    consumed: false,
    usedBy: "Administrator review and the RP22 Speaker Capability comparison. No room-design calculation reads it.",
  },
};

export const FIELD_GROUPS = [
  { id: "physical", label: "Physical" },
  { id: "electrical", label: "Electrical" },
  { id: "acoustic", label: "Acoustic" },
  { id: "spl", label: "Output (SPL)" },
  { id: "protection", label: "Protection and crossover" },
  { id: "not_held", label: "Engineering data Sound Proof does not hold" },
];

export const EXPORT_FORMAT = Object.freeze({
  id: "artcoustic-speaker-library",
  version: "1.0.0",
});