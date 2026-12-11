# GATP Planner design system

Reference: [Builder.io](https://builder.io), captured May 4, 2026. [Inspo design reference](https://inspomcp.dev/d/builder-io/DESIGN.md), extracted by [Inspo](https://github.com/Nutlope/inspo), MIT. The reference is a dark specimen for developer tools. Planner adapts its typography, density, and contrast to an accounting workspace.

## Reference

- Near-black surfaces, monochrome text, muted borders, and a focused technical feel.
- Cyan accent `#2cf0f8`, with supporting cyan `#24defb`, blue `#107195`, muted neutral `#bdbebf`, and warm neutral `#ab795b`.
- Geist headings and controls, Poppins body, and a system monospace stack for technical values.
- Reference sizes of 56, 46, and 28 px for the headings describe the source specimen. Planner scales that hierarchy for a compact dashboard.
- Use a 4 px base, with 8, 12, 16, 24, and 32 px steps. Favor 6 px corners, with 8 px for enclosing panels. Keep content within 1440 px.

## Planner application

The staff workspace uses a light finance dashboard with a charcoal-blue sidebar. The Builder reference supplies the compact spacing and restrained cyan family. UI UX Pro Max's light finance dashboard guidance supplies the app shell, compact table, and IBM Plex Sans typography. Use white panels over a near-white canvas with soft borders and minimal shadow.

| Role | Colour |
| ---- | ------ |
| Workspace | `#f6f8fb` |
| Panels and top bar | `#ffffff` |
| Sidebar | `#182437` |
| Sidebar active | `#243d53` |
| Border | `#dce4ee` |
| Primary text | `#17243a` |
| Secondary text | `#4e6075` |
| Primary action and focus | `#086782` |
| Sidebar focus | `#83d2eb` |

- Use IBM Plex Sans throughout, with a 21–28 px page title, 15 px section headings, and 13 px body text. Use tabular numerals for counts and hours. Keep buttons compact on desktop and use larger targets for touch navigation.
- The sidebar contains Clients, Automation catalog, and role-based Settings. The mobile menu sits below the top bar and supports Escape. Active routes have a visible edge and an accessible current-page state.
- Keep dashboard totals, proposal status, and the searchable client table in separate panels. Cyan indicates actions and focus. Status badges use text alongside semantic color.
- The client proposal is a standalone page. Staff navigation belongs in Planner.
