# RFP design system

How everything made by RegemarkFP (RFP) looks, reads and moves: the website (regemarkfp.com), the Studio
(admin.regemarkfp.com, the Android app), the live screens (Graphics control, scorers, MCR), the apps (CG Motion,
Regemark Replay, RFP Scopes …) and the on-air graphics. Give this file to any person or AI tool that builds for RFP,
and build in this style unless a mock-up says otherwise.

**The first rule: Ruan's mock-ups win.** When there is a design (Affinity export, PNG, PDF), build it as it is: same
layout, sizes, order and sections. Don't add sections it leaves out, don't "improve" it, and ask when something is
unclear. This file covers everything the mock-ups don't.

---

## 1. Brand

| | |
|---|---|
| Name | **RegemarkFP** (Regemark Films + Photography). Short: **RFP**. |
| Logo | The RFP film-strip logo (`public/brand/rfp-logo.png`). Never put the text "RFP" next to the logo – the logo says it. Product names next to it drop "RFP": "Universe", "Scopes", "Manager". |
| Voice | Plain, short, friendly English. Say what happens: "Take off air", "Stop renewing", "Copy the link". Second person ("your team"). Sentence case. No jargon, no exclamation marks, no emoji in the UI. Numbers and dates the South African way: `R 1 990`, `19 Dec 2026`, 24-hour `15:00`, Africa/Johannesburg time. |
| Demo data | Always made up: "Alex Demo", "Demo Fan", fictional clubs and schools, `@example.com`, `+27 82 000 0001`. Never real people's names, phone numbers or IDs, never trademarked team logos. |

## 2. Colour

### Brand colours (everything on air, and the accents everywhere)

| Token | Hex | Use |
|---|---|---|
| `rfp-dark` | `#232323` | On-air graphics body, panels, the dark slab |
| `rfp-green` | `#00ff82` | The accent: buttons, links, focus, selected tab, live data, slanted bars |
| `on-green` | `#0b0b0b` | Text on green |

A competition or team's own colours replace these on its graphics (`comp_color1` / `comp_color2`); RFP colours are the
fallback. Team colours are always checked before use (valid hex) and text on them is picked for contrast.

### Screens

| Token | Studio (`public/css/app.css`) | Website (`public/css/public.css`) | Sharing (`public/sharing/sharing.css`) |
|---|---|---|---|
| `--bg` | `#262626` | `#0f0f0f` | `#0f0f0f` |
| `--panel` | `#1d1d1d` | `#1b1b1b` | `#1b1b1b` |
| `--panel2` | `#303030` | `#272727` | `#262626` |
| `--line` | `#3d3d3d` | `#303030` | `#333` |
| `--text` | `#f2f2f2` | `#f1f1f1` | `#f1f1f1` |
| `--dim` | `#a8a8a8` | `#aaa` | `#a8a8a8` |
| `--accent` | `#00ff82` | `#00ff82` | `#00ff82` |
| `--danger` | `#ff6b6b` | – | `#ff4d4d` (`--bad`) |
| `--warn` | `#ffc94d` | – | `#ffc43d` |
| `--live` | – | `#ff3b3b` | – |

Graphics control (`public/live/css/gc.css`): `--gc-bg #262626`, `--gc-side #1e1e1e`, `--gc-seg #2c2c2c`,
`--gc-btn #3a3a3a`, red `#ff2b4f` (program / on air), green `#1ee88a` (preview / take), purple `#9d1de6` (match
switching), blue `#1478d8`.

Everything is dark. Light surfaces only where printed or emailed: PDFs (call sheet, quotes, invoices) and emails are
white cards with a dark header and the green line.

Text must stay readable: **4.5 : 1 contrast for normal text, 3 : 1 for large text and for borders/icons that carry
meaning**. `--dim` on `--bg` passes; don't go darker than `--dim` for text, and don't fade text with opacity below
about 0.8. Finished or disabled things may fade, but their text still has to be readable.

## 3. Type

| Role | Font | Weights | Notes |
|---|---|---|---|
| Headings, buttons on live screens, scores, numbers on air | **Saira** | 700 (also 400–900, italic) | Variable font, Latin, self-hosted |
| Everything else | **Barlow** | 300, 400, 500, 600, 700, italic | Self-hosted |

- Fonts are **self-hosted** in `public/fonts/` (`fonts.css`, SIL OFL). Never load fonts from Google or another CDN – not
  on the website, the Studio, emails or apps. On-air outputs and graphics templates carry their own font files.
- Studio: body 15 px / 1.45, `h1` 24 px, `h2` 17 px, `h3` 13 px uppercase dim with .06em tracking. Website: body 14 px.
- Smallest text: aim for 12 px for anything people need to read; 11 px only for counts, badges and keyboard hints.
- Names on air: **first name Barlow Light Italic, SURNAME Barlow Bold Italic**, in capitals for surnames.
- Tables of numbers use `font-variant-numeric: tabular-nums`.

## 4. The 20° slant

The RFP shape. **Every slant is 20° from vertical**, on every screen and graphic.

- Horizontal offset = height × tan 20° = **height × 0.364** (30 px tall → 11 px; 40 px → 14.6 px).
- Buttons, tags, tabs on live screens, fields and boxes are **parallelograms**:
  `clip-path: polygon(var(--sl) 0, 100% 0, calc(100% - var(--sl)) 100%, 0 100%)`.
- Tall boxes (cards, panels) get **20° chamfered corners** instead of a full slant (top-left and bottom-right), so a
  tall card doesn't lean.
- On the website, `public/js/slant.js` measures every slanted element and sets `--sh` (height used, max 40 px) and
  `--sl` (= `--sh` × tan 20°), so the angle stays 20° at any size. Use it rather than fixed pixel offsets.
- Stay square: list rows, tab rows in the Studio, colour and file pickers, round icon buttons, avatars.
- Decorative: thin green slanted bars (hero, section headings `h2.sec::before`), split panels divided by a 20° line
  (match cards, team cards, player cards, two photos in a service card).

## 5. Components

- **Primary button**: green fill, dark text, Barlow 700, parallelogram. Secondary: `--panel2` fill, light text.
  Danger: red text. Small (`.sm`): smaller slant. Live-screen buttons: Saira 700 uppercase, big targets.
- **Fields**: dark fill (`#1b1b1b` on the website), no border except a 2 px bottom line that turns green on focus,
  slanted. Labels above in dim 13 px. Prefer **drop-downs** over typing wherever the choices are known
  (`pickOrType`: choices + "Something else…").
- **Cards**: `--panel` on `--bg`, 8 px radius (Studio) / 12 px (website), chamfered when tall. Section heading inside.
- **Tabs**: Studio form groups are chip tabs (`.ftabs`), the chosen one green. Live screens: slanted Saira uppercase tabs.
- **Status**: pills; live = red dot / red tag; on air = red outline, preview = green outline.
- **Match / team / player cards**: team colour panels split by 20°, logo watermark, short name in team colour,
  sport icon tags. Opening on hover (website) or first tap (phone).
- **Dialogs**: dark box, green top line, title in Saira green, plain-English body, actions right (Cancel, then the
  primary).
- **Empty states**: one sentence of what goes here + the button that adds it.

## 6. Layout

- Studio: side menu 232 px (groups in green uppercase), content max width by page; phones get an app bar on top and
  tabs at the bottom. Website: top bar 58 px, side menu 230 px, content grid.
- Graphics control and other live screens: a fixed 16:9 layout that scales to the window (layout ≥ 1920 × 1080),
  never scrolls on desktop; phones get one scrolling column with a sticky nav and the TAKE bar at the bottom.
- Spacing in steps of 2–4 px; 14 px between stacked fields, 20–34 px between sections.
- Every page works at **390 px wide** (phone) without sideways scrolling; wide tables scroll inside their box.

## 7. On-air graphics (CasparCG, OGraf, CG Motion)

- 1920 × 1080, transparent outside the shapes. Built-ins in `templates/rfp/` (rfx.js runtime), themes as sub-folders.
- Safe areas: keep text inside 90 % (title safe). Status strip / lower thirds bottom-left (strip: left 62, top 995,
  39 px tall); score bug bottom; full frames centred.
- Look: dark slabs (`#232323` or the competition colour), green accent boxes, white sub-bars, 20° slants, team colours
  on team panels, logo watermarks faded.
- **Motion**: in by clip-path wipes and slides along the 20° line (≈ 0.4–0.8 s, eased), parts staggered; updates
  change only what changed (counting numbers, slide-up text). **Out must be clean**: every element leaves the screen
  on STOP, nothing stays behind (checked by the out-frame audit); a 4 s safety net hides anything left.
- Data keys are lowercase with underscores (`teamA_name`, `player_fl`, `comp_color1`); text supports `<b> <i> <u>`
  and `<color=#hex>` tags only.

## 8. Accessibility (checked with axe-core on every page)

- Every field, drop-down and tick box has a name (a label, or `aria-label`); `shared/a11y.js` fills in missing ones
  from the placeholder, title, column header or "All …" first choice – but write a real label when you build.
- Keyboard: everything clickable is a `button` or `a`; focus is visible (green bars on buttons, green line on
  fields); scrolling tables can be focused.
- Tab rows use `role=tablist` / `role=tab` / `aria-selected`. One `h1` per page; headings don't skip levels.
- Links inside running text need more than colour to stand out (an underline); links in menus, buttons and cards don't.
- Touch targets at least 24 × 24 px (44 × 44 on phones where possible).
- Motion: respect `prefers-reduced-motion` on the website (slideshows and the hero video stand still).
- Pictures have `alt` text; decorative ones `alt=""`.

## 9. Writing on screen

- Buttons are verbs: "Save", "Take", "Send invite", "Stop renewing". Confirmations say what will happen and whether it
  can be undone.
- Errors say what to do: "Enter a valid email address", "Ask an Admin to add you to a production team".
- Help text is one line; longer help folds behind "?" (`RFPHelp`).

## 10. Where things live

| What | File |
|---|---|
| Studio styles | `public/css/app.css` |
| Website styles | `public/css/public.css`, `public/js/slant.js` |
| Fonts | `public/fonts/` (`fonts.css`) |
| Live screens | `public/live/css/app.css`, `public/live/css/gc.css` |
| Graphics | `templates/rfp/` (`lib/rfx.js`, `lib/fonts`) |
| Emails | `lib/mail.js` (layout) |
| PDFs | `lib/pdf.js`, `lib/callsheet.js`, `lib/invoices.js` |
| Accessibility helper | `shared/a11y.js` |
