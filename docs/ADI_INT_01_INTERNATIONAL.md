# ADI-INT-01.1 — International presentation and terminology

**Status:** accepted. Presentation and terminology correction only.

This record accompanies the Standing Requirements Register entry **ADI-INT-01.1**.
It preserves the ADI-INT-01 implementation whole: the British English master, the
canonical `en-GB` locale, the preference inheritance order (project, user, account,
parent distributor, then `en-GB`), the translation archive bound to the accepted
master revision, and every engineering protection. No language in which ADI writes
its master narrative is changed.

---

## 1. Language on screen, language in the record

| Concern | Authority |
|---|---|
| How the master language is described to a customer | **English** |
| The internal master writing language | **British English** |
| The canonical master locale | `en-GB` |
| How a language is named on screen | `src/components/i18n/languageLabels.js` |
| Preference resolution and validation | `base44/shared/international/policy.js` |
| Translation revisions and terminology | `base44/shared/international/archive.js` |

The Language & Region interface names the default master language simply as
**English**. Internal locale codes are not shown beside ordinary language
selections. Regional distinctions are kept wherever they identify a specific
variant — English (United States), French (Canada), Portuguese (Brazil) — and a
region is named only where another variant of the same language is also on offer.
Technical BCP 47 code entry remains available in the existing additional-language
control, so a designer can still add a variant the catalogue does not list.

The supporting message on that page reads:

> You can save your language preferences now. The application and documents will
> remain in English until translations are available.

## 2. Administration, pricing and brand

A permanent brand distinction governs international onboarding and every future
local pricing workflow.

- **Sound Proof** is the application and the service through which distributors and
  dealers manage their accounts, pricing, documents and support requests.
- **Artcoustic** is the manufacturer and the product brand.

A local pricing request is therefore addressed to Sound Proof, never to Artcoustic.

**Reserved wording for ADI-INT-01B and ADI-INT-01C.** The local pricing request
workflow uses exactly:

- **Request local prices**
- **Send to Sound Proof**
- **Your request has been sent to Sound Proof.**
- **Sound Proof will contact you when your local price list is available.**

No Artcoustic-addressed variant of this wording is used for this workflow: the
request is a service request to Sound Proof, not a message to the manufacturer.
This requirement is
recorded here and in the Standing Requirements Register because the workflow does
not yet exist; no placeholder control and no partial workflow are introduced by
this correction.

The distinction is about who is being asked. It does not rename anything else:
manufacturer, product, technical literature and approved brand references stay as
they are, including **Powered by Artcoustic Design Intelligence (ADI)**.

## 3. Measurement

All geometry and every engineering calculation remain metric worldwide. Metric is
the default and the sole engineering authority, and the existing mm, cm and m
display preference is untouched.

Measurement availability is territory-controlled and independent of the selected
application or document language: an account's approved territory decides what may
be offered, never the language chosen for a document. Imperial input and conversion
are not implemented and are not verified, so no operational Imperial preference is
offered. Until that work is complete and verified, the Language & Region page offers
Metric only, including for the UK and Ireland.

## 4. The two settings scopes (ADI-INT-01.2)

Language & Region has exactly two primary scopes: **My defaults**, the signed-in
user's own preferences, and **Project settings**, the document languages of one
named project. A dealer can tell which one they are changing without reading an
explanation, because the selected scope keeps the dark green selected state and
because the page header itself changes: under Project settings it carries the
selected project's name, client and reference.

The selected project is a settings context, not a navigation action. It is chosen
from the same authorised project catalogue the Project Library uses, identified as
name · client · reference with **Open in Designer** marking the project currently
open, and searchable by any of those three values. Choosing a project here never
writes the active project or version pointer, never hydrates a design, and never
touches engineering evidence, publications, documents or collaboration leases. An
account administrator's existing account or distributor scope remains available as
a third tab; no new preference hierarchy is introduced.

Each project document language is either inherited or an explicit project override.
The inherited option always names the language it actually resolves to, so the
dealer never sees a bare "Use default". **Restore defaults** removes only the
selected project's overrides, as a pending edit, and never changes personal,
account or distributor defaults.

A save is bound to the identity it was made for: the personal scope to this user,
the project scope to the project whose settings are open. The interface refuses to
save while that project's authoritative preferences are loading or unavailable, and
a delayed response for one project can never populate another. An unsaved edit is
never discarded silently: switching scope, switching project or leaving the page
offers Save changes, Discard changes or Cancel.

## 5. Verification

- `test/adi-int01.test.mjs` — preference inheritance, master retention, translation
  history and engineering independence, unchanged.
- `test/adi-int01-1-presentation.test.mjs` — the presentation rules above: English
  naming, no locale codes beside a selection, the page's supporting message, Metric
  only, and the reserved administration wording.
- `test/adi-int02-language-scope.test.mjs` — the two scopes, project identity,
  inheritance against overrides, restore, unsaved-edit protection, the delayed-load
  guard, and the guarantee that project selection never changes the designer context.
- Production build, then a restorable development checkpoint.
