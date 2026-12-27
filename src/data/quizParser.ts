export interface ParsedQuizInput {
  question: string;
  options: [string, string, string, string];
  correctIndex: 0 | 1 | 2 | 3;
  category: string;
  explanation: string;
}

export interface QuizImportParseResult {
  valid: ParsedQuizInput[];
  duplicates: string[];
  invalid: string[];
}

export function normalizeQuestionKey(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[\s।?!.,;:'"“”‘’()[\]{}\-_—–/\\]+/g, ' ')
    .trim();
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function parseAnswerIndex(raw: unknown): 0 | 1 | 2 | 3 | null {
  if (typeof raw === 'number' && Number.isInteger(raw)) {
    if (raw >= 0 && raw <= 3) return raw as 0 | 1 | 2 | 3;
    return null;
  }
  const s = String(raw ?? '').trim().toUpperCase();
  if (s === 'A' || s === 'ক' || s === '0') return 0;
  if (s === 'B' || s === 'খ' || s === '1') return 1;
  if (s === 'C' || s === 'গ' || s === '2') return 2;
  if (s === 'D' || s === 'ঘ' || s === '3') return 3;
  return null;
}

function validateAndPush(
  raw: {
    question: string;
    options: string[];
    answer: unknown;
    category: string;
    explanation?: string;
    rowLabel: string;
  },
  seenKeys: Set<string>,
  result: QuizImportParseResult
): void {
  const question = raw.question.trim().slice(0, 300);
  const category = (raw.category.trim() || 'সাধারণ জ্ঞান').slice(0, 60);
  const explanation = (raw.explanation || '').trim().slice(0, 300);
  const options = raw.options.map((o) => String(o ?? '').trim());

  if (question.length < 3) {
    result.invalid.push(`${raw.rowLabel}: প্রশ্ন ফাঁকা বা খুব ছোট।`);
    return;
  }
  if (options.length !== 4 || options.some((o) => o.length === 0)) {
    result.invalid.push(`${raw.rowLabel} (${question.slice(0, 35)}): ৪টি পূর্ণ অপশন আবশ্যক।`);
    return;
  }
  const optSet = new Set(options.map((o) => o.toLowerCase()));
  if (optSet.size < 4) {
    result.invalid.push(`${raw.rowLabel} (${question.slice(0, 35)}): একই অপশন পুনরাবৃত্তি হয়েছে।`);
    return;
  }
  const correctIndex = parseAnswerIndex(raw.answer);
  if (correctIndex === null) {
    result.invalid.push(`${raw.rowLabel} (${question.slice(0, 35)}): সঠিক উত্তর A/B/C/D (বা 0-3) নয়।`);
    return;
  }

  const key = normalizeQuestionKey(question);
  if (!key || seenKeys.has(key)) {
    result.duplicates.push(`${raw.rowLabel}: ${question.slice(0, 55)}`);
    return;
  }
  seenKeys.add(key);

  result.valid.push({
    question,
    options: [options[0], options[1], options[2], options[3]],
    correctIndex,
    category,
    explanation,
  });
}

export function parseQuizCsv(
  csvText: string,
  existingQuestions: string[] = []
): QuizImportParseResult {
  const result: QuizImportParseResult = { valid: [], duplicates: [], invalid: [] };
  const seenKeys = new Set(existingQuestions.map(normalizeQuestionKey).filter(Boolean));

  const lines = csvText
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return result;

  let startIdx = 0;
  let colMap = { q: 0, a: 1, b: 2, c: 3, d: 4, ans: 5, cat: 6, exp: 7 };

  const headerCols = splitCsvLine(lines[0]).map((h) => h.toLowerCase().trim());
  const looksLikeHeader = headerCols.some((h) => ['question', 'প্রশ্ন', 'answer', 'সঠিক উত্তর'].includes(h));
  if (looksLikeHeader) {
    startIdx = 1;
    const find = (names: string[], fallback: number) => {
      const idx = headerCols.findIndex((h) => names.includes(h));
      return idx >= 0 ? idx : fallback;
    };
    colMap = {
      q: find(['question', 'প্রশ্ন'], 0),
      a: find(['a', 'opt1', 'option1', 'ক'], 1),
      b: find(['b', 'opt2', 'option2', 'খ'], 2),
      c: find(['c', 'opt3', 'option3', 'গ'], 3),
      d: find(['d', 'opt4', 'option4', 'ঘ'], 4),
      ans: find(['answer', 'correct', 'correctindex', 'correct_index', 'সঠিক উত্তর'], 5),
      cat: find(['category', 'subject', 'topic', 'বিষয়', 'ক্যাটাগরি'], 6),
      exp: find(['explanation', 'ব্যাখ্যা'], 7),
    };
  }

  for (let i = startIdx; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    validateAndPush(
      {
        question: cols[colMap.q] || '',
        options: [
          cols[colMap.a] || '',
          cols[colMap.b] || '',
          cols[colMap.c] || '',
          cols[colMap.d] || '',
        ],
        answer: cols[colMap.ans] ?? '',
        category: cols[colMap.cat] || 'সাধারণ জ্ঞান',
        explanation: colMap.exp < cols.length ? cols[colMap.exp] : '',
        rowLabel: `লাইন ${i + 1}`,
      },
      seenKeys,
      result
    );
  }

  return result;
}

export function parseQuizJson(
  jsonText: string,
  existingQuestions: string[] = []
): QuizImportParseResult {
  const result: QuizImportParseResult = { valid: [], duplicates: [], invalid: [] };
  const seenKeys = new Set(existingQuestions.map(normalizeQuestionKey).filter(Boolean));

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText.replace(/^\uFEFF/, ''));
  } catch {
    result.invalid.push('JSON ফরম্যাট সঠিক নয়।');
    return result;
  }

  const list = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as { questions?: unknown[] }).questions)
      ? (parsed as { questions: unknown[] }).questions
      : null;

  if (!list) {
    result.invalid.push('JSON-এ প্রশ্নের অ্যারে ([...]) পাওয়া যায়নি।');
    return result;
  }

  list.forEach((item, idx) => {
    if (!item || typeof item !== 'object') {
      result.invalid.push(`আইটেম ${idx + 1}: বৈধ অবজেক্ট নয়।`);
      return;
    }
    const obj = item as Record<string, unknown>;
    const rawOpts = Array.isArray(obj.options)
      ? obj.options.map((o) => String(o ?? ''))
      : [
          String(obj.A ?? obj.a ?? ''),
          String(obj.B ?? obj.b ?? ''),
          String(obj.C ?? obj.c ?? ''),
          String(obj.D ?? obj.d ?? ''),
        ];
    const ans = obj.correctIndex ?? obj.correct_index ?? obj.answer ?? obj.correct;
    validateAndPush(
      {
        question: String(obj.question ?? ''),
        options: rawOpts,
        answer: ans,
        category: String(obj.category ?? obj.subject ?? 'সাধারণ জ্ঞান'),
        explanation: String(obj.explanation ?? ''),
        rowLabel: `আইটেম ${idx + 1}`,
      },
      seenKeys,
      result
    );
  });

  return result;
}

export function parseQuizImportText(
  text: string,
  existingQuestions: string[] = []
): QuizImportParseResult {
  const trimmed = text.replace(/^\uFEFF/, '').trim();
  if (!trimmed) return { valid: [], duplicates: [], invalid: [] };
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    return parseQuizJson(trimmed, existingQuestions);
  }
  return parseQuizCsv(trimmed, existingQuestions);
}
