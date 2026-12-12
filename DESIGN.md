# GATP Planner design system

References extracted by [Inspo](https://github.com/Nutlope/inspo), MIT.

## Builder.io reference

[Builder.io](https://builder.io), captured May 4, 2026. [Inspo design reference](https://inspomcp.dev/d/builder-io/DESIGN.md). The reference is a dark specimen for developer tools. Planner adapts its density and contrast to an accounting workspace.

- Near-black surfaces, monochrome text, muted borders, and a focused technical feel.
- Cyan accent `#2cf0f8`, with supporting cyan `#24defb`, blue `#107195`, muted neutral `#bdbebf`, and warm neutral `#ab795b`.
- Geist headings and controls, Poppins body, and a system monospace stack for technical values.
- Reference sizes of 56, 46, and 28 px for the headings describe the source specimen. Planner scales that hierarchy for a compact dashboard.
- Use a 4 px base, with 8, 12, 16, 24, and 32 px steps. Favor 6 px corners, with 8 px for enclosing panels. Keep content within 1440 px.

## Heroicons reference

[Heroicons](https://heroicons.com), captured May 18, 2026. [Inspo design reference](https://inspomcp.dev/d/heroicons-com/DESIGN.md). The light component playground uses legible labels, clear navigation, and consistent outline icons. Its reference colours are lavender `#9c7cf4`, blues `#64bcfc` and `#024c82`, and neutrals `#747c8c` and `#aab4c4`.

The reference uses Inter Variable at 36 px for the display heading, 16 px for body text, 14 px for captions, and 12 px for buttons. Its 24, 40, and 80 px spacing steps are sized for browsing icon specimens. Planner uses the same type family and a denser grid to keep client names, controls, and numeric columns easy to scan.

## Planner application

Built with the UI/UX Pro Max recommendation for an internal operations tool: an app shell with sidebar, filterable data table and detail panel; Swiss minimal style; dense layout; subtle motion; light workspace.

- **Sidebar:** black (`#0b0b0d`), collapsible to icons (Ctrl+B), a drawer under 900 px. Sections: Workspace (Overview, Clients, Service library, Automation catalog), Industries with live counts, Admin. The active item has a violet edge (`#a594ff`).
- **Workspace:** `#f5f5f7` canvas, white panels, `#e6e5eb` borders, minimal shadow. Text `#17161c` / `#5c5a66`.
- **Accent:** violet `#5b3df5` for primary actions, focus and selection only.
- **Status:** always text plus colour: green accepted, blue with the client, amber needs action, red lost or expired, grey neutral.
- **Charts:** horizontal bars with direct labels. Industry colours (`#2f9e5b`, `#3b82c4`, `#c08a1e`, `#7c5cd6`) and plan colours (Lite `#1a9a8a`, Plus `#6d4aff`, Premium `#d06a2a`) pass the colour-blind and contrast checks.
- **Type:** self-hosted Inter Variable, 14 px body, tabular numbers for counts, hours and fees. Heroicons outline icons.
- **Client workspace:** a five-step stepper (Setup → Documents → Internal timeline → Client proposal → Team handover) that shows Done / In progress, with the next action on every list and dashboard row.
- **Client proposal page:** keeps the approved GATP Client Plans look (black, charcoal cards, green `#8ddc8f`), styled separately under `.cp`.
