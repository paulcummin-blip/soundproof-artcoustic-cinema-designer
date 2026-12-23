# ADI-WRITER-03A · Completion record

Starting revision: `53d9bd7f26e65f362a1c1ee09a78afc4fca13f79`. Restore that revision
to undo this phase. No database migration is involved: two optional record fields
were added and nothing stored was changed.

## Provider

| Document | Before | Now |
|---|---|---|
| Client Proposal | Base44 gateway, `gpt_6_astra`, administrator override | OpenAI direct, `gpt-6.3-astra`, high reasoning, no override |
| Technical Report | OpenAI direct, `gpt-6.3-astra`, high reasoning | Unchanged |

Moved: first generation, regeneration and retry, section regeneration, passage
rewrite, wording improvement and the bounded correction.

Left on the gateway, because they do not write proposal narrative: brief
preparation, wizard suggestions and clarification questions, the Design Review AI
summary, administrator previews and Writer Comparison.

## Product knowledge, read from the outgoing request body

"Specification" is the complete approved workbook record for the model.

| Model | Report first draft and rewrite | Proposal first draft | Section regeneration | Passage rewrite |
|---|---|---|---|---|
| Q4-3, Q6-3, Q4-5, Q8-5 | Yes | Yes | Added | Added |
| EVOLVE 1, 1-1, 2-1, 3-1, 4-2, 6-3, 8-4 | Yes | Yes | Added | Added |
| ARCHITECT 2-1 | Yes | Yes | Added | Added |
| SUB2-12, SUB3-12, SUB4-12 with a quantity | Yes | Yes | Added | Added |
| The same subwoofers printed singly, "SUB3-12 (front)" | Corrected | Corrected | Added | Added |
| C4-1 printed as "centre cabinets" | Corrected, specification only | Corrected, specification only | Added | Added |
| ARCHITECT 4-2 mk II, MIKRO Ci | None | None | None | None |

"Report rewrite" is Rewrite with ADI, which uses the first-draft path. The separate
wording-improvement pass has no button in the app. By design it carries no product
guidance, because it may only reword what is already accepted.

The workbook holds columns named Architect 4-2 and Mikro. Whether they apply to
ARCHITECT 4-2 mk II and MIKRO Ci is a manufacturer question, so no match was assumed.
Both are since resolved: MIKRO Ci in ADI-WRITER-03B, ARCHITECT 4-2 mk II in ADI-WRITER-03B.1.
Comparison proposals carry no product guidance, as before.

## Accepted-wording reuse

Correcting the guidance changed the source identity that report reuse compares.
Narratives accepted under the previous identity stay reusable where their own input is
unchanged. A design whose guidance was corrected is not restored from the older wording
when generation is next requested.

## Not established

- Writing quality. No document was generated and no provider was called.
- Live access to the model from the proposal functions, and live generation time.
