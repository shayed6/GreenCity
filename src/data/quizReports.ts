export interface QuizReportItem {
  id: string;
  questionId: string;
  questionText: string;
  category: string;
  reason: string;
  note: string;
  reporterEmail: string;
  createdAt: string;
}

const REPORTS_KEY = 'gc_quiz_reports_v1';

export const QUIZ_REPORT_REASONS = [
  'ভুল উত্তর',
  'বানান বা তথ্যগত ভুল',
  'অস্পষ্ট প্রশ্ন',
  'ডুপ্লিকেট প্রশ্ন',
  'অন্যান্য',
] as const;

export function loadQuizReports(): QuizReportItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(REPORTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveQuizReport(item: Omit<QuizReportItem, 'id' | 'createdAt'>): QuizReportItem {
  const entry: QuizReportItem = {
    ...item,
    id: `qr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
  };
  try {
    const current = loadQuizReports();
    const next = [entry, ...current].slice(0, 200);
    window.localStorage.setItem(REPORTS_KEY, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
  return entry;
}

export function removeQuizReport(id: string): void {
  try {
    const current = loadQuizReports();
    const next = current.filter((r) => r.id !== id);
    window.localStorage.setItem(REPORTS_KEY, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
}
