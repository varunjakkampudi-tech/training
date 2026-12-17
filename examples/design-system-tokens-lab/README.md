# Design token release bench

A small, original, local-only lab for the Design Systems lesson in frontend-system-design.html. It teaches typed primitive and semantic tokens, two independent theme contexts, alias validation, version compatibility, staged canary decisions, rollback behavior, and focus/contrast regression checks.

## Run it

From the repository root, start the local fixture server:

    node examples/design-system-tokens-lab/server.mjs

Open the loopback URL printed in the terminal. Stop it with Ctrl+C. The server binds to 127.0.0.1, serves this directory only, and makes no external network calls.

Run the tests from the repository root:

    node --test examples/design-system-tokens-lab/test/*.test.mjs

Review the candidate release decision:

    node examples/design-system-tokens-lab/scripts/verify-release.mjs

Inject a dark-theme regression and verify that the stable version remains active:

    node examples/design-system-tokens-lab/scripts/verify-release.mjs --fail=dark

The lab has no package dependencies, installs no tools, and does not publish or mutate release state.

## What is being modeled

tokens.json uses the DTCG Design Tokens Format Module 2025.10 shape: $type, $value, color objects, dimensions, and curly-brace aliases. primitive supplies raw values. theme.light and theme.dark supply semantic roles such as surface, text, primary action, and focus. Those group names are a lab convention; DTCG groups are arbitrary organizational structures, not built-in theme semantics. Aliases resolve within this one document so each theme context is explicit.

The resolver deliberately supports complete-token curly-brace references and the small set of token values used here. It detects unresolved paths, cycles, and type mismatches. It is a teaching subset, not a complete DTCG validator: it does not implement JSON Pointer $ref, group $extends, every token type, composite references, or DTCG conformance tests. The 2025.10 specification requires both curly-brace and JSON Pointer reference support in a conforming tool.

## Version and release exercise

The sample contract compares 1.2.0 with 1.3.0. Adding a public semantic token is classified as additive under this fixture's policy. Removing or retyping a public token requires a major version. Value changes preserve names but can still change product appearance; the code does not automatically classify those as safe. Teams should define their own public compatibility policy, allow deprecation/migration where feasible, and review visual and accessibility impact.

The canary is a deterministic local simulation, not a package canary or production deployment. Promotion is eligible only if every modeled check passes in both themes. A failed check retains the stable version and blocks the candidate. Real systems additionally need artifact immutability, consumer migration support, telemetry, staged traffic controls, and a tested rollback mechanism for the actual package/runtime.

## Accessibility and responsive checks

The token audit calculates text contrast at the WCAG AA 4.5:1 threshold and focus-ring contrast against both panel and canvas surfaces at 3:1. The page uses native buttons, exposes theme selection with aria-pressed, announces result text, and styles :focus-visible with a tokenized 3px outline. The code checks this lab's focus-ring design gates, not full WCAG conformance. WCAG 2.2 SC 2.4.7 requires visible keyboard focus at AA; SC 2.4.13 Focus Appearance is AAA and includes a perimeter-area condition that this automated contrast test does not calculate. Manual keyboard and screen-reader review is still needed.

Resize the viewport to 390px and a desktop width such as 1280px. At narrow widths the preview and audit stack; controls remain full-width and content stays in normal flow. This responsive behavior must be checked in a browser; source-level media-query checks alone are not visual evidence.

## Step-by-step debugging

1. Change a semantic alias to a nonexistent path, run the test command, and inspect the missing path reported.
2. Point two semantic aliases at one another. Confirm the cycle chain, then repair the incorrect edge.
3. Change the dark focus-ring primitive to a low-contrast color. Run the tests; trace the dark semantic focus role to the primitive and restore the contrast gate.
4. Remove an existing public contract token while keeping version 1.3.0. The compatibility gate should reject the minor bump. Decide whether to preserve a deprecated alias or prepare a major migration.
5. Run the release command with --fail=dark. Check that 1.2.0 remains active. Then run it without the flag and compare the eligible promotion result.
6. In the browser, use only Tab and Shift+Tab to reach both theme controls and the preview action. Switch to each theme, verify the ring is visible, activate each release scenario, and observe the status message.

## Interview practice

Prompt: Design a shared token package for twelve product teams with light and dark themes.

Clarify team autonomy, component frameworks, token consumers, release cadence, and accessibility targets. Draw the flow from primitive values to typed semantic aliases to consumer components. Compare one package with theme contexts against separate theme packages; discuss duplication, ownership, and consumer migration. Explain missing-reference/cycle checks, additive and breaking changes, canary signals for each theme, rollback boundaries, focus/contrast gates, and the evidence needed to widen a rollout. Follow up: how would the design change for multiple brands, native clients, or teams that cannot upgrade together?

## Public syllabus map (checked 2026-12-16)

| Public outline | Related topics | What this lab adds |
|---|---|---|
| [Meta Front-End Developer Professional Certificate](https://www.coursera.org/professional-certificates/meta-front-end-developer) and [Advanced React](https://www.coursera.org/learn/advanced-react) | Responsive HTML/CSS, reusable React components, composition, context/shared state, API-backed apps, React Testing Library, and capstone practice | A design-system release contract around components and a theme-aware regression gate; this lab itself is framework-free |
| [W3Schools HTML and CSS Design Systems](https://www.w3schools.com/htmlcss/htmlcss_design_systems.asp) | Foundations/tokens, scoped component styles, variants, documentation, governance, adoption, visual regression | Typed DTCG aliases, explicit missing/cycle errors, additive/breaking contract decisions, and rollback rehearsal |
| [W3Schools Responsive Design](https://www.w3schools.com/htmlcss/htmlcss_responsive_design.asp) and [Reusable Components](https://www.w3schools.com/htmlcss/htmlcss_reusable_components.asp) | Mobile-first layout, flexible grid, scoped reusable markup/styles, variants, visible focus | Mobile/desktop theme preview plus keyboard focus and contrast checks for both themes |
| [Udemy Design Systems & Design Tokens Mastery](https://www.udemy.com/course/design-systems-design-tokens-mastery/) | Primitive/semantic/component tokens, themes, accessibility, governance, versioning, migration | Runnable dependency-free token resolver and staged-release decision lab |

Public course pages expose outlines and descriptions, not complete paid lesson material. This map compares topics only; it does not reproduce or review full courses.

## Official references

- [DTCG Design Tokens Format Module 2025.10](https://www.designtokens.org/TR/2025.10/format/) — stable Final Community Group Report published 2025-10-28. DTCG states that its specification is not on the W3C Standards Track.
- [WCAG 2.2 Recommendation](https://www.w3.org/TR/WCAG22/) — AA text contrast and visible-focus criteria; AAA Focus Appearance criteria.

## Limits

Local fictional data only. No field usability, screen-reader, assistive-technology, browser-matrix, real package-registry canary, production rollback, or full DTCG conformance evidence is claimed.
