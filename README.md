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
├── templates/
│   ├── manifest.json           # Registry of available game templates
│   └── gift-box.html           # Standalone 16:9 Mystery Gift Box template
├── excel-templates/
│   ├── Bello_Mau_CauHoi_VI.csv # Starter question sheet (Vietnamese, Excel UTF-8 BOM)
│   └── Bello_Question_Template_EN.csv # Starter question sheet (English)
├── assets/img/                 # Bello SVG mascot & wordmark
├── CONTRIBUTING.md             # How to build and submit a new game template
└── LICENSE                     # MIT License
```

## Supported Question Types

Every Bello template supports 5 question types through a single data contract (`window.BELLO_GAME_DATA`):

| Excel Code | Type | JSON Code | Behavior on Stage |
| :-: | :--- | :--- | :--- |
| `1` | Multiple Choice | `mcq` | Flexible number of options (2 to 5+); supports single (`A`) or multi-select (`A, C`) |
| `2` | True / False | `tf` | Two large True / False buttons |
| `3` | Fill in the Blank | `fill` | Case-insensitive text check; multiple accepted answers separated by `/` |
| `4` | Open-ended / Essay | `open` | Teacher clicks **Show Sample Answer**, then awards or skips points on screen |
| `5` | Ordering | `order` | Auto-shuffles items on stage; students arrange them in the right sequence |

## Data Contract (`window.BELLO_GAME_DATA`)

Each standalone template in `templates/` contains the injection marker `/*__BELLO_DATA__*/`. Injecting a `window.BELLO_GAME_DATA` object produces a self-contained offline `.html` file:

```js
window.BELLO_GAME_DATA = {
  title: "General Knowledge Review - Grade 5",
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

## Quick Start

Double-click `templates/gift-box.html` in any modern browser to play the built-in demo offline.

## Contributing

We welcome new 16:9 classroom game templates, translations, and accessibility improvements. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Released under the [MIT License](LICENSE).
