# Contributing to Bello

Thank you for helping make classroom learning more fun and accessible for teachers!

## How to Add a New Game Template

1. Fork this repository and create a feature branch (`feature/your-game-name`).
2. Add your standalone template under `templates/<game-id>.html`.
3. Follow the Bello template checklist:
   - **Single-file offline ready:** No external JS/CSS/MP3 dependencies. Synthesize sounds with Web Audio API and use SVG/CSS for graphics.
   - **16:9 classroom TV layout:** Large readable typography and touch-friendly buttons.
   - **Data injection marker:** Include `/*__BELLO_DATA__*/` and read `window.BELLO_GAME_DATA` with a working default demo fallback.
   - **Bilingual stage labels:** Support `lang: "vi"` and `lang: "en"`.
   - **All 5 question types:** Handle `mcq`, `tf`, `fill`, `open`, and `order`.
4. Register your template in `templates/manifest.json`.
5. Test by opening the `.html` file directly in a browser with Internet disconnected, then open a Pull Request.
