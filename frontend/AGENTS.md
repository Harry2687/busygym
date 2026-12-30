# Frontend Guidelines: Refined Hevy Native

Use tokens in `src/index.css` and fonts in `index.html`. Keep the UI calm, legible on the gym floor, and free of generic AI SaaS patterns.

## Color Budget & Hierarchy

- **Surfaces:** Dark `#09090b` canvas / `#131316` surface; Light `#f6f7f9` / `#ffffff`; subtle hairline borders (`--hevy-border`). Never pure `#000000` with heavy opaque borders.
- **One primary CTA per screen:** Reserve solid `bg-[var(--hevy-blue)] text-white` strictly for the single dominant action (`Connect with Hevy`, `Sync N Notes`, `Save as New Backup Routine`, `Save Changes`, `Download PNG`).
- **Active controls:** Use `.hevy-segment-active` for segmented controls (`Light/Dark/System`, `KG/LBS`, `1/2/3`, `Save New Copy / Temporary In-Place`) and `.hevy-chip-active` / `.hevy-chip-idle` for routine/preset/equipment chips, never solid blue.
- **Data & metadata:** Render weights/reps in bold `--hevy-text` with `tabular-nums` (never blue). Render confidence (`logged 11d ago`, `est.`, `DB max`) as plain inline text, not colored pill badges.

## Typography & Layout

- **Fonts:** `Plus Jakarta Sans` for UI; `JetBrains Mono` strictly for Pinned Note diffs, markers, and numeric override inputs.
- **Single-layer cards:** Group sections in one `.hevy-card` (`rounded-2xl`) separated by `divide-y divide-[var(--hevy-divider)]`. Never nest bordered `rounded-xl` sub-cards inside a card.
- **Shell & chrome:** Keep the 2-column desktop layout (`232px` sidebar + centered `max-w-[820px]` main). Do not add a duplicate right rail or stack extra banners above core content; keep actions (`Cheat Sheet`, `Sync N Notes`) inline in the page header.
- **Mobile:** Keep the grounded edge-to-edge `.hevy-bottom-bar` and dock floating CTAs above it with `.bottom-cta-safe` and `pb-36`.

## Never Add (Anti-Slop)

- 3-column Lucide-icon-in-tinted-square feature cards.
- Circular Lucide icon avatars on list rows (`Dumbbell`, `Cog`, `Cable`).
- Purple/indigo gradients, dark-mode glows, hover bounce animations, or emojis as UI icons.
- Decorative status dots (`●`), uppercase tracked eyebrow pills (`SHAREABLE CHEAT SHEET`), or redundant icons on short utility buttons (`Save`, `Cancel`, `Swap`, `Keep`, `Note`).
- `10px` top accent stripes or bullet dots on exported PNG cards in `src/components/CheatSheetModal.tsx`.
- Multi-sentence helper boxes explaining obvious controls.
- AI-style copy tropes: em-dashes (`—`), hype slogans (`zero X`, `effortlessly`), `"deterministic math"`, or repetitive `"calibrated"`.

## Verification

- Run `bun run --cwd frontend check && bun run --cwd frontend build` (or `npm run check && npm run build` inside `frontend/` without touching `bun.lock`).
- Rebuild `frontend/dist` before running `uv run --project backend scripts/capture_screenshots.py`, since the script serves the built bundle.
- Keep `public/manifest.json` and `public/og-card.{svg,png}` in sync with `src/index.css` when updating theme colors or landing preview styling.
- Preserve accessible labels used by `scripts/capture_screenshots.py` (`Try Demo`, `Demo Walkthrough`, `Dismiss walkthrough`, `Cheat Sheet`, `Share / Export Cheat Sheet`, `Sync N Notes`, `Review & Sync`, `Temporary In-Place`, `Apply Temporarily to Routine`, `Gym Weight Limits`).
- Visually inspect desktop and mobile (`375px` width) renders in dark and light mode for color budget, single-layer cards, wrapping/overflow, and unobstructed mobile bottom controls.
