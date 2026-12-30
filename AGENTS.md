# BusyGym Agent Guidelines

## Design Direction: Refined Hevy Native

BusyGym is an independent companion for Hevy built for quick, zero-friction decisions on the gym floor. The UI should feel like it was designed by a focused product team—calm, native, legible under gym lighting, and free of generic AI-generated SaaS patterns.

Every frontend change must adhere to the tokens in `frontend/src/index.css` and `frontend/index.html` and follow the rules below.

---

## 1. Visual System & Color Budget

Treat color as a shared, scarce resource across the entire screen. Emphasis only works when most of the interface is quiet.

- **Surfaces & Borders:**
  - Dark mode uses near-black obsidian (`--hevy-canvas: #09090b`) and calm elevated surfaces (`--hevy-surface: #131316`) separated by hairline borders (`rgba(255, 255, 255, 0.08)`). Do not revert to pure `#000000` with heavy opaque gray wireframe borders.
  - Light mode uses `--hevy-canvas: #f6f7f9` and `--hevy-surface: #ffffff` with subtle `rgba(17, 24, 39, 0.08)` hairlines.
- **One Primary Accent CTA Per Screen:**
  - Reserve solid `bg-[var(--hevy-blue)] text-white` strictly for the **single dominant action** on a view (e.g., `Connect with Hevy`, `Sync N Notes`, `Save as New Backup Routine`, `Save Changes`, `Download PNG`).
- **Active Filters, Chips & Segmented Controls:**
  - Segmented controls (`Light/Dark/System`, `KG/LBS`, `1/2/3`, `Save New Copy / Temporary In-Place`, `Card PNG / 9:16 Story`) must use the neutral elevated `.hevy-segment-active` utility—never solid blue.
  - Selected routine chips, outage presets, and multi-select equipment toggles must use `.hevy-chip-active` (soft tinted background + crisp border + `--hevy-blue-text`) paired with `.hevy-chip-idle`—never fill 5–10 chips with solid `#0A84FF`.
- **Data vs. Links:**
  - Render numeric weights and reps (`~64 kg (32/ea)`, `× 8`, `3 × 8`) in bold `--hevy-text` with `tabular-nums`. Do not color non-interactive data values blue.
  - Render confidence metadata (`logged 11d ago`, `est.`, `DB max`) as plain inline text (`--hevy-success-text`, `--hevy-text-secondary`, `--hevy-warn-text`), not colored pill badges.

---

## 2. Typography & Copy

- **Fonts:** `Plus Jakarta Sans` for UI (`frontend/index.html`) and `JetBrains Mono` strictly for Pinned Note diffs, code markers, and numeric override inputs. Do not use monospace for status labels or marketing accents.
- **Hierarchy:** Keep a clear contrast between page titles (`24px` desktop / `20px` mobile, tight tracking), section/exercise titles (`14.5px–16px`), body/rows (`13px–14px`), and secondary metadata (`12px`).
- **Concise Microcopy:** Keep labels direct and domain-authentic. Avoid didactic multi-sentence boxes explaining how to click an obvious button or toggle, and avoid generic marketing buzzwords.

---

## 3. Layout & Structural Rules

- **Single-Layer Cards Only (No Card-in-Card Nesting):**
  - Wrap logical groups in one `.hevy-card` (`rounded-2xl`) and separate items inside it with `divide-y divide-[var(--hevy-divider)]` hairlines and whitespace.
  - Never nest bordered `rounded-xl` boxes inside a card for individual toggles, tips, form fields, or log items.
- **No Chrome Stacking or Duplicate Navigation:**
  - Desktop uses a clean 2-column layout (lean `232px` left sidebar + centered `max-w-[820px]` main workspace). Do not add a right rail that duplicates routines, sync buttons, or webhook status already available elsewhere.
  - Put page-level actions (`Cheat Sheet`, `Sync N Notes`) inline in the page header rather than stacking extra callout banners above the core content.
  - Keep secondary utilities (like `QuickSwapPanel`) collapsed to a slim single-line trigger until opened.
- **Mobile Navigation & Safe Areas:**
  - Keep the grounded edge-to-edge `.hevy-bottom-bar` on mobile—do not use floating glassmorphic pills that collide with docked action buttons or obscure scrolling content.
  - Dock floating mobile primary CTAs cleanly above the tab bar using `.bottom-cta-safe` with adequate bottom scroll padding (`pb-36`).

---

## 4. Explicit Anti-Slop Checklist (Do Not Add)

Reject or remove these patterns during implementation and review:

- **No 3-column Lucide-icon-in-tinted-square feature cards** (on the landing page, modals, or banners). Use hairline-divided typographic columns or inline icons beside headings only when they aid scanning.
- **No circular Lucide icon avatars on list rows** (e.g., `Dumbbell`, `Cog`, `Cable` in `40×40` circles next to text that already names the equipment).
- **No purple/indigo gradients, dark-mode aurora glows, or decorative hover bounce/lift animations.**
- **No emojis used as UI icons, bullets, or navigation markers.**
- **No decorative status dots (`●`) or uppercase tracked eyebrow pills** above every card/modal title (`SHAREABLE CHEAT SHEET`, `YOUR NOTE`, etc.).
- **No redundant button icons** when the text label is already clear (`Save`, `Cancel`, `Swap`, `Keep`, `Note`, `Cheat Sheet`).
- **No `10px` neon top stripes or bullet dots** on exported PNG cards in `CheatSheetModal.tsx`.

---

## 5. Verification Before Finishing Frontend Work

Every frontend change must pass both automated checks and visual inspection:

1. **Lint, format & build:**
   ```bash
   bun run --cwd frontend check
   bun run --cwd frontend build
   ```
   *(If `bun.lock` version differs locally, run `npm run check && npm run build` inside `frontend/` without modifying `bun.lock`.)*
2. **Preserve screenshot/Playwright selectors:** Keep accessible button names and headings compatible with `scripts/capture_screenshots.py` (e.g., `Try Demo`, `Demo Walkthrough`, `Dismiss walkthrough`, `Cheat Sheet`, `Review & Sync`, `Temporary In-Place`, `Gym Weight Limits`).
3. **Visual QA pass:** Inspect desktop and mobile renders across Landing, Swap Notes, Adapt Routine, Settings, and modals. Verify:
   - Only one solid-blue primary CTA dominates each screen.
   - Zero nested card-in-card boxes or clipped/overlapping mobile bottom controls.
   - Both dark and light themes maintain crisp contrast and hairline clarity.
