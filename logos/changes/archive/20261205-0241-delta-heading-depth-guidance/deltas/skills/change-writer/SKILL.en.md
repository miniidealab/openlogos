## ADDED — Step 6: Output Delta Files > Body heading levels and new whole documents (delta-heading-depth-guidance)

> Source: Team openlogos #35 and #36; the rules are defined in feature spec §2.129.

**Body headings are re-levelled on merge.** In a section delta (`ADDED` / `MODIFIED` block) the body headings do not land as written:

- Block heading level: a top-level `## ADDED — <title>` becomes H2; an `ADDED` with a parent (`Parent > Child`) is the parent's level plus one, at most H6; a `MODIFIED` block keeps the target section's level in the main document.
- When the shallowest body heading is not deeper than one level below the block heading, all body headings shift down together so that the shallowest lands one level below the block heading; relative levels are kept. If the shallowest is already deeper, nothing moves. Headings inside code fences are ignored.
- No heading may end up deeper than H6. So the body's shallowest and deepest headings may differ by at most `6 − block level − 1` levels: **at most 3 levels for a top-level `ADDED` block**; under an H6 block heading the body may contain no headings.
- When a heading overflows, `openlogos change-lint` reports `delta_heading_too_deep` and merge rejects with the same result. To fix it:
  - Keep the shallowest heading's level and raise only the sections that are too deep, narrowing the span. **Raising every heading does not help**: the shallowest heading is pushed back down by the same amount. Example: a top-level `ADDED` body with H2 and H6 lands as H3 and H7; raising both to H1 and H5 still gives H3 and H7; keeping H2 and raising H6 to H5 gives H3 and H6.
  - Or turn the over-deep headings into bold paragraph labels; when a `MODIFIED` target section is H6, turn body headings into plain paragraphs or bold text.
  - Do not `ADDED` a child section under an H6 section: the new heading is capped at H6, the same level as its parent, so the path anchor cannot resolve and change-lint reports `delta_section_anchor_unresolvable` even after the body is fixed. Attach the new section to an H5 or shallower parent.
  - For a whole new document, use the whole-file envelope below.

**Two ways to create a whole new Markdown document** (requirements, scenario implementation, test cases and other new `.md` targets):

| Form | Shape | Headings | Use when |
|---|---|---|---|
| Whole-file envelope | First line `## ADDED — <target path>（新文件，整文件）` (the path must equal the merge target, e.g. `logos/resources/prd/1-product-requirements/<file>.md`), followed by the final document bytes | Written as is, no re-levelling | You need the existing documents' heading levels, e.g. acceptance criteria written as `#####`; accepted only when the target does not exist yet |
| Section `ADDED` | One `## ADDED — <document title>` block; the block heading becomes the document title | Re-levelled as above: a body shallower than H3 shifts down to H3; body headings may differ by at most 3 levels | Documents with a shallow heading structure |

- In the section form, **do not repeat the block heading inside the body** (e.g. block heading `SXX: Scenario name` and a first body line `# SXX: Scenario name`): the merge produces two sections with the same name and change-lint reports `delta_section_anchor_unresolvable`. Start the body with the first subsection.
