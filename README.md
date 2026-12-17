# Bello - Open-Source Classroom Game Templates

<p align="center">
  <img src="assets/img/logo.svg" alt="Bello by T4VN" width="240" />
</p>

**Bello** is an open-source collection of **16:9 offline-ready HTML classroom games** and teacher-friendly spreadsheet templates built by **T4VN**.

**Live Studio:** <https://bello.t4vn.com>

Teachers write their questions once in Excel or Google Sheets and reuse the same bank across multiple interactive games - with zero AI prompting cost and zero Internet required in the classroom.

## Repository Contents

```text
Bello/
├── input/
│   ├── questions.csv           # Put your questions.xlsx or questions.csv here
│   └── config.json             # Optional game settings (title, lang, timer, teams, shuffle)
├── scripts/
│   └── generate.mjs            # Zero-dependency Node.js offline HTML generator (.xlsx & .csv)
├── generate.bat                # Windows one-click generator
├── generate.command            # macOS Finder double-click generator
├── generate.sh                 # macOS / Linux terminal generator
├── result/                     # Auto-generated offline games + index.html launcher (gitignored)
├── templates/
│   ├── manifest.json           # Registry of all 20 available game templates
│   └── *.html                  # 20 standalone 16:9 offline classroom game templates
├── excel-templates/
│   ├── Bello_Mau_CauHoi_VI.csv # Starter question sheet (Vietnamese, Excel UTF-8 BOM)
│   └── Bello_Question_Template_EN.csv # Starter question sheet (English)
├── assets/img/                 # Bello SVG mascot & wordmark
├── CONTRIBUTING.md             # How to build and submit a new game template
└── LICENSE                     # MIT License
```

## Supported Question Types

Every Bello template supports 4 auto-graded question types (plus optional **Image** & **Audio** media columns) through a single data contract (`window.BELLO_GAME_DATA`):

| Excel Code | Type | JSON Code | Behavior on Stage |
| :-: | :--- | :--- | :--- |
| `1` | Multiple Choice | `mcq` | Flexible number of options (2 to 5+); supports single (`A`) or multi-select (`A, C`) |
| `2` | True / False | `tf` | Two large True / False buttons |
| `3` | Fill in the Blank | `fill` | Case-insensitive text check; multiple accepted answers separated by `/` |
| `5` | Ordering | `order` | Auto-shuffles items on stage; students arrange them in the right sequence |

Optional columns `11` (`Image`) and `12` (`Audio`) accept HTTPS URLs, Google Drive share links, or local `media/...` paths (place local files under `input/media/` and `generate.mjs` copies them to `result/media/`).

## Data Contract (`window.BELLO_GAME_DATA`)

Each standalone template in `templates/` contains the injection marker `/*__BELLO_DATA__*/`. Injecting a `window.BELLO_GAME_DATA` object produces a self-contained offline `.html` file:

```js
window.BELLO_GAME_DATA = {
  title: "General Knowledge Review",
  lang: "en", // "vi" | "en"
  seconds: 30,
  teams: 2,
  questions: [
    {
      type: "mcq",
      question: "Which planet is known as the Red Planet?",
      options: ["Venus", "Mars", "Jupiter"],
      answer: "B",
      explanation: "Iron oxide on the surface gives Mars its reddish color.",
      level: "Warm-up",
      points: 10
    }
  ]
};
```

## Quick Start - Generate Offline Games from Excel / CSV

No `npm install` or external packages required (only [Node.js 18+](https://nodejs.org/)).

1. **Prepare your questions:** Put your Excel file at `input/questions.xlsx` (or edit `input/questions.csv` using the column layout in `excel-templates/`). Optionally customize title, language, timer, teams, or shuffle flags in `input/config.json`.
2. **Run the generator:**
   - **Windows:** Double-click `generate.bat` (or run `generate.bat` in terminal).
   - **macOS:** Double-click `generate.command` (or run `bash generate.sh`).
   - **Linux:** Run `bash generate.sh` (or `chmod +x generate.sh && ./generate.sh`).
   - **Custom CLI options:**
     ```bash
     node scripts/generate.mjs input/questions.xlsx --title="Science Review" --lang=en --seconds=30 --teams=2 --shuffle-questions --shuffle-options
     ```
3. **Play offline:** Open `result/index.html` in any browser to launch any of the generated 16:9 classroom games, or copy any standalone `result/*.html` file onto a USB drive.

You can also double-click any raw file in `templates/` to preview its built-in demo directly.

## Contributing

We welcome new 16:9 classroom game templates, translations, and accessibility improvements. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Released under the [MIT License](LICENSE).
