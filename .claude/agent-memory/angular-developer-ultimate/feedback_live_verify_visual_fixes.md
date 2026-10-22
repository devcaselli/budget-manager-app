---
name: feedback-live-verify-visual-fixes
description: For visual/redesign gap reports, verify via live browser computed-style diff, not source-code reading alone — confirmed correct approach, now packaged as the visual-redesign-verify skill.
metadata:
  type: feedback
---

Source-code/SCSS comparison alone is insufficient proof for visual-redesign
tasks — confirmed twice on the expense-payment-dialog: a wrong `--ew-acc` vs
`--primary-bg` token read fine in the diff but rendered wrong, and a
byte-correct `padding: 20px 22px` in source rendered as `0px 22px 20px`
because Angular Material's `.mat-mdc-dialog-title + .mat-mdc-dialog-content`
global rule beat it on specificity (0,3,0 vs 0,2,0).

**Why:** User ("Resolvido, acompanhei aqui... Isso que você fez de abrir o app
e verificar direto no app foi assertivo") explicitly confirmed opening Chrome
DevTools MCP on the real running app, driving to the live dialog, and running
`getComputedStyle` diffs against the design spec was the right call — after
two rounds of "ainda diferente"/"não fez diferença" feedback showed
source-only reasoning kept missing real bugs.

**How to apply:** Any time a user reports a redesigned element still looks
wrong, or before declaring a redesign task visually done, use the
[[visual-redesign-verify]] skill (packaged at
`~/.claude/skills/visual-redesign-verify/SKILL.md`) instead of re-reading
SCSS. Core loop: fetch design artifact fresh → open live app in Chrome →
click to the real element → `getComputedStyle` diff against the design's
noted spec values → if mismatch, find the overriding CSS rule before writing
a fix → re-verify live post-fix with the same probe.

Related: [[feedback_verify_minor_developer_test_claims]] — same underlying
principle (don't trust unverified claims, re-check with the real tool)
applied to test-pass reports instead of visual claims.
