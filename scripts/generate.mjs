#!/usr/bin/env node
/**
 * Bello Offline Game Generator (Zero-dependency, cross-platform: Windows / macOS / Linux)
 * Reads an Excel (.xlsx) or CSV (.csv) question file from input/ and injects it
 * into every standalone 16:9 HTML game template in templates/, outputting to result/.
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const INPUT_DIR = path.join(ROOT_DIR, 'input');
const TEMPLATES_DIR = path.join(ROOT_DIR, 'templates');
const RESULT_DIR = path.join(ROOT_DIR, 'result');

// --- XML & Minimal Zero-Dependency XLSX Reader ---

function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function readZipEntries(buffer) {
  // Locate End of Central Directory (EOCD) signature 0x06054b50
  let eocdOffset = -1;
  const minOffset = Math.max(0, buffer.length - 65557);
  for (let i = buffer.length - 22; i >= minOffset; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Invalid .xlsx file (ZIP End of Central Directory not found).');
  }

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const cdOffset = buffer.readUInt32LE(eocdOffset + 16);
  const entries = new Map();

  let offset = cdOffset;
  for (let i = 0; i < totalEntries; i++) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) break;
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const nameLen = buffer.readUInt16LE(offset + 28);
    const extraLen = buffer.readUInt16LE(offset + 30);
    const commentLen = buffer.readUInt16LE(offset + 32);
    const localHeaderOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer.toString('utf8', offset + 46, offset + 46 + nameLen);
    offset += 46 + nameLen + extraLen + commentLen;

    entries.set(name, { method, compressedSize, localHeaderOffset });
  }

  function extractText(entryName) {
    const info = entries.get(entryName);
    if (!info) return null;
    const lh = info.localHeaderOffset;
    if (buffer.readUInt32LE(lh) !== 0x04034b50) return null;
    const nameLen = buffer.readUInt16LE(lh + 26);
    const extraLen = buffer.readUInt16LE(lh + 28);
    const dataStart = lh + 30 + nameLen + extraLen;
    const compressed = buffer.subarray(dataStart, dataStart + info.compressedSize);
    if (info.method === 0) return compressed.toString('utf8');
    if (info.method === 8) return zlib.inflateRawSync(compressed).toString('utf8');
    throw new Error(`Unsupported ZIP compression method ${info.method} in ${entryName}.`);
  }

  return { entries, extractText };
}

function colLettersToIndex(letters) {
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return idx - 1;
}

function parseSharedStrings(xml) {
  if (!xml) return [];
  const strings = [];
  const siRegex = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let siMatch;
  while ((siMatch = siRegex.exec(xml)) !== null) {
    const siBody = siMatch[1];
    let text = '';
    const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
    let tMatch;
    while ((tMatch = tRegex.exec(siBody)) !== null) {
      text += decodeXmlEntities(tMatch[1]);
    }
    strings.push(text);
  }
  return strings;
}

function parseXlsxBuffer(buffer) {
  const zip = readZipEntries(buffer);
  const sharedStrings = parseSharedStrings(zip.extractText('xl/sharedStrings.xml'));

  // Prefer sheet1.xml, or fall back to first worksheet entry
  let sheetXml = zip.extractText('xl/worksheets/sheet1.xml');
  if (!sheetXml) {
    const firstSheetKey = [...zip.entries.keys()]
      .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
      .sort()[0];
    if (firstSheetKey) sheetXml = zip.extractText(firstSheetKey);
  }
  if (!sheetXml) {
    throw new Error('Could not find worksheet data inside .xlsx file.');
  }

  const rows = [];
  const rowRegex = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  let rowMatch;
  while ((rowMatch = rowRegex.exec(sheetXml)) !== null) {
    const rowBody = rowMatch[1];
    const row = [];
    const cellRegex = /<c\b([^>]*)>([\s\S]*?)<\/c>/g;
    let cellMatch;
    let fallbackCol = 0;

    while ((cellMatch = cellRegex.exec(rowBody)) !== null) {
      const attrs = cellMatch[1];
      const body = cellMatch[2];
      const refMatch = /\br="([A-Z]+)\d+"/.exec(attrs);
      const colIdx = refMatch ? colLettersToIndex(refMatch[1]) : fallbackCol;
      fallbackCol = colIdx + 1;

      const typeMatch = /\bt="([^"]+)"/.exec(attrs);
      const cellType = typeMatch ? typeMatch[1] : '';

      let value = '';
      if (cellType === 'inlineStr') {
        const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
        let tMatch;
        while ((tMatch = tRegex.exec(body)) !== null) {
          value += decodeXmlEntities(tMatch[1]);
        }
      } else {
        const vMatch = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body);
        const raw = vMatch ? vMatch[1] : '';
        if (cellType === 's') {
          value = sharedStrings[Number(raw)] ?? '';
        } else if (cellType === 'b') {
          value = raw === '1' ? 'TRUE' : 'FALSE';
        } else {
          value = decodeXmlEntities(raw);
        }
      }

      while (row.length < colIdx) row.push('');
      row[colIdx] = String(value).trim();
    }

    if (row.some((cell) => cell !== '')) {
      rows.push(row);
    }
  }

  return rows;
}

// --- RFC-4180 CSV Reader (identical to Bello Studio) ---

function parseCsv(text) {
  const clean = text.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field.trim());
        field = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(field.trim());
        rows.push(row);
        row = [];
        field = '';
        i++;
      } else if (ch === '\n') {
        row.push(field.trim());
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell !== ''));
}

// --- Question Normalization (matches Bello Studio 100%) ---

function normalizeType(rawType, question, options, answer) {
  const t = String(rawType || '').toLowerCase().trim();
  if (t === '1') return 'mcq';
  if (t === '2') return 'tf';
  if (t === '3') return 'fill';
  if (t === '4') return null;
  if (t === '5') return 'order';

  if (t.includes('đúng') || t.includes('sai') || t.includes('true') || t.includes('false') || t === 'tf') return 'tf';
  if (t.includes('điền') || t.includes('fill')) return 'fill';
  if (t.includes('tự luận') || t.includes('mở') || t.includes('open') || t.includes('essay')) return null;
  if (t.includes('sắp xếp') || t.includes('order')) return 'order';
  if (t.includes('trắc nghiệm') || t.includes('multiple') || t === 'mcq') return 'mcq';

  const ansLower = (answer || '').toLowerCase().trim();
  if (options.length >= 2) return 'mcq';
  if (['đúng', 'sai', 'true', 'false', 'đ', 's'].includes(ansLower)) return 'tf';
  return 'fill';
}

function detectColumnMap(headerRow) {
  if (!Array.isArray(headerRow) || !headerRow.length) return null;
  const map = { type: -1, question: -1, optionsCol: -1, optionCols: [], answer: -1, explanation: -1, image: -1, audio: -1 };
  headerRow.forEach((raw, idx) => {
    const h = String(raw ?? '').trim().toLowerCase();
    if (!h) return;
    if (map.type < 0 && (h.includes('loại') || h.includes('loai') || h.startsWith('type'))) {
      map.type = idx;
    } else if (map.question < 0 && (h.includes('câu hỏi') || h.includes('cau hoi') || h.includes('nội dung') || h.includes('question'))) {
      map.question = idx;
    } else if (map.optionsCol < 0 && (h.includes('lựa chọn') || h.includes('lua chon') || h === 'options' || h === 'choices')) {
      map.optionsCol = idx;
    } else if (map.answer < 0 && (h.includes('đáp án') || h.includes('dap an') || h.includes('answer'))) {
      map.answer = idx;
    } else if (map.explanation < 0 && (h.includes('gợi ý') || h.includes('goi y') || h.includes('giải thích') || h.includes('giai thich') || h.includes('hint') || h.includes('explain'))) {
      map.explanation = idx;
    } else if (map.image < 0 && (h.includes('hình ảnh') || h.includes('hinh anh') || h.includes('ảnh') || h.includes('image') || h.includes('img'))) {
      map.image = idx;
    } else if (map.audio < 0 && (h.includes('âm thanh') || h.includes('am thanh') || h.includes('audio') || h.includes('sound') || h.includes('mp3'))) {
      map.audio = idx;
    } else if (/^[a-h](?:\s|\(|:|\.|$)/i.test(h) || /^(?:opt|option|đáp án|lựa chọn)\s*[a-h]\b/i.test(h)) {
      map.optionCols.push(idx);
    }
  });
  return map.question >= 0 ? map : null;
}

function rowsToQuestions(rows) {
  if (rows.length < 2) return [];
  const colMap = detectColumnMap(rows[0]);
  const list = [];
  for (const r of rows.slice(1)) {
    const rawType = colMap ? (colMap.type >= 0 ? r[colMap.type] ?? '' : '') : (r[1] ?? '');
    const question = String((colMap ? r[colMap.question] : r[2]) ?? '').trim();
    if (!question) continue;

    let options = [];
    if (colMap && colMap.optionCols.length > 0) {
      options = colMap.optionCols
        .slice(0, 8)
        .map((ci) => String(r[ci] ?? '').trim())
        .filter((x) => x !== '');
    } else if (colMap && colMap.optionsCol >= 0) {
      options = String(r[colMap.optionsCol] ?? '')
        .split(/\r?\n|\|/)
        .map((x) => x.trim())
        .filter((x) => x !== '')
        .slice(0, 8);
    } else if (!colMap) {
      options = [r[3], r[4], r[5], r[6], r[7]]
        .map((x) => String(x ?? '').trim())
        .filter((x) => x !== '');
    }

    const answer = String((colMap ? (colMap.answer >= 0 ? r[colMap.answer] : '') : r[8]) ?? '').trim();
    const explanation = String((colMap ? (colMap.explanation >= 0 ? r[colMap.explanation] : '') : r[9]) ?? '').trim();
    const image = String((colMap ? (colMap.image >= 0 ? r[colMap.image] : '') : r[10]) ?? '').trim();
    const audio = String((colMap ? (colMap.audio >= 0 ? r[colMap.audio] : '') : r[11]) ?? '').trim();
    const type = normalizeType(rawType, question, options, answer);
    if (!type) continue;

    list.push({
      type,
      question,
      options,
      answer: type === 'order' && !answer ? options.map((_, i) => String.fromCharCode(65 + i)).join(', ') : answer,
      explanation,
      image,
      audio,
      points: 10
    });
  }
  return list;
}

// --- CLI Args & Config ---

function parseArgs(argv) {
  const args = { positional: [] };
  for (const token of argv) {
    if (token.startsWith('--')) {
      const eq = token.indexOf('=');
      if (eq >= 0) {
        args[token.slice(2, eq)] = token.slice(eq + 1);
      } else {
        args[token.slice(2)] = true;
      }
    } else {
      args.positional.push(token);
    }
  }
  return args;
}

function resolveInputFile(positionalPath) {
  if (positionalPath) {
    const abs = path.resolve(process.cwd(), positionalPath);
    if (!fs.existsSync(abs)) {
      throw new Error(`Input file not found: ${abs}`);
    }
    return abs;
  }

  const preferred = [
    path.join(INPUT_DIR, 'questions.xlsx'),
    path.join(INPUT_DIR, 'questions.csv')
  ];
  for (const p of preferred) {
    if (fs.existsSync(p)) return p;
  }

  if (fs.existsSync(INPUT_DIR)) {
    const found = fs
      .readdirSync(INPUT_DIR)
      .filter((f) => /\.(xlsx|csv)$/i.test(f) && !f.startsWith('~$'))
      .sort()[0];
    if (found) return path.join(INPUT_DIR, found);
  }

  throw new Error(
    `No .xlsx or .csv file found in ${INPUT_DIR}.\n` +
      'Place your question file at input/questions.xlsx (or input/questions.csv) and run again.'
  );
}

function loadConfig() {
  const cfgPath = path.join(INPUT_DIR, 'config.json');
  const defaults = {
    title: '',
    lang: 'vi',
    seconds: 30,
    teams: 2,
    shuffleQuestions: false,
    shuffleOptions: false,
    puzzleImage: ''
  };
  if (!fs.existsSync(cfgPath)) return defaults;
  try {
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    return { ...defaults, ...parsed };
  } catch (err) {
    console.warn(`[warn] Could not parse input/config.json (${err.message}). Using defaults.`);
    return defaults;
  }
}

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildLauncherHtml({ title, lang, questionCount, sourceFile, games }) {
  const isEn = lang === 'en';
  const cardsHtml = games
    .map(
      (g) => `
      <a class="card" href="./${escapeHtml(g.file)}" target="_blank" rel="noopener">
        <div class="card-badge">${escapeHtml(g.category || 'game')}</div>
        <h2>${escapeHtml(g.displayName)}</h2>
        <p>${escapeHtml(g.description)}</p>
        <span class="card-cta">${isEn ? 'Open Game ->' : 'Mở trò chơi ->'}</span>
      </a>`
    )
    .join('\n');

  return `<!DOCTYPE html>
<html lang="${isEn ? 'en' : 'vi'}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)} - Bello Offline Games</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: 'Be Vietnam Pro', 'Segoe UI', system-ui, -apple-system, sans-serif;
      background: #fffdf7;
      color: #1e293b;
      padding: 32px 20px 56px;
    }
    .wrap { max-width: 1120px; margin: 0 auto; }
    header {
      background: linear-gradient(135deg, #2563eb 0%, #4f46e5 100%);
      color: #fff;
      border-radius: 24px;
      padding: 28px 32px;
      margin-bottom: 28px;
      box-shadow: 0 12px 28px rgba(37, 99, 235, 0.22);
    }
    header h1 { margin: 0 0 8px; font-size: clamp(1.5rem, 3vw, 2.2rem); }
    .meta { display: flex; flex-wrap: wrap; gap: 10px; font-size: 0.92rem; opacity: 0.95; }
    .pill {
      background: rgba(255, 255, 255, 0.18);
      padding: 4px 12px;
      border-radius: 999px;
      font-weight: 700;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
      gap: 18px;
    }
    .card {
      display: flex;
      flex-direction: column;
      background: #fff;
      border: 1.5px solid #e2e8f0;
      border-radius: 18px;
      padding: 20px;
      text-decoration: none;
      color: inherit;
      box-shadow: 0 4px 14px rgba(15, 23, 42, 0.05);
      transition: transform 0.16s ease, border-color 0.16s ease, box-shadow 0.16s ease;
    }
    .card:hover {
      transform: translateY(-3px);
      border-color: #2563eb;
      box-shadow: 0 10px 24px rgba(37, 99, 235, 0.14);
    }
    .card-badge {
      align-self: flex-start;
      font-size: 0.72rem;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      padding: 3px 10px;
      border-radius: 999px;
      background: #fff7d6;
      color: #92400e;
      margin-bottom: 10px;
    }
    .card h2 { margin: 0 0 8px; font-size: 1.15rem; color: #0f172a; }
    .card p { margin: 0 0 16px; font-size: 0.9rem; color: #475569; line-height: 1.5; flex: 1; }
    .card-cta { font-weight: 800; font-size: 0.9rem; color: #2563eb; }
    footer { text-align: center; margin-top: 36px; font-size: 0.85rem; color: #64748b; }
    footer a { color: #2563eb; font-weight: 700; text-decoration: none; }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <h1>${escapeHtml(title)}</h1>
      <div class="meta">
        <span class="pill">${questionCount} ${isEn ? 'questions' : 'câu hỏi'}</span>
        <span class="pill">${games.length} ${isEn ? 'offline games ready' : 'trò chơi offline sẵn sàng'}</span>
        <span class="pill">${escapeHtml(sourceFile)}</span>
      </div>
    </header>
    <main class="grid">
${cardsHtml}
    </main>
    <footer>
      Generated by <strong>Bello by T4VN</strong> - <a href="https://bello.t4vn.com" target="_blank" rel="noopener">bello.t4vn.com</a>
    </footer>
  </div>
</body>
</html>`;
}

// --- Main Entrypoint ---

function main() {
  const cli = parseArgs(process.argv.slice(2));
  const config = loadConfig();
  const inputFile = resolveInputFile(cli.positional[0]);
  const ext = path.extname(inputFile).toLowerCase();

  let rows;
  if (ext === '.xlsx') {
    rows = parseXlsxBuffer(fs.readFileSync(inputFile));
  } else if (ext === '.csv') {
    rows = parseCsv(fs.readFileSync(inputFile, 'utf8'));
  } else {
    throw new Error(`Unsupported file extension "${ext}". Please use .xlsx or .csv.`);
  }

  const questions = rowsToQuestions(rows);
  if (questions.length === 0) {
    throw new Error(`No valid questions found in ${inputFile}. Check column layout against excel-templates/.`);
  }

  const lang = cli.lang === 'en' || config.lang === 'en' ? 'en' : 'vi';
  const defaultTitle = path.basename(inputFile, ext).replace(/[_-]+/g, ' ');
  const title = String(cli.title || config.title || defaultTitle || 'Bello Classroom Game').trim();
  const seconds = Math.max(5, Number(cli.seconds || config.seconds) || 30);
  const teams = Math.max(1, Math.min(8, Number(cli.teams || config.teams) || 2));
  const shuffleQuestions = Boolean(cli['shuffle-questions'] ?? config.shuffleQuestions);
  const shuffleOptions = Boolean(cli['shuffle-options'] ?? config.shuffleOptions);
  const puzzleImage = String(cli['puzzle-image'] || config.puzzleImage || '').trim();

  // Read manifest.json for friendly names/descriptions
  const manifestMap = new Map();
  const manifestPath = path.join(TEMPLATES_DIR, 'manifest.json');
  if (fs.existsSync(manifestPath)) {
    try {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      for (const item of manifest.templates || []) {
        if (item.file) manifestMap.set(item.file, item);
      }
    } catch {}
  }

  const templateFiles = fs
    .readdirSync(TEMPLATES_DIR)
    .filter((f) => f.toLowerCase().endsWith('.html'))
    .sort();

  fs.mkdirSync(RESULT_DIR, { recursive: true });

  // Copy optional local media/ folder from input/media -> result/media for 100% offline image/audio playback
  const inputMediaDir = path.join(INPUT_DIR, 'media');
  if (fs.existsSync(inputMediaDir)) {
    fs.cpSync(inputMediaDir, path.join(RESULT_DIR, 'media'), { recursive: true });
  }

  const generated = [];
  for (const file of templateFiles) {
    const tplPath = path.join(TEMPLATES_DIR, file);
    const tplHtml = fs.readFileSync(tplPath, 'utf8');
    if (!tplHtml.includes('/*__BELLO_DATA__*/')) {
      continue;
    }

    const payload = {
      title,
      lang,
      seconds,
      teams,
      shuffleQuestions,
      shuffleOptions,
      puzzleImage: file === 'puzzle-reveal.html' ? puzzleImage : '',
      questions
    };

    const safeJson = JSON.stringify(payload).replace(/<\/script>/gi, '<\\/script>');
    const outHtml = tplHtml.replace('/*__BELLO_DATA__*/', `window.BELLO_GAME_DATA = ${safeJson};`);
    fs.writeFileSync(path.join(RESULT_DIR, file), outHtml, 'utf8');

    const meta = manifestMap.get(file);
    generated.push({
      file,
      category: meta?.category || 'gameshow',
      displayName: meta?.name?.[lang] || meta?.name?.en || file.replace(/\.html$/i, ''),
      description: meta?.description?.[lang] || meta?.description?.en || ''
    });
  }

  // Generate offline launcher index.html inside result/
  const launcherHtml = buildLauncherHtml({
    title,
    lang,
    questionCount: questions.length,
    sourceFile: path.relative(ROOT_DIR, inputFile).replace(/\\/g, '/'),
    games: generated
  });
  fs.writeFileSync(path.join(RESULT_DIR, 'index.html'), launcherHtml, 'utf8');

  console.log('');
  console.log('===============================================');
  console.log('  Bello Offline Game Generator - Done!');
  console.log('===============================================');
  console.log(`  Input     : ${path.relative(ROOT_DIR, inputFile)}`);
  console.log(`  Title     : ${title}`);
  console.log(`  Questions : ${questions.length}`);
  console.log(`  Templates : ${generated.length} HTML games generated`);
  console.log(`  Output    : result/index.html`);
  console.log('===============================================');
  console.log('');
}

try {
  main();
} catch (err) {
  console.error(`\n[Bello Generator Error] ${err.message}\n`);
  process.exit(1);
}
