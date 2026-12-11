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

The staff workspace uses white panels on a near-white canvas and a charcoal-blue sidebar. Use soft borders and minimal shadow. Apply lavender to brand details and the active sidebar item, and teal to primary actions and form focus.

| Role | Colour |
| ---- | ------ |
| Workspace | `#f6f8fb` |
| Panels and top bar | `#ffffff` |
| Sidebar | `#182437` |
| Sidebar active | `#33294b` |
| Border | `#dce4ee` |
| Primary text | `#17243a` |
| Secondary text | `#4e6075` |
| Primary action and focus | `#086782` |
| Sidebar focus | `#d3c6ff` |
| Brand tile | `#ede8ff` |

- Use self-hosted Inter Variable, with a 21–27 px page title, 15 px section headings, and 13 px body text. Use tabular numerals for counts and hours. Keep buttons compact on desktop and use larger targets for touch navigation.
- Use the GATP ledger mark at 34 px in the sidebar and 38 px on sign-in. The favicon uses the same mark. Navigation, search, and actions use Heroicons outline icons, typically 17 px with adjacent visible labels.
- The sidebar contains Clients, Automation catalog, and role-based Settings. The mobile menu sits below the top bar and supports Escape. Active routes have a visible edge and an accessible current-page state.
- Keep dashboard totals, proposal status, and the searchable client table in separate panels. Cyan indicates actions and focus. Status badges use text alongside semantic color.
- The client proposal is a standalone page. Staff navigation belongs in Planner.
