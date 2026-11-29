// Draft editorial content: "Spatial Resolution" (Sound Proof, Hacks 'n' Facts, Issue 6).
// Adapted from the original Artcoustic newsletter published 15 September 2023.
// DRAFT: not published anywhere. Presentation and images are decided separately.
//
// Editorial note on RP22: the newsletter says Dolby and CEDIA both recommend a minimum of
// 50 cm from walls to seats, with 1 m preferred. The RP22 reference in this app (Parameter 1,
// distance from listener head centre to the nearest wall) grades 0.5 m (L1), 0.8 m (L2),
// 1.2 m (L3) and 1.5 m (L4). So 0.5 m matches the lowest level only, and "1 m preferred" is
// the newsletter's own guidance, not an RP22 level. The article states it that way.

export const SPATIAL_RESOLUTION_META = {
  title: 'Spatial Resolution',
  subtitle: 'Creating the environment beyond the screen',
  openingStatement: "Pictures tell you what's happening. Sound tells you where.",
  category: 'Spatial Resolution',
  author: 'Artcoustic',
  series: "Sound Proof — Hacks 'n' Facts",
  issue: 6,
  originallyPublished: '2023-09-15',
  status: 'draft',
};

// image: null = original diagram still to be supplied (never regenerated).
export const SPATIAL_RESOLUTION_SECTIONS = [
  {
    id: 'environment-beyond-the-screen',
    heading: 'Creating the environment beyond the screen',
    paragraphs: [
      "Pictures tell you what's happening. Sound tells you where.",
      "We have considered Timbre Matching and Dynamic Range in previous editions of Sound Proof, as we fully support the introduction of CEDIA's RP22 document. In this edition we look further into Spatial Resolution, the third pillar.",
    ],
  },
  {
    id: 'sound-design-of-prey',
    heading: 'The sound design of Prey',
    paragraphs: [
      "The movie Prey is a great example of the power and importance of Spatial Resolution. Its opening scene was created by supervising sound editors Chris Terhune and Will Files, and it sets the scene and the tone for the whole film. The landscape becomes a vital character in its own right, created by intelligent and creative sound design.",
      "Watch the opening of Prey on a well designed, well calibrated system and you will know immediately that you are in for a treat.",
    ],
    link: { label: 'The Powerful Sound Of Prey', url: null },
  },
  {
    id: 'three-pillars',
    heading: 'The three pillars of high-quality cinema audio',
    paragraphs: [
      'CEDIA/CTA-RP22 (Immersive Audio Design Recommended Practice) frames high-quality cinema audio around three pillars: Timbre Matched, Dynamic Range and Spatial Resolution. This article concentrates on the third.',
    ],
    image: { key: 'three-pillars', caption: 'The three pillars: Timbre Matched, Dynamic Range and Spatial Resolution.', source: 'Original newsletter, page 2', file_url: null },
  },
  {
    id: 'object-based-audio',
    heading: 'Building realism through object-based audio',
    paragraphs: [
      'Much of the audio content in films and TV today is designed using renderer software. This allows the sound design team to create an XYZ co-ordinate that the room AV processor then recreates through the available speaker channels. Audio objects can be placed anywhere within this 360 degree space, so sounds move accurately and seamlessly around the room to the place the director and sound designers intended.',
      "In the newsletter's words, higher channel counts can lead to higher spatial resolution, and so a more accurate playback of the sound designers' intentions. That depends on the speakers being well placed, which the sections below cover.",
    ],
    quote: {
      text: "With a huge storm, you need a lot of volume, but it can't become one loud noise. Dolby Atmos helped a lot as it gave us separation in those elements.",
      attribution: 'Baltasar Kormákur, director, Everest',
    },
    closing: 'This is called spatial resolution.',
    image: { key: 'object-renderer', caption: 'An object-based audio renderer: objects positioned in three-dimensional space.', source: 'Original newsletter, page 3', file_url: null },
  },
  {
    id: 'seating-position',
    heading: 'Seating position and spatial resolution',
    paragraphs: [
      'The newsletter states that Dolby and CEDIA both recommend a minimum distance of 50 cm from any wall to the seating locations, with at least 1 metre preferred.',
      "The reasoning: it is practically impossible for sound to travel behind you if you are already against the back wall. That limits the spatial resolution you can experience and can make playback less immersive.",
    ],
    rp22Note:
      'In RP22, Parameter 1 measures the distance from each listener\u2019s head centre to the nearest wall or protruding speaker baffle, graded 0.5 m (Level 1), 0.8 m (Level 2), 1.2 m (Level 3) and 1.5 m (Level 4). The 50 cm figure corresponds to the lowest level; the 1 m preference is Artcoustic\u2019s own guidance, not an RP22 level.',
  },
  {
    id: 'speaker-configuration',
    heading: 'Choosing the appropriate speaker configuration',
    paragraphs: [
      'There is a multitude of Atmos configurations to choose from, and the right one has to meet several requirements. Where seating sits close to the walls, a well-applied 5.1.2 may be the more sensible choice.',
      'Moving seating away from the walls lets sound envelop the audience from all directions, which makes a 7.1.4 configuration much more attractive and a closer match to the intended sound design.',
      'A 5.1.2 system can deliver fantastic audio. A well-designed 7.1.4 or 9.1.6 can go further in faithfully reflecting what the sound designers intended. Channel count alone does not guarantee a better result: speaker geometry, seating position and distribution remain fundamental.',
    ],
    quote: {
      text: "I think it helps you feel like you're in the audience, like you're at the concert. I think it brings that power to the screen.",
      attribution: 'Baz Luhrmann, director',
    },
  },
  {
    id: 'front-wides',
    heading: 'The importance of front wide loudspeakers',
    paragraphs: [
      'Adding front wide speakers can be a significant upgrade. They bridge the gap between the front and rear soundstages for a more immersive experience, and they open up formats such as 9.1.4 and 9.1.6.',
    ],
  },
  {
    id: 'speaker-distribution',
    heading: 'Speaker distribution and gaps in the soundstage',
    paragraphs: [
      'The question we often hear is: "but isn\u2019t this overkill?" The answer lies in the reasoning behind the choice. Consider the gaps between your speakers.',
      'Just as a stereo system relies on the correct distance between speakers for convincing imaging, multi-channel systems need appropriate spacing. Too much distance between speakers can create "audio holes" in the soundstage and detract from immersion.',
      'The diagrams show a well-distributed layout and a poor one. In RP22 terms, the angle between adjacent surround speakers (Parameter 5) and between adjacent upper speakers (Parameter 9) are measured at the seat, with maximum angles that tighten at higher levels.',
    ],
    image: { key: 'speaker-distribution', caption: 'Good speaker distribution (tick) compared with poor distribution (cross).', source: 'Original newsletter, page 5', file_url: null },
  },
  {
    id: 'av-processing',
    heading: 'AV processing and amplification requirements',
    paragraphs: [
      "AV processors vary in the processing power they offer for different channel counts. Assess the processing capability of your chosen model, and also the number of built-in amplifier channels. The two do not always align, and many installers have been caught out by that.",
      'Some top-tier models from brands such as Anthem, Arcam, Denon and Marantz can accommodate configurations as advanced as 9.1.6, but not every model in those ranges can, so check the specification of the exact model.',
      'If gaps still appear in the layout once you reach 9.1.6, it may be time to consider processing from higher-end brands such as Trinnov or Storm.',
    ],
  },
  {
    id: 'evolution',
    heading: 'The evolution of spatial audio',
    paragraphs: [
      'Mono offered very limited spatial resolution. Stereo gave a much wider soundstage and remains a loved format today.',
      'Delivering a convincing soundstage to a whole cinema audience is harder. That led to 5.1 and 7.1, which added a significant boost in spatial resolution.',
      'Today, immersive formats such as Dolby Atmos and DTS:X have taken spatial resolution further, and have opened new possibilities for sound designers, directors, television and gaming, with precise audio placement and dynamic soundscapes.',
    ],
    quote: {
      text: "It's not just technology, it's really an artistic approach for more audience involvement, to bring the audience much more deeply into the emotional experience of any big movie and especially a musical.",
      attribution: 'Steven Spielberg, director',
    },
  },
  {
    id: 'next-design',
    heading: 'Applying these principles to your next cinema design',
    paragraphs: [
      "Spatial Resolution is one of the key pillars of high-quality audio. Make sure it is a considered part of your next cinema design.",
    ],
    quote: {
      text: 'Visuals are simply the face of the operation while the audio is actually the puppet master, the one that really holds the power.',
      attribution: 'Evan Puschak, film writer',
    },
  },
];

export const SPATIAL_RESOLUTION_ABOUT =
  "Artcoustic's approach to quality audio is driven by integrity and credibility. All Artcoustic speakers are built and designed with the same DNA, giving a predictable, measurable result in every model. Our in-house design service supports our trained installer network to design and explain why a certain model in the range is appropriate for the application.";

export const SPATIAL_RESOLUTION_SOURCE_PDF = {
  file_name: 'SOUND PROOF issue 6 - by Artcoustic.pdf',
  note: 'Original newsletter, kept as an optional source document.',
};