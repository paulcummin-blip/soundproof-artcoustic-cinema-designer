// Reuse only complete, approved sentences tied to this page's scheduled models.
// Keep grades and seat scope in the separately published result.
const rules = {
  'p2-system-architecture': ['spatial_resolution', ['lcr','surrounds','overheads'], /layout|channels|configuration/i],
  p5: ['spatial_resolution', ['surrounds'], /surround/i],
  p9: ['spatial_resolution', ['overheads'], /overhead|ceiling/i],
  'front-soundstage-dynamic-range': ['dynamic_range',['lcr'], /screen|front|dialogue/i],
  'non-screen-dynamic-range': ['dynamic_range',['surrounds','overheads'], /surround|overhead/i],
  'timbre-consistency': ['timbre_matching',['lcr','surrounds','overheads'], /tonal|timbre|coverage/i],
};

export function productExplanation(page, facts, sections) {
  const rule = rules[page];
  if (!rule) return '';
  const [section, layers, topic] = rule;
  const models = layers.flatMap(k => facts[k].names).filter(Boolean);
  if (!models.length) return '';
  const normal = s => s.toLowerCase().replace(/artcoustic |spitfire /g,'').replace(/[‑–]/g,'-');
  for (const source of [sections?.[section], sections?.system_products]) {
    if (typeof source !== 'string') continue;
    for (const line of source.split(/(?<=[.!?])\s+/)) {
      if (line.length < 50 || line.length > 185 || !topic.test(line) ||
          !/[.!?]$/.test(line) || /^(this|these|that|they|it|however|also|but)\b|\blevel\b|\bL[0-4]\b|°|dB|no lower than/i.test(line)) continue;
      if (models.some(m => normal(m).length >= 3 && normal(line).includes(normal(m)))) return line;
    }
  }
  const {lcr, surrounds, overheads} = facts;
  const name = layer => layer.identical && layer.count > 1 ? layer.names[0] : '';
  const s = name(surrounds), o = name(overheads), f = name(lcr);
  switch (page) {
    case 'p2-system-architecture':
      return s && o ? 'The '+s+' surrounds place effects around the audience. The '+o+' loudspeakers above the seats give the soundtrack a separate layer for height effects.' : '';
    case 'p5':
      return s ? 'Using the same '+s+' model around the seating helps keep the tone of a moving effect consistent. Each seat is assessed on the widest angle between neighbouring surrounds, where a pan makes its largest step.' : '';
    case 'p9':
      return o ? 'The '+o+' loudspeakers give overhead effects distinct positions along the room. The angle between rows depends on their spacing and the height of the ceiling above each listener.' : '';
    case 'front-soundstage-dynamic-range':
      return f ? 'Matching the '+f+' loudspeakers across the screen helps dialogue retain its character as a voice moves from the centre towards either side.' : '';
    case 'non-screen-dynamic-range':
      return s && o ? 'As an effect moves from the surrounds to the overheads, each channel has to carry the peak in its own right. The assessment takes account of the distance from each loudspeaker to the reference seat.' : '';
    default: return '';
  }
}
