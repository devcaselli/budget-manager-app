/**
 * Desktop `MatDialog` sizing (Redesign v1 — D9). `Budget Redesign.dc.html`'s modal shell
 * (`panelStyle`) pins every non-mobile modal to a 544px centered panel — ported verbatim
 * here as a single source of truth so the 8 modal call sites don't each hardcode the same
 * magic width string. `maxWidth` keeps a 32px breathing margin on narrow desktop viewports,
 * matching the pattern every dialog in this app already used pre-D9.
 *
 * Pinned in `px`, not `rem`: `styles.scss` sets the app's root `html, body` font-size to
 * 14px (a deliberate body-text size choice, not a rem base unit), so `34rem` here silently
 * resolved to 476px instead of the intended 544px — an 87.5% shrink invisible in source and
 * only caught via a live `getComputedStyle` diff against the design file. `px` makes this
 * constant immune to the root font-size regardless of what it's set to.
 *
 * Used by all 8 D9 modal types, including the pending-review "imports" dialog — its earlier
 * 60rem/calc(100vw - 2rem) exception (for hosting `PendingReviewPage`'s full editable table)
 * was removed when the dialog was rebuilt as a simple checklist matching the design (D9
 * follow-up, 2026-09-17 screenshots); rich editing now lives only on `/review-imports`.
 */
export const DESKTOP_DIALOG_WIDTH = '544px';
export const DESKTOP_DIALOG_MAX_WIDTH = 'calc(100vw - 32px)';

/**
 * Dismissal baseline (Redesign v1 — D9 code review, Major-2). Every dialog in this app
 * keeps Material's default dismiss behavior (Escape closes, backdrop click closes,
 * `disableClose` unset) UNLESS it has a specific, documented reason not to. This is a
 * deliberate baseline, not an oversight — reviewed across all 8 D9 modal types and found
 * consistent except for two intentional exceptions:
 *
 * 1. `expense-delete-dialog` (see `ExpensePage.onDeleteClick()`) sets `disableClose: true`
 *    explicitly at its own `dialog.open()` call site — it's the one destructive/irreversible
 *    action in this epic, so a stray Escape or misclick must not delete an expense. The
 *    dialog's own "×" and "Cancel" buttons still close it via `dialogRef.close()`, which
 *    `disableClose` does not affect — only Escape/backdrop-click are suppressed.
 * 2. `OmegaViewerComponent` (the `details` modal) does NOT use `disableClose` at all —
 *    instead it toggles `dialogRef.disableClose` dynamically at runtime (`true` only while
 *    `mode() === 'EDIT'` or a notes form is being edited) and intercepts Escape/backdrop
 *    itself, routing both through its own `guardDirty()` confirm-before-discard flow. This
 *    is a finer-grained, pre-existing guard (predates D9) that subsumes what a static
 *    `disableClose` would give it — left as-is, not touched by D9.
 *
 * Every other dialog (create, pay, split, tags, imports, filters) stays on Material's plain
 * default: Escape and backdrop-click both close with no confirmation, because none of them
 * commit an irreversible action on open — cancelling loses at most an in-progress form,
 * which the create/pay/split/tags dialogs don't persist until their own explicit submit.
 */
