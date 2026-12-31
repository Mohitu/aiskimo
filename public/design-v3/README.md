# AIskimo homepage design files

- `homepage.html`: the working homepage, desktop and mobile in one responsive page. Open it in a browser.
- `safety-report.html`: the full safety report page for Botpress, desktop and mobile. Its extra styles are in `safety-report.css`.
- `components.html`: component sheet (tiles, score badge, coverage bar, findings, chips, status labels).
- `styles.css`, `script.js`: all styles, and the modal, search and type filter. No libraries.
- `assets/`: logo.
- `images/`: PNG mockups at 2x.
- `canvas-source/`: the artboards from the Claude Design file. They only display inside Claude Design.

The fonts are Geist and Geist Mono, loaded from Google Fonts.

## Tool type colours

Main is for dots and score rings. Tiles and tags use Mid or Pale with dark text.

| Type | Main | Mid | Pale |
| --- | --- | --- | --- |
| Models and platforms | #12265C | #CFDBFA | #E9EFFD |
| Coding tools | #2F6BE8 | #CFE0FF | #EBF2FF |
| Agents | #6A4FEA | #DFD8FF | #F1EEFF |
| MCP servers | #087F8C | #BDEEF0 | #E3F8F9 |
| Security tools | #D42F6B | #FFD3E1 | #FFEDF3 |
| Voice and image | #5CC9F8 | #CDEFFF | #E8F7FF |
| Search and data | #4ADBB8 | #C9F6E9 | #E6FBF5 |
| Productivity | #9DB4FF | #E0E7FF | #F0F3FF |

## Before going live

- The form does not send yet. Connect it in `script.js`.
- The header search and most page links are placeholders.
- Tool data is a sample from 31 Dec 2026. Full check details are included for 12 tools.
