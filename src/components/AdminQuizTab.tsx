import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  CheckCircle2,
  Download,
  Flag,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  XCircle,
  Copy,
} from 'lucide-react';
import {
  adminAddQuiz,
  adminBulkImportQuizzes,
  adminDeleteQuiz,
  adminSetQuizApproval,
} from '../lib/firestore';
import {
  parseQuizImportText,
  type QuizImportParseResult,
} from '../data/quizParser';
import {
  loadQuizReports,
  removeQuizReport,
  type QuizReportItem,
} from '../data/quizReports';
import type { AdminQuizQuestion } from '../types';

interface Props {
  questions: AdminQuizQuestion[];
  onReload: () => Promise<void>;
  notify: (msg: string) => void;
}

const bnInt = (n: number) => new Intl.NumberFormat('bn-BD', { maximumFractionDigits: 0 }).format(n);
const OPT_LABELS = ['ক', 'খ', 'গ', 'ঘ'] as const;

export function AdminQuizTab({ questions, onReload, notify }: Props) {
  const [filter, setFilter] = useState<'all' | 'active' | 'pending' | 'reports'>('all');
  const [busy, setBusy] = useState(false);
  const [reports, setReports] = useState<QuizReportItem[]>(() => loadQuizReports());

  // Bulk CSV / JSON import state
  const [rawImport, setRawImport] = useState('');
  const [approveOnImport, setApproveOnImport] = useState(false);
  const [preview, setPreview] = useState<QuizImportParseResult | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  // Single question form state
  const [qCat, setQCat] = useState('পরিবেশ');
  const [qText, setQText] = useState('');
  const [qOpts, setQOpts] = useState(['', '', '', '']);
  const [qCorrect, setQCorrect] = useState(0);
  const [qExp, setQExp] = useState('');
  const [qApproveNow, setQApproveNow] = useState(false);

  const existingQuestionTexts = questions.map((q) => q.question);
  const activeCount = questions.filter((q) => q.isActive).length;
  const pendingCount = questions.length - activeCount;

  const analyzeText = (text: string) => {
    setRawImport(text);
    if (!text.trim()) {
      setPreview(null);
      return;
    }
    setPreview(parseQuizImportText(text, existingQuestionTexts));
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      analyzeText(content);
      notify(`${file.name} পড়া হয়েছে — নিচের প্রিভিউ দেখে আপলোড করুন।`);
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const loadPreset100Csv = async () => {
    setBusy(true);
    try {
      const res = await fetch('/greencity-quiz-100-bn.csv');
      if (!res.ok) throw new Error('প্রস্তুত CSV ফাইল লোড করা যায়নি।');
      const text = await res.text();
      analyzeText(text);
      notify('১০০টি প্রস্তুত বাংলা প্রশ্ন লোড হয়েছে — প্রিভিউ দেখে আপলোড করুন।');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'ফাইল লোড ব্যর্থ।');
    } finally {
      setBusy(false);
    }
  };

  const downloadSampleCsv = () => {
    const sample = [
      'question,A,B,C,D,answer,category',
      'সৌরজগতের সবচেয়ে বড় গ্রহ কোনটি?,পৃথিবী,শনি,বৃহস্পতি,নেপচুন,C,সাধারণ জ্ঞান',
      'বিশ্ব ধরিত্রী দিবস কবে পালিত হয়?,২২ মার্চ,২২ এপ্রিল,৫ জুন,১৬ সেপ্টেম্বর,B,পরিবেশ',
    ].join('\n');
    const blob = new Blob(['\uFEFF' + sample], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'greencity-quiz-sample.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleBulkUpload = async () => {
    const parsed = preview || parseQuizImportText(rawImport, existingQuestionTexts);
    if (parsed.valid.length === 0) {
      notify('আপলোড করার মতো কোনো নতুন বৈধ প্রশ্ন নেই।');
      return;
    }
    setBusy(true);
    try {
      const res = await adminBulkImportQuizzes(parsed.valid, approveOnImport);
      notify(
        `${bnInt(res.imported)}টি প্রশ্ন আপলোড হয়েছে (${approveOnImport ? 'অনুমোদিত' : 'অনুমোদনের অপেক্ষায়'}) · ডুপ্লিকেট বাদ: ${bnInt(parsed.duplicates.length)} · ভুল বাদ: ${bnInt(parsed.invalid.length)}`
      );
      setRawImport('');
      setPreview(null);
      await onReload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'আপলোড ব্যর্থ হয়েছে।');
    } finally {
      setBusy(false);
    }
  };

  const handleAddSingle = async (e: FormEvent) => {
    e.preventDefault();
    const cleanedOpts = qOpts.map((o) => o.trim());
    if (cleanedOpts.some((o) => !o)) {
      notify('৪টি অপশন পূর্ণ করুন।');
      return;
    }
    if (new Set(cleanedOpts.map((o) => o.toLowerCase())).size < 4) {
      notify('একই অপশন দুবার দেওয়া যাবে না।');
      return;
    }
    const norm = qText.trim().toLowerCase();
    if (questions.some((q) => q.question.trim().toLowerCase() === norm)) {
      notify('এই প্রশ্নটি প্রশ্নব্যাংকে ইতিমধ্যেই রয়েছে।');
      return;
    }
    setBusy(true);
    try {
      await adminAddQuiz({
        category: qCat,
        question: qText,
        options: cleanedOpts,
        correctIndex: qCorrect,
        explanation: qExp,
        isActive: qApproveNow,
      });
      notify(qApproveNow ? 'নতুন প্রশ্ন অনুমোদনসহ যুক্ত হয়েছে।' : 'নতুন প্রশ্ন অনুমোদনের অপেক্ষায় যুক্ত হয়েছে।');
      setQText('');
      setQOpts(['', '', '', '']);
      setQExp('');
      await onReload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'প্রশ্ন যোগ ব্যর্থ হয়েছে।');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleApproval = async (q: AdminQuizQuestion) => {
    setBusy(true);
    try {
      await adminSetQuizApproval([q], !q.isActive);
      notify(!q.isActive ? 'প্রশ্নটি অনুমোদন করা হয়েছে।' : 'প্রশ্নটি বন্ধ রাখা হয়েছে।');
      await onReload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'আপডেট ব্যর্থ হয়েছে।');
    } finally {
      setBusy(false);
    }
  };

  const handleApproveAllPending = async () => {
    const pending = questions.filter((q) => !q.isActive);
    if (pending.length === 0) return;
    setBusy(true);
    try {
      const count = await adminSetQuizApproval(pending, true);
      notify(`${bnInt(count)}টি অপেক্ষমাণ প্রশ্ন অনুমোদন করা হয়েছে!`);
      await onReload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'অনুমোদন ব্যর্থ হয়েছে।');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    setBusy(true);
    try {
      await adminDeleteQuiz(id);
      notify('প্রশ্ন ও তার আলাদা উত্তর মুছে ফেলা হয়েছে।');
      await onReload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'মুছে ফেলা যায়নি।');
    } finally {
      setBusy(false);
    }
  };

  const handleDismissReport = (id: string) => {
    removeQuizReport(id);
    setReports(loadQuizReports());
    notify('রিপোর্ট তালিকা থেকে সরানো হয়েছে।');
  };

  const handleCopyReport = async (r: QuizReportItem) => {
    const text = `প্রশ্ন ID: ${r.questionId}\nপ্রশ্ন: ${r.questionText}\nকারণ: ${r.reason}${r.note ? `\nনোট: ${r.note}` : ''}`;
    try {
      await navigator.clipboard.writeText(text);
      notify('রিপোর্ট কপি হয়েছে।');
    } catch {
      notify('কপি করা যায়নি।');
    }
  };

  const filtered = questions.filter((q) => {
    if (filter === 'active') return q.isActive;
    if (filter === 'pending') return !q.isActive;
    return true;
  });

  return (
    <div className="admin-quiz-wrap">
      <div className="stats-grid admin-stats quiz-admin-stats">
        <div className="stat-card">
          <div className="stat-top"><span>মোট প্রশ্ন</span></div>
          <strong>{bnInt(questions.length)}</strong>
          <div className="stat-foot">উত্তর আলাদা quiz_answers-এ সুরক্ষিত</div>
        </div>
        <div className="stat-card">
          <div className="stat-top"><span>অনুমোদিত (চালু)</span></div>
          <strong className="green-text">{bnInt(activeCount)}</strong>
          <div className="stat-foot">ইউজাররা শুধু এগুলোই দেখে</div>
        </div>
        <div className="stat-card">
          <div className="stat-top"><span>অনুমোদনের অপেক্ষায়</span></div>
          <strong>{bnInt(pendingCount)}</strong>
          <div className="stat-foot">অনুমোদন না দেওয়া পর্যন্ত লুকানো</div>
        </div>
        <div className="stat-card">
          <div className="stat-top"><span>রিপোর্ট</span></div>
          <strong>{bnInt(reports.length)}</strong>
          <div className="stat-foot">এই ব্রাউজারে সংরক্ষিত রিপোর্ট</div>
        </div>
      </div>

      <div className="panel quiz-import-panel">
        <div className="admin-card-head">
          <div>
            <span className="eyebrow">BULK CSV / JSON IMPORT</span>
            <h3><Upload size={17} /> কুইজ প্রশ্নব্যাংক আপলোড (CSV / JSON)</h3>
            <p className="muted" style={{ margin: '4px 0 0' }}>
              ফরম্যাট: <code>question,A,B,C,D,answer,category</code> · ডুপ্লিকেট ও অসম্পূর্ণ প্রশ্ন স্বয়ংক্রিয়ভাবে বাদ যাবে। সঠিক উত্তর আলাদা <code>quiz_answers</code> কালেকশনে সংরক্ষিত হবে।
            </p>
          </div>
          <div className="action-cell" style={{ flexWrap: 'wrap' }}>
            <button type="button" className="table-btn ok" onClick={() => void loadPreset100Csv()} disabled={busy}>
              <Sparkles size={14} /> ১০০টি প্রস্তুত বাংলা প্রশ্ন লোড
            </button>
            <button type="button" className="table-btn" onClick={downloadSampleCsv}>
              <Download size={14} /> নমুনা CSV
            </button>
          </div>
        </div>

        <div className="quiz-import-toolbar">
          <input
            ref={fileRef}
            type="file"
            accept=".csv,.json,text/csv,application/json"
            onChange={handleFileChange}
            hidden
          />
          <button type="button" className="table-btn" onClick={() => fileRef.current?.click()} disabled={busy}>
            <Upload size={14} /> CSV / JSON ফাইল বাছুন
          </button>
          <label className="admin-checkbox-row" style={{ margin: 0 }}>
            <input
              type="checkbox"
              checked={approveOnImport}
              onChange={(e) => setApproveOnImport(e.target.checked)}
            />
            <span>সরাসরি অনুমোদন করুন (বন্ধ রাখলে অপেক্ষমাণ থাকবে)</span>
          </label>
        </div>

        <textarea
          className="quiz-import-textarea"
          rows={5}
          value={rawImport}
          onChange={(e) => analyzeText(e.target.value)}
          placeholder={'question,A,B,C,D,answer,category\nবায়ুমণ্ডলে কোন গ্যাসের পরিমাণ সবচেয়ে বেশি?,অক্সিজেন,নাইট্রোজেন,কার্বন ডাই অক্সাইড,আর্গন,B,পরিবেশ'}
        />

        {preview && (
          <div className="quiz-import-summary">
            <span className="pill-ok">নতুন বৈধ: {bnInt(preview.valid.length)}টি</span>
            <span className="pill-warn">ডুপ্লিকেট বাদ: {bnInt(preview.duplicates.length)}টি</span>
            <span className="pill-err">অসম্পূর্ণ/ভুল বাদ: {bnInt(preview.invalid.length)}টি</span>
            {preview.invalid.length > 0 && (
              <details>
                <summary>বাদ পড়া ভুল লাইন দেখুন</summary>
                <ul>
                  {preview.invalid.slice(0, 15).map((err, i) => <li key={i}>{err}</li>)}
                </ul>
              </details>
            )}
            {preview.duplicates.length > 0 && (
              <details>
                <summary>বাদ পড়া ডুপ্লিকেট দেখুন</summary>
                <ul>
                  {preview.duplicates.slice(0, 15).map((dup, i) => <li key={i}>{dup}</li>)}
                </ul>
              </details>
            )}
          </div>
        )}

        <div className="action-cell" style={{ marginTop: 10 }}>
          <button
            type="button"
            className="primary-btn"
            disabled={busy || !preview || preview.valid.length === 0}
            onClick={() => void handleBulkUpload()}
          >
            <Upload size={15} /> {busy ? 'আপলোড হচ্ছে...' : `${preview ? bnInt(preview.valid.length) : '০'}টি বৈধ প্রশ্ন আপলোড করুন`}
          </button>
          {rawImport && (
            <button type="button" className="table-btn" onClick={() => { setRawImport(''); setPreview(null); }}>
              পরিষ্কার করুন
            </button>
          )}
        </div>
      </div>

      <div className="quiz-admin-grid">
        <div className="panel">
          <h3><Plus size={16} /> একটি প্রশ্ন যুক্ত করুন</h3>
          <form onSubmit={handleAddSingle} className="gc-form">
            <label><span>বিষয় (Category)</span><input value={qCat} onChange={(e) => setQCat(e.target.value)} maxLength={60} required /></label>
            <label><span>বাংলা প্রশ্ন</span><input value={qText} onChange={(e) => setQText(e.target.value)} maxLength={300} required /></label>
            {qOpts.map((opt, idx) => (
              <label key={idx}>
                <span>অপশন {OPT_LABELS[idx]}</span>
                <input
                  value={opt}
                  onChange={(e) => setQOpts((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))}
                  required
                />
              </label>
            ))}
            <label>
              <span>সঠিক উত্তর (আলাদা quiz_answers-এ থাকবে)</span>
              <select value={qCorrect} onChange={(e) => setQCorrect(Number(e.target.value))}>
                <option value={0}>ক (অপশন ১)</option>
                <option value={1}>খ (অপশন ২)</option>
                <option value={2}>গ (অপশন ৩)</option>
                <option value={3}>ঘ (অপশন ৪)</option>
              </select>
            </label>
            <label><span>সংক্ষিপ্ত ব্যাখ্যা (ঐচ্ছিক)</span><input value={qExp} onChange={(e) => setQExp(e.target.value)} maxLength={300} /></label>
            <label className="admin-checkbox-row">
              <input type="checkbox" checked={qApproveNow} onChange={(e) => setQApproveNow(e.target.checked)} />
              <span>সরাসরি অনুমোদন করুন</span>
            </label>
            <button className="primary-btn full" type="submit" disabled={busy}>প্রশ্ন সংরক্ষণ করুন</button>
          </form>
        </div>

        <div className="panel">
          <div className="admin-card-head" style={{ flexWrap: 'wrap', gap: 10 }}>
            <h3><ShieldCheck size={17} /> প্রশ্ন তালিকা ({bnInt(filtered.length)})</h3>
            {pendingCount > 0 && (
              <button type="button" className="table-btn ok" onClick={() => void handleApproveAllPending()} disabled={busy}>
                <CheckCircle2 size={14} /> সব অপেক্ষমাণ অনুমোদন ({bnInt(pendingCount)})
              </button>
            )}
          </div>

          <div className="quiz-filter-tabs">
            <button type="button" className={`table-btn ${filter === 'all' ? 'ok' : ''}`} onClick={() => setFilter('all')}>সব ({bnInt(questions.length)})</button>
            <button type="button" className={`table-btn ${filter === 'active' ? 'ok' : ''}`} onClick={() => setFilter('active')}>অনুমোদিত ({bnInt(activeCount)})</button>
            <button type="button" className={`table-btn ${filter === 'pending' ? 'ok' : ''}`} onClick={() => setFilter('pending')}>অপেক্ষমাণ ({bnInt(pendingCount)})</button>
            <button type="button" className={`table-btn ${filter === 'reports' ? 'danger' : ''}`} onClick={() => { setReports(loadQuizReports()); setFilter('reports'); }}>
              <Flag size={13} /> রিপোর্ট ({bnInt(reports.length)})
            </button>
          </div>

          {filter === 'reports' ? (
            reports.length === 0 ? (
              <p className="muted" style={{ marginTop: 12 }}>এই ব্রাউজারে এখনো কোনো ভুল প্রশ্নের রিপোর্ট নেই।</p>
            ) : (
              <div className="admin-list" style={{ marginTop: 10 }}>
                {reports.map((r) => (
                  <div className="admin-list-row quiz-admin-row" key={r.id}>
                    <div>
                      <b>{r.questionText}</b>
                      <small>কারণ: {r.reason} · {r.category}{r.note ? ` · ${r.note}` : ''}</small>
                    </div>
                    <div className="action-cell">
                      <button type="button" className="table-btn" onClick={() => void handleCopyReport(r)} title="রিপোর্ট কপি করুন"><Copy size={13} /></button>
                      <button type="button" className="table-btn danger" onClick={() => handleDismissReport(r.id)} title="সরান"><Trash2 size={13} /></button>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : (
            <div className="admin-list quiz-admin-list" style={{ marginTop: 10 }}>
              {filtered.length === 0 ? (
                <p className="muted">এই তালিকায় কোনো প্রশ্ন নেই।</p>
              ) : (
                filtered.map((q) => (
                  <div className="admin-list-row quiz-admin-row" key={q.id}>
                    <div>
                      <b>
                        {q.question}{' '}
                        <span className={`status-pill ${q.isActive ? 'paid' : 'pending'}`}>
                          {q.isActive ? 'অনুমোদিত' : 'অপেক্ষমাণ'}
                        </span>
                      </b>
                      <small>
                        {q.category} · সঠিক: <b>{OPT_LABELS[q.correctIndex] || 'ক'}) {q.options[q.correctIndex] || ''}</b>
                      </small>
                    </div>
                    <div className="action-cell">
                      <button
                        type="button"
                        className={`table-btn ${q.isActive ? '' : 'ok'}`}
                        onClick={() => void handleToggleApproval(q)}
                        disabled={busy}
                        title={q.isActive ? 'বন্ধ রাখুন' : 'অনুমোদন দিন'}
                      >
                        {q.isActive ? <><XCircle size={13} /> বন্ধ</> : <><CheckCircle2 size={13} /> অনুমোদন</>}
                      </button>
                      <button type="button" className="table-btn danger" onClick={() => void handleDelete(q.id)} disabled={busy} aria-label="প্রশ্ন মুছুন">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
