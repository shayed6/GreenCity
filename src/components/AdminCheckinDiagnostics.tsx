import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Database,
  MailCheck,
  RefreshCw,
  ShieldCheck,
  Stethoscope,
  Wrench,
  XCircle,
} from 'lucide-react';
import { getFirebaseAuth } from '../lib/firebase';
import {
  inspectCheckinDiagnostics,
  probeUsersDocWrite,
  repairMissingUserFields,
  type CheckinDiagnosticsReport,
  type RepairUserProfileResult,
  type UsersDocWriteProbeResult,
} from '../lib/firestore';

interface Props {
  notify: (msg: string) => void;
  onRefreshMe: () => Promise<void>;
}

const bnInt = (n: number) => new Intl.NumberFormat('bn-BD', { maximumFractionDigits: 0 }).format(n);

function formatBdTime(iso: string | null): string {
  if (!iso) return 'পাওয়া যায়নি';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat('bn-BD', {
      timeZone: 'Asia/Dhaka',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }).format(d);
  } catch {
    return iso;
  }
}

export function AdminCheckinDiagnostics({ notify, onRefreshMe }: Props) {
  const [busy, setBusy] = useState(false);
  const [repairBusy, setRepairBusy] = useState(false);
  const [probeBusy, setProbeBusy] = useState(false);
  const [report, setReport] = useState<CheckinDiagnosticsReport | null>(null);
  const [repairResult, setRepairResult] = useState<RepairUserProfileResult | null>(null);
  const [probeResult, setProbeResult] = useState<UsersDocWriteProbeResult | null>(null);
  const [topError, setTopError] = useState('');

  const runCheck = async () => {
    const fbUser = getFirebaseAuth()?.currentUser;
    if (!fbUser) {
      setTopError('কোনো সক্রিয় Firebase লগইন সেশন পাওয়া যায়নি। আগে লগইন করুন।');
      return;
    }
    setBusy(true);
    setTopError('');
    setRepairResult(null);
    try {
      const res = await inspectCheckinDiagnostics(fbUser);
      setReport(res);
      notify('সমস্যা পরীক্ষা সম্পন্ন হয়েছে');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'পরীক্ষা চালানো যায়নি';
      setTopError(msg);
      notify(msg);
    } finally {
      setBusy(false);
    }
  };

  const runRepair = async () => {
    const fbUser = getFirebaseAuth()?.currentUser;
    if (!fbUser) {
      setTopError('কোনো সক্রিয় Firebase লগইন সেশন পাওয়া যায়নি।');
      return;
    }
    setRepairBusy(true);
    setTopError('');
    try {
      const res = await repairMissingUserFields(fbUser);
      setRepairResult(res);
      notify(res.messageBn);
      // Re-run inspection to reflect the exact live Firestore state after repair attempt
      const refreshed = await inspectCheckinDiagnostics(fbUser);
      setReport(refreshed);
      if (res.ok) {
        try {
          for (let i = sessionStorage.length - 1; i >= 0; i--) {
            const k = sessionStorage.key(i);
            if (k && k.startsWith('gc_auto_login_bonus_denied_')) {
              sessionStorage.removeItem(k);
            }
          }
        } catch {
          // ignore
        }
        await onRefreshMe();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'প্রোফাইল মেরামত ব্যর্থ';
      setTopError(msg);
      notify(msg);
    } finally {
      setRepairBusy(false);
    }
  };

  const runUsersProbe = async () => {
    const fbUser = getFirebaseAuth()?.currentUser;
    if (!fbUser) {
      setTopError('কোনো সক্রিয় Firebase লগইন সেশন পাওয়া যায়নি। আগে লগইন করুন।');
      return;
    }
    setProbeBusy(true);
    setTopError('');
    try {
      const res = await probeUsersDocWrite(fbUser);
      setProbeResult(res);
      notify(res.ok ? 'Users ডক রাইট টেস্ট সফল' : 'Users ডক রাইট টেস্ট ব্যর্থ');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'রাইট টেস্ট চালানো যায়নি';
      setTopError(msg);
      notify(msg);
    } finally {
      setProbeBusy(false);
    }
  };

  const problemFields = report
    ? report.fields.filter((f) => f.status !== 'ok')
    : [];

  return (
    <div className="panel diag-panel">
      <div className="panel-head">
        <div>
          <span className="eyebrow">অ্যাডমিন ডায়াগনস্টিক (firestore.rules অপরিবর্তিত)</span>
          <h3><Stethoscope size={17} /> ডেইলি চেক-ইন সমস্যা পরীক্ষা</h3>
          <p>
            কোন Firebase প্রজেক্টে যুক্ত, টোকেন রিফ্রেশের পর ইমেইল যাচাই অবস্থা, <code>users/&#123;uid&#125;</code>-এর ১৮টি বাধ্যতামূলক ও ২টি ঐচ্ছিক ফিল্ড
            (<code>avatarUrl</code>, <code>referredByUid</code>), আজকের ledger ডকুমেন্ট এবং ফোনের দিন বনাম সার্ভারের দিন — সব একসাথে পরীক্ষা করুন।
          </p>
        </div>
        <div className="diag-actions">
          <button
            type="button"
            className="primary-btn"
            disabled={busy || repairBusy || probeBusy}
            onClick={() => void runCheck()}
          >
            <RefreshCw size={15} className={busy ? 'spin-icon' : ''} />
            {busy ? 'পরীক্ষা চলছে...' : 'সমস্যা পরীক্ষা'}
          </button>
          <button
            type="button"
            className="secondary-btn"
            disabled={probeBusy || busy || repairBusy}
            onClick={() => void runUsersProbe()}
          >
            <ShieldCheck size={15} />
            {probeBusy ? 'টেস্ট হচ্ছে...' : 'Users ডক রাইট টেস্ট'}
          </button>
          {report && report.missingKeys.length > 0 && (
            <button
              type="button"
              className="secondary-btn diag-repair-btn"
              disabled={repairBusy || busy || probeBusy}
              onClick={() => void runRepair()}
            >
              <Wrench size={15} />
              {repairBusy ? 'মেরামত হচ্ছে...' : 'প্রোফাইল মেরামত'}
            </button>
          )}
        </div>
      </div>

      {topError && (
        <div className="diag-banner diag-bad">
          <XCircle size={16} />
          <span>{topError}</span>
        </div>
      )}

      {repairResult && (
        <div className={`diag-banner ${repairResult.ok ? 'diag-ok' : 'diag-bad'}`}>
          {repairResult.ok ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
          <div>
            <b>{repairResult.messageBn}</b>
            {repairResult.errorMessage && (
              <div className="diag-subtext">বিস্তারিত: {repairResult.errorMessage}</div>
            )}
          </div>
        </div>
      )}

      {probeResult && (
        <div className={`diag-banner ${probeResult.ok ? 'diag-ok' : 'diag-bad'}`}>
          {probeResult.ok ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
          <div>
            <b>{probeResult.messageBn}</b>
            {probeResult.errorMessage && (
              <div className="diag-subtext">বিস্তারিত: {probeResult.errorMessage}</div>
            )}
          </div>
        </div>
      )}

      {report && (
        <div className="diag-body">
          <div className="diag-summary-grid">
            <div className="diag-card">
              <div className="diag-card-title"><Database size={14} /> Firebase সংযোগ</div>
              <div className="diag-kv"><span>Project ID</span><b className="mono">{report.projectId}</b></div>
              <div className="diag-kv"><span>Auth Domain</span><b className="mono">{report.authDomain}</b></div>
              <div className="diag-kv"><span>Database</span><b className="mono">{report.databaseId}</b></div>
              <div className="diag-kv"><span>UID</span><b className="mono diag-break">{report.uid}</b></div>
            </div>

            <div className="diag-card">
              <div className="diag-card-title"><MailCheck size={14} /> ইমেইল যাচাই (টোকেন রিফ্রেশসহ)</div>
              <div className="diag-kv"><span>ইমেইল</span><b className="diag-break">{report.authEmail || '—'}</b></div>
              <div className="diag-kv">
                <span>Auth emailVerified</span>
                <b className={report.authEmailVerified ? 'green-text' : 'red-text'}>
                  {report.authEmailVerified ? 'হ্যাঁ (verified)' : 'না (unverified)'}
                </b>
              </div>
              <div className="diag-kv">
                <span>Token claim email_verified</span>
                <b className={report.tokenEmailVerified ? 'green-text' : 'red-text'}>
                  {report.tokenEmailVerified ? 'হ্যাঁ (true)' : 'না (false)'}
                </b>
              </div>
              <div className="diag-kv">
                <span>অ্যাডমিন মিল</span>
                <b className={report.tokenIsAdmin ? 'green-text' : 'red-text'}>
                  {report.tokenIsAdmin ? 'হ্যাঁ (Admin)' : 'না'}
                </b>
              </div>
              {report.tokenError && <div className="diag-subtext red-text">টোকেন ত্রুটি: {report.tokenError}</div>}
            </div>

            <div className="diag-card">
              <div className="diag-card-title"><Clock size={14} /> ফোনের দিন বনাম সার্ভার সময়</div>
              <div className="diag-kv"><span>ফোনের সময় (BD)</span><b>{formatBdTime(report.deviceNowIso)}</b></div>
              <div className="diag-kv"><span>ফোনের দিন (bdDay)</span><b className="mono">{report.deviceBdDay} ({report.deviceBdDate})</b></div>
              <div className="diag-kv">
                <span>সার্ভারের সময় (BD)</span>
                <b>{report.serverNowIso ? formatBdTime(report.serverNowIso) : 'পড়া যায়নি'}</b>
              </div>
              <div className="diag-kv">
                <span>সার্ভারের দিন (bdDay)</span>
                <b className="mono">
                  {report.serverBdDay !== null ? `${report.serverBdDay} (${report.serverBdDate})` : 'পাওয়া যায়নি'}
                </b>
              </div>
              <div className="diag-kv">
                <span>দুটি দিন এক কিনা</span>
                <b className={report.serverDayMatchesDevice === true ? 'green-text' : report.serverDayMatchesDevice === false ? 'red-text' : 'muted'}>
                  {report.serverDayMatchesDevice === true
                    ? `হ্যাঁ, মিল আছে${report.clockDiffMinutes !== null ? ` (পার্থক্য ${bnInt(Math.abs(report.clockDiffMinutes))} মিনিট)` : ''}`
                    : report.serverDayMatchesDevice === false
                      ? `না, মিল নেই! (পার্থক্য ${report.clockDiffMinutes !== null ? bnInt(Math.abs(report.clockDiffMinutes)) : '?'} মিনিট)`
                      : `যাচাই করা যায়নি (${report.serverTimeError || 'অজানা'})`}
                </b>
              </div>
              {report.serverTimeSource && (
                <div className="diag-subtext">সার্ভার সময়ের উৎস: {report.serverTimeSource}</div>
              )}
            </div>

            <div className="diag-card">
              <div className="diag-card-title"><ShieldCheck size={14} /> আজকের ledger/checkin_&#123;day&#125;</div>
              {report.ledgerChecks.map((lc) => (
                <div className="diag-kv" key={lc.ledgerId}>
                  <span>{lc.labelBn} (<code className="mono">{lc.ledgerId}</code>)</span>
                  <b className={lc.exists === false ? 'green-text' : lc.exists === true ? 'red-text' : 'red-text'}>
                    {lc.exists === true
                      ? 'আগে থেকে আছে'
                      : lc.exists === false
                        ? 'নেই (নতুন তৈরি সম্ভব)'
                        : 'পড়া যায়নি'}
                  </b>
                  {lc.error && <div className="diag-subtext red-text">ত্রুটি: {lc.error}</div>}
                </div>
              ))}
              <div className="diag-kv">
                <span>lastCheckinDay</span>
                <b className="mono">
                  {report.lastCheckinDay !== null ? String(report.lastCheckinDay) : '—'}
                </b>
              </div>
              <div className="diag-kv">
                <span>isBanned</span>
                <b className={report.isBanned ? 'red-text' : 'green-text'}>
                  {report.isBanned ? 'হ্যাঁ (স্থগিত!)' : 'না'}
                </b>
              </div>
            </div>
          </div>

          <div className="diag-fields-head">
            <h4>
              users/{report.uid} ফিল্ড যাচাই (মোট ২০টি: ১৮টি বাধ্যতামূলক + ২টি ঐচ্ছিক)
            </h4>
            <div className="diag-counts">
              <span className="status-pill paid">সঠিক: {bnInt(report.fields.filter((f) => f.status === 'ok').length)}</span>
              <span className={`status-pill ${report.missingKeys.length > 0 ? 'rejected' : 'paid'}`}>
                অনুপস্থিত: {bnInt(report.missingKeys.length)}
              </span>
              <span className={`status-pill ${report.invalidKeys.length > 0 ? 'rejected' : 'paid'}`}>
                ভুল টাইপ: {bnInt(report.invalidKeys.length)}
              </span>
            </div>
          </div>

          {report.userDocReadError && (
            <div className="diag-banner diag-bad">
              <XCircle size={16} />
              <span>users/{report.uid} পড়তে ব্যর্থ: {report.userDocReadError}</span>
            </div>
          )}

          {report.userDocExists === false && (
            <div className="diag-banner diag-bad">
              <XCircle size={16} />
              <span>ডাটাবেসে users/{report.uid} ডকুমেন্টটি এখনো তৈরি হয়নি।</span>
            </div>
          )}

          <div className="admin-table-wrap">
            <table className="admin-table diag-table">
              <thead>
                <tr>
                  <th>ফিল্ড</th>
                  <th>অবস্থা</th>
                  <th>বর্তমান মান</th>
                  <th>বর্তমান টাইপ</th>
                  <th>প্রয়োজনীয় টাইপ / শর্ত</th>
                </tr>
              </thead>
              <tbody>
                {report.fields.map((f) => (
                  <tr key={f.key} className={f.status !== 'ok' ? 'diag-row-bad' : ''}>
                    <td>
                      <b className="mono">{f.labelBn}</b>
                      {f.immutableByRules && <div className="diag-subtext">Rules-এ অপরিবর্তনীয়</div>}
                    </td>
                    <td>
                      {f.status === 'ok' ? (
                        <span className="status-pill paid">সঠিক</span>
                      ) : f.status === 'missing' ? (
                        <span className="status-pill rejected">অনুপস্থিত</span>
                      ) : (
                        <span className="status-pill rejected">ভুল টাইপ</span>
                      )}
                    </td>
                    <td className="mono diag-break">{f.valuePreview}</td>
                    <td>{f.actualTypeBn}</td>
                    <td>
                      {f.expectedTypeBn}
                      {f.reasonBn && <div className="diag-subtext red-text">{f.reasonBn}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {(problemFields.length > 0 || (repairResult && !repairResult.ok) || probeResult) && (
            <div className="diag-console-guide">
              <h4>Firebase Console-এ কী করতে হবে</h4>
              <ol>
                <li>
                  Firebase Console খুলুন → প্রজেক্ট <b>{report.projectId}</b> → <b>Firestore Database</b> →
                  ডাটাবেস <b>{report.databaseId}</b> → <code>users</code> কালেকশন → ডকুমেন্ট{' '}
                  <code className="mono">{report.uid}</code> খুলুন।
                </li>
                {report.missingLockedKeys.length > 0 && (
                  <li>
                    <b>Rules-এ অপরিবর্তনীয় অনুপস্থিত ফিল্ডগুলো</b> অ্যাপ থেকে বসানো যাবে না — Console-এ{' '}
                    <b>Add field</b> দিয়ে নিচের ফিল্ডগুলো যোগ করুন:
                    <ul>
                      {problemFields
                        .filter((f) => f.status === 'missing' && f.immutableByRules)
                        .map((f) => (
                          <li key={f.key}>
                            <code className="mono">{f.key}</code> — টাইপ: <b>{f.firestoreConsoleType}</b>, মান:{' '}
                            <code className="mono">{f.defaultDisplay}</code>
                          </li>
                        ))}
                    </ul>
                  </li>
                )}
                {report.invalidKeys.length > 0 && (
                  <li>
                    <b>ভুল টাইপ বা সীমার বাইরের ফিল্ডগুলো</b> (প্রোফাইল মেরামত বাটন আগের মান বদলায় না) Console থেকে ঠিক করুন:
                    <ul>
                      {problemFields
                        .filter((f) => f.status === 'invalid')
                        .map((f) => (
                          <li key={f.key}>
                            <code className="mono">{f.key}</code> — এখন: {f.actualTypeBn} ({f.valuePreview}), দরকার:{' '}
                            <b>{f.firestoreConsoleType}</b> ({f.expectedTypeBn})
                          </li>
                        ))}
                    </ul>
                  </li>
                )}
                {report.missingRepairableKeys.length > 0 && (
                  <li>
                    সাধারণ অনুপস্থিত ফিল্ড ({report.missingRepairableKeys.join(', ')}) অ্যাপের{' '}
                    <b>প্রোফাইল মেরামত</b> বাটন দিয়ে ডিফল্ট মান বসানো যাবে। যদি Rules অনুমতি না দেয়, তাহলে Console-এ যোগ করুন:
                    <ul>
                      {problemFields
                        .filter((f) => f.status === 'missing' && !f.immutableByRules)
                        .map((f) => (
                          <li key={f.key}>
                            <code className="mono">{f.key}</code> — টাইপ: <b>{f.firestoreConsoleType}</b>, মান:{' '}
                            <code className="mono">{f.defaultDisplay}</code>
                          </li>
                        ))}
                    </ul>
                  </li>
                )}
                <li>
                  মনে রাখবেন: Firestore-এ কোনো সংখ্যা <b>float</b> (যেমন <code>0.0</code> বা <code>100.0</code>) হিসেবে সংরক্ষিত থাকলেও
                  ব্রাউজারের JS SDK সেটিকে পূর্ণসংখ্যা হিসেবে দেখায়, কিন্তু Rules-এর <code>is int</code> সেটি প্রত্যাখ্যান করে।
                  <b>Users ডক রাইট টেস্ট</b> ব্যর্থ হলে Console-এ সব সংখ্যা ফিল্ড <b>number (পূর্ণসংখ্যা)</b> কি না যাচাই করুন।
                </li>
                <li>
                  যদি উপরের সব ফিল্ড, <b>Users ডক রাইট টেস্ট</b>, ইমেইল যাচাই, সার্ভারের দিন এবং আজকের ledger ডক সবই ঠিক দেখায়, তবুও{' '}
                  <code>permission-denied</code> আসে — তবে Firebase Console → <b>Firestore Database → Rules</b>-এ গিয়ে
                  বর্তমানে <b>Published</b> থাকা রুলসটি মিলিয়ে দেখুন এবং <b>Rules Playground</b>-এ{' '}
                  <code>users/{report.uid}/ledger/checkin_{report.deviceBdDay}</code> (create, uid: <code>{report.uid}</code>,
                  email: <code>{report.authEmail || 'shayedafride@gmail.com'}</code>, <code>email_verified: true</code>) টেস্ট করে দেখুন
                  ঠিক কোন লাইনে <code>false</code> হচ্ছে।
                </li>
              </ol>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
