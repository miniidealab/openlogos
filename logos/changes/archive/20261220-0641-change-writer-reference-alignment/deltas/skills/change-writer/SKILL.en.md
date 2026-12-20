## MODIFIED — Step 4: Generate proposal.md

`openlogos change <slug>` has already written a complete `logos/changes/<slug>/proposal.md` scaffold to disk.
**Fill it in place, section by section. Never rewrite the file as a whole.**

Why: the scaffold carries sections that **no lint enforces** (currently "Minimal Implementation Rationale").
A whole-file rewrite overwrites them along with everything else, and nothing will report an error — a silent
loss.

Do not read "the canonical sections survived every time" as evidence that rewriting is safe: that is **L0**
blocking and forcing you to put them back. And the backstop is thinner than you think — **L7's "UI/UX
declaration section missing" is now a warning** (it lands in `warnings`, counts toward neither violations
nor the exit code, and does not block merge; see feature spec §2.83.1). Only a section that is *present but
malformed* (missing / corrupt / non-object fenced YAML, or a non-boolean `ui_impact`) still fails closed.
It did hard-block an unattended run once, on 20260914 — that incident is exactly why it was downgraded.

So the only sections a gate still holds today are **L0's six canonical ones**. Every other section — the UI
declaration that once hard-blocked, and "Minimal Implementation Rationale" which was never gated at all —
rests entirely on the rule not to rewrite the file as a whole.

For the filling rules see **§Preserve the CLI scaffold** in this Skill (read the scaffold first, replace
placeholder prose only, delete nothing). They are not restated here, and you must **not** write an equivalent
set of instructions of your own — that is how the next drifting source gets created.

**The single authority for canonical required sections is `PLAN_SECTION_REGISTRY`
(`cli/src/lib/plan-package-contract.ts`) plus change-lint (L0 / L7).**
This Skill does not carry its own list of required sections: a list written into prose drifts against both
the scaffold and the criteria, and whether a section is required was never a documentation decision.
To learn what is required right now, run `openlogos change-lint` — do not consult prose.

**Section-by-section pointers** (the scaffold already supplies the section names and placeholder hints;
this only states what each section must answer and what counts as done):

- **Reason for Change** — why now? Which requirement / feedback / bug? State the defect precisely enough
  to be reproducible; "it isn't good enough" is not a reason.
- **Minimal Implementation Rationale** — answer all three: which existing mechanisms you searched (and why
  each is insufficient, or how you reuse it), why it cannot be smaller, and what you deliberately cut.
  When the user specifies a reference, prefer reusing its implementation, align actual behavior item by item,
  and keep only differences backed by explicit requirements or verifiable technical grounds.
  **Nothing checks this section — it rests entirely on self-discipline.** It acts *before* the design happens
  and is the only ex-ante step among the anti-overdesign measures. If you cannot name what you cut, you
  usually have not settled the boundary yet.
- **Change Type** — exactly one of Requirement / Design / Interface / Code level, with the deciding evidence
  in parentheses.
- **Scope** — list affected documents / scenarios / APIs / DB tables / tests / code by filename and section;
  write "none" for unaffected categories rather than dropping the line. Scope must reconcile with the
  `[delta]` targets in `tasks.md` (see Step 5).
- **Deployment Impact** — give an explicit value for every field; it is the human review basis and the
  decision source for the `[deploy]` section.
- **UI/UX Change Declaration** — GUI modules must keep this section present and declare `ui_impact`
  truthfully (decision rules in the Step 6 addendum of the Chinese source).
- **Decision Clarification** — status + reason for each of the five impact categories; every decision needs
  a choice and a reason. `status: ready` asserts that nothing is left to clarify.
- **Affected Scenarios** — besides the proposal's own cases, which existing scenarios this change can
  break; `assessment: unknown` when you cannot tell (never guess). `shared_change: true` means **the author
  asks for every case in this proposal's verify**: write it when shared base code (modules, common functions,
  middleware, data models) changes and you cannot tell which scenarios it reaches, or when you judge the change
  risky enough to want a full run. **Do not** write `true` merely because dependencies are added, upgraded or
  removed, or because build / run / test configuration changes — verify recognizes those files itself: a path
  with a coverage declaration in `verify.layered.shared_paths` brings in the declared scenarios, and an
  undeclared one is reported as not specifically verified (covered by the release-level run). When you can
  name the affected scenarios, write `false` and list them in `scenarios`. Full rules: the「受影响场景」addendum
  of the Chinese source.
- **Summary** — 1-3 paragraphs on what concretely changes, enough for a reviewer to judge the approach
  without reading the deltas.

That is the full extent of the pointers — **this step does not provide, and must not provide, any
copy-pasteable proposal template.** There is exactly one source for the document's shape: the scaffold
`openlogos change` wrote to disk.
