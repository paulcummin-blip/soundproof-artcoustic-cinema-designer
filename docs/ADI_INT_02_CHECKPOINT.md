# ADI-INT-02 checkpoint: document translation

**Status:** implemented in Main Preview, verified offline. Not published. Not yet accepted.

## Where it is

- Technical Report: open the saved report, **Translate**. The saved report's own pages are
  opened to be read; generation, snapshot saving and Speaker Design storage are off.
- Client Proposal: **Translate** in the proposal editor, and beside an approved or issued
  proposal.
- Flow: choose a language, create, correct and save, approve, create the PDF, open it, save
  it to the Project Library.

## Verified offline

`test/adi-int02-document-translation.test.mjs`, with an in-memory store and a scripted
provider: both document types end to end, protected facts, quantities in ten languages,
omissions and additions, terminology, one bounded correction, an editorial check that fails
to run, edit conflicts, approval, history, changed source, cross-account access, shared
projects, resumed and repeated work, font coverage read from the font file, and storage
identity.

`test/translated-pdf-proof/` opened on the development server, with every app request blocked:

| Page | Proves |
|---|---|
| `index.html?doc=proposal` | Real proposal components, browser compositor and capture: a 9 page PDF |
| `index.html?doc=report` | Real report elevation drawings and continuation composer: a 5 page PDF, a translated "Continued" heading, and refusal of an over-long caption |
| `index.html?doc=proposal&step=2` to `4` | The real review screen, edit, approval, PDF and Project Library save path, with file and record held in memory |

The proof lengthens English words mechanically by about a third with accented letters. It
proves composition, not translation quality.

**Defect found and corrected by the proof.** One proposal page was painted in a substitute
face because the web font had not finished loading. The embedded font is now loaded first.

## Not verified

- Any real provider translation: its quality, the time it takes, its cost, or how often the
  checks refuse good wording. The checks are deliberately strict.
- The deployed `documentTranslation` function, including its call to `readProposalEditLayer`.
- A real saved Technical Report or a real approved proposal. The report proof uses elevation
  drawings and a prose page, not every report page.
- Safari and iPad. Real private storage and a real Project Library record.
- The suggested terminology. It needs a specialist's review in each language.

## Known limits

- Languages: Danish, Dutch, Finnish, French, German, Italian, Norwegian, Portuguese, Spanish
  and Swedish. Others need a document font that holds their characters.
- Text inside photographs, the isometric illustration and any figure captured as a picture
  stays in English.
- Up to a tenth of the accepted sentences may be absent from the page before it is refused,
  because the documents' own presentation rules can withhold some.
