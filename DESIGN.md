# GATP Planner design system

Reference: [Builder.io](https://builder.io), captured May 4, 2026. [Inspo design reference](https://inspomcp.dev/d/builder-io/DESIGN.md), extracted by [Inspo](https://github.com/Nutlope/inspo), MIT. The reference is a dark specimen for developer tools. Planner adapts its typography, density, and contrast to an accounting workspace.

## Reference

- Near-black surfaces, monochrome text, muted borders, and a focused technical feel.
- Cyan accent `#2cf0f8`, with supporting cyan `#24defb`, blue `#107195`, muted neutral `#bdbebf`, and warm neutral `#ab795b`.
- Geist headings and controls, Poppins body, and a system monospace stack for technical values.
- Reference sizes of 56, 46, and 28 px for the headings describe the source specimen. Planner scales that hierarchy for a compact dashboard.
- Use a 4 px base, with 8, 12, 16, 24, and 32 px steps. Favor 6 px corners, with 8 px for enclosing panels. Keep content within 1440 px.

## Planner application

| Role | Colour |
| ---- | ------ |
| Workspace | `#090c10` |
| Sidebar | `#0d1117` |
| Panel | `#111720` |
| Border | `#263241` |
| Primary text | `#edf4fa` |
| Secondary text | `#9cabbc` |
| Primary action and focus | `#2cf0f8` |

- Use the persistent sidebar for Client workspace, Automation catalog, and role-based Settings. On mobile it becomes an in-flow menu. The active route has a cyan edge as well as color.
- Use Geist at 30–36 px for the workspace title and 16–18 px for panel headings. Use Poppins at 13–14 px for dense controls and supporting text. Use tabular numerals for counts and hours.
- Use cyan for the next action and selected navigation. Use green, amber, and red for workflow states, accompanied by text.
- Lead with live workload and proposal information. Keep filters beside the client table and use horizontal scrolling for wide tables on small screens.
- Keep the client proposal separate from the staff workspace. A proposal link opens the plan picker directly without navigation into Planner.
