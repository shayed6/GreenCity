import { useMemo, useState } from 'react';
import { CheckCircle2, Info, MapPin, MoonStar, Navigation } from 'lucide-react';
import placesData from '../../data/ironmindPlaces.json';
import {
  buildFaithSchedule,
  formatTime12h,
  getHijriDate,
  getNextUposatha,
} from '../solarCalculations';
import {
  addDaysIso,
  todayIsoDate,
  type AsrSchool,
  type CalcMethod,
  type IronBundle,
  type IronLang,
  type IronPlace,
  type IronProfileDoc,
  type IronWorkspaceDoc,
  type ReligionType,
} from '../types';

const ALL_PLACES = placesData as IronPlace[];
const t = (lang: IronLang, bn: string, en: string) => (lang === 'bn' ? bn : en);

export function IronFaithTab({
  bundle,
  lang,
  onUpdateProfile,
  onUpdateWorkspace,
}: {
  bundle: IronBundle;
  lang: IronLang;
  onUpdateProfile: (next: IronProfileDoc, toastMsg?: string) => Promise<void>;
  onUpdateWorkspace: (next: IronWorkspaceDoc, xpDelta?: number, toastMsg?: string) => Promise<void>;
}) {
  const { profile, workspace } = bundle;
  const cfg = profile.faithConfig;
  const today = todayIsoDate();
  const [search, setSearch] = useState('');
  const [gpsMsg, setGpsMsg] = useState('');
  const [manualLat, setManualLat] = useState(String(cfg.lat));
  const [manualLng, setManualLng] = useState(String(cfg.lng));

  const todayDone = workspace.faithLogs[today] || [];
  const schedule = useMemo(
    () => buildFaithSchedule(cfg, new Date(), todayDone),
    [cfg, todayDone]
  );

  const hijri = useMemo(() => getHijriDate(new Date()), []);
  const uposatha = useMemo(() => getNextUposatha(new Date()), []);

  const weeklyCompleted = useMemo(() => {
    let sum = 0;
    for (let i = 0; i < 7; i++) {
      const d = addDaysIso(today, -i);
      sum += (workspace.faithLogs[d] || []).length;
    }
    const expected = Math.max(1, schedule.items.length * 7);
    return Math.min(100, Math.round((sum / expected) * 100));
  }, [today, workspace.faithLogs, schedule.items.length]);

  const filteredPlaces = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return ALL_PLACES.slice(0, 24);
    return ALL_PLACES.filter(
      (p) =>
        p.nameEn.toLowerCase().includes(q) ||
        p.nameBn.toLowerCase().includes(q) ||
        p.countryEn.toLowerCase().includes(q)
    ).slice(0, 24);
  }, [search]);

  const updateCfg = async (patch: Partial<IronProfileDoc['faithConfig']>, msg?: string) => {
    await onUpdateProfile({ ...profile, faithConfig: { ...cfg, ...patch } }, msg);
  };

  const toggleItemDone = async (id: string) => {
    const set = new Set(todayDone);
    if (set.has(id)) set.delete(id);
    else set.add(id);
    await onUpdateWorkspace({
      ...workspace,
      faithLogs: { ...workspace.faithLogs, [today]: [...set] },
    });
  };

  const pickPlace = async (p: IronPlace) => {
    setManualLat(String(p.lat));
    setManualLng(String(p.lng));
    await updateCfg(
      {
        placeId: p.id,
        placeNameEn: p.nameEn,
        placeNameBn: p.nameBn,
        lat: p.lat,
        lng: p.lng,
        timeZoneId: p.timeZoneId,
      },
      t(lang, `অবস্থান আপডেট: ${p.nameBn}`, `Location set to ${p.nameEn}`)
    );
  };

  const useBrowserGps = () => {
    if (!navigator.geolocation) {
      setGpsMsg(t(lang, 'এই ব্রাউজারে GPS সমর্থিত নয়।', 'Geolocation is not supported in this browser.'));
      return;
    }
    setGpsMsg(t(lang, 'অবস্থান নেওয়া হচ্ছে...', 'Fetching coordinates...'));
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(4));
        const lng = Number(pos.coords.longitude.toFixed(4));
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || cfg.timeZoneId;
        setManualLat(String(lat));
        setManualLng(String(lng));
        setGpsMsg('');
        void updateCfg(
          {
            placeId: 'gps_custom',
            placeNameEn: `GPS (${lat}, ${lng})`,
            placeNameBn: `জিপিএস (${lat}, ${lng})`,
            lat,
            lng,
            timeZoneId: tz,
            neverUseGps: false,
          },
          t(lang, 'GPS অবস্থান সেট হয়েছে', 'GPS location updated')
        );
      },
      () => {
        setGpsMsg(t(lang, 'অবস্থানের অনুমতি পাওয়া যায়নি। তালিকা থেকে শহর বেছে নিন।', 'Location permission denied. Pick a city from the list below.'));
      },
      { timeout: 9000 }
    );
  };

  const applyManualCoords = async () => {
    const lat = Number(manualLat);
    const lng = Number(manualLng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      setGpsMsg(t(lang, 'সঠিক Latitude (-90..90) এবং Longitude (-180..180) দিন।', 'Enter valid coordinates.'));
      return;
    }
    setGpsMsg('');
    await updateCfg(
      {
        placeId: 'manual_custom',
        placeNameEn: `Custom (${lat.toFixed(2)}, ${lng.toFixed(2)})`,
        placeNameBn: `কাস্টম (${lat.toFixed(2)}, ${lng.toFixed(2)})`,
        lat,
        lng,
      },
      t(lang, 'কাস্টম স্থানাঙ্ক সংরক্ষিত', 'Coordinates saved')
    );
  };

  const doneCount = schedule.items.filter((i) => i.isDone).length;
  const pct = schedule.items.length === 0 ? 0 : Math.round((doneCount / schedule.items.length) * 100);

  return (
    <div className="im-stack">
      <section className="im-hero" style={{ background: 'linear-gradient(120deg,#083f36,#167a5c)' }}>
        <div className="im-hero-left">
          <span className="eyebrow" style={{ color: '#c4f1d3' }}>
            <MoonStar size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
            {t(lang, cfg.placeNameBn, cfg.placeNameEn)} • {cfg.calcMethod}
          </span>
          {schedule.nextItem && (
            <>
              <h2 style={{ margin: '6px 0 4px' }}>
                {t(lang, schedule.nextItem.labelBn, schedule.nextItem.labelEn)} — {formatTime12h(schedule.nextItem.time)}
              </h2>
              <p>
                {t(lang, 'বাকি সময়', 'In')} <b>{schedule.countdownText}</b>
                {cfg.religion === 'MUSLIM' && (
                  <> • {hijri.day} {t(lang, hijri.monthNameBn, hijri.monthNameEn)} {hijri.year} AH</>
                )}
                {cfg.religion === 'BUDDHIST' && (
                  <> • {t(lang, uposatha.labelBn, uposatha.labelEn)} ({uposatha.date.getDate()}/{uposatha.date.getMonth() + 1})</>
                )}
              </p>
            </>
          )}
          <div className="progress progress-animated im-hero-progress" style={{ marginTop: 12 }}>
            <i style={{ width: `${pct}%` }} />
          </div>
          <small style={{ color: '#d5f6e0' }}>
            {t(lang, `আজ সম্পন্ন: ${doneCount}/${schedule.items.length} • ৭ দিনের ধারাবাহিকতা: ${weeklyCompleted}%`, `Today: ${doneCount}/${schedule.items.length} • 7-day consistency: ${weeklyCompleted}%`)}
          </small>
        </div>
      </section>

      <section className="panel">
        <div className="im-faith-controls">
          <label>
            <span>{t(lang, 'ধর্ম / অনুসরণ', 'Tradition')}</span>
            <select value={cfg.religion} onChange={(e) => void updateCfg({ religion: e.target.value as ReligionType })}>
              <option value="MUSLIM">{t(lang, 'ইসলাম (নামাজের সময়)', 'Islam (Prayer Times)')}</option>
              <option value="HINDU">{t(lang, 'হিন্দু (সন্ধ্যা ও ব্রাহ্ম মুহূর্ত)', 'Hindu (Sandhya & Brahma Muhurta)')}</option>
              <option value="CHRISTIAN">{t(lang, 'খ্রিস্টান (প্রার্থনা সময়)', 'Christian (Hours & Sunday)')}</option>
              <option value="BUDDHIST">{t(lang, 'বৌদ্ধ (বন্দনা ও উপোসথ)', 'Buddhist (Chanting & Uposatha)')}</option>
              <option value="OTHER">{t(lang, 'সাধারণ অনুধ্যান', 'Mindful Reflection')}</option>
            </select>
          </label>
          {cfg.religion === 'MUSLIM' && (
            <>
              <label>
                <span>{t(lang, 'হিসাব পদ্ধতি', 'Calculation Method')}</span>
                <select value={cfg.calcMethod} onChange={(e) => void updateCfg({ calcMethod: e.target.value as CalcMethod })}>
                  <option value="KARACHI">Karachi (18° / 18°)</option>
                  <option value="MWL">MWL (18° / 17°)</option>
                  <option value="MAKKAH">Umm al-Qura Makkah (18.5° / 90m)</option>
                  <option value="EGYPT">Egypt (19.5° / 17.5°)</option>
                  <option value="ISNA">ISNA (15° / 15°)</option>
                </select>
              </label>
              <label>
                <span>{t(lang, 'আসরের মাজহাব', 'Asr School')}</span>
                <select value={cfg.asrSchool} onChange={(e) => void updateCfg({ asrSchool: e.target.value as AsrSchool })}>
                  <option value="HANAFI">{t(lang, 'হানাফি', 'Hanafi')}</option>
                  <option value="SHAFI">{t(lang, 'শাফেয়ী', 'Shafi')}</option>
                </select>
              </label>
            </>
          )}
          {cfg.religion === 'CHRISTIAN' && (
            <label>
              <span>{t(lang, 'রবিবার উপাসনার সময়', 'Sunday Service')}</span>
              <input type="time" value={cfg.sundayServiceTime} onChange={(e) => void updateCfg({ sundayServiceTime: e.target.value })} />
            </label>
          )}
        </div>
      </section>

      <section className="panel">
        <span className="eyebrow">TODAY&apos;S SCHEDULE</span>
        <div className="im-list mt-12">
          {schedule.items.map((item) => (
            <div key={item.id} className={`im-list-row ${item.isNext ? 'im-next-highlight' : ''} ${item.isDone ? 'done' : ''}`}>
              <button type="button" className={`im-check-box ${item.isDone ? 'checked' : ''}`} onClick={() => void toggleItemDone(item.id)}>
                {item.isDone ? <CheckCircle2 size={14} /> : null}
              </button>
              <div className="im-row-body">
                <strong>{t(lang, item.labelBn, item.labelEn)} {item.isNext && <span className="tag" style={{ marginLeft: 6 }}>{t(lang, 'পরবর্তী', 'Next')}</span>}</strong>
                {(item.subtitleBn || item.subtitleEn) && <small>{t(lang, item.subtitleBn || '', item.subtitleEn || '')}</small>}
              </div>
              <strong style={{ fontFamily: 'Inter, sans-serif', color: '#0d6840' }}>{formatTime12h(item.time)}</strong>
            </div>
          ))}
        </div>
        <div className="im-info-note mt-12">
          <Info size={14} />
          <span>{t(lang, 'ওয়েব নোট: বন্ধ অ্যাপে আজান/রিমাইন্ডার নোটিফিকেশন পাঠানো সাধারণ ওয়েব অ্যাপে সম্ভব নয়। হিসাবগুলো সরাসরি আপনার ব্রাউজারে অফলাইন সূত্র (NOAA Solar) দিয়ে হয়।', 'Web note: Closed-app alarm notifications are unavailable in standard web browsers. Times are computed directly offline using the same astronomical NOAA formula.')}</span>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <div>
            <span className="eyebrow">LOCATION • 146 BUNDLED PLACES</span>
            <h3><MapPin size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} /> {t(lang, 'শহর বা স্থানাঙ্ক নির্বাচন করুন', 'Location Selection')}</h3>
          </div>
          <button type="button" className="table-btn ok" onClick={useBrowserGps}>
            <Navigation size={13} /> {t(lang, 'GPS ব্যবহার', 'Use GPS')}
          </button>
        </div>
        {gpsMsg && <p className="muted mt-12">{gpsMsg}</p>}
        <div className="gc-form mt-12">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t(lang, '৬৪ জেলা বা শহরের নাম খুঁজুন (যেমন: Dhaka, Sylhet, Makkah)', 'Search 146 cities & BD districts...')}
          />
        </div>
        <div className="preset-spots mt-12">
          {filteredPlaces.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`preset-chip ${cfg.placeId === p.id ? 'active' : ''}`}
              onClick={() => void pickPlace(p)}
            >
              {t(lang, p.nameBn, p.nameEn)}
            </button>
          ))}
        </div>
        <div className="im-inline-form mt-12" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 8 }}>
          <input value={manualLat} onChange={(e) => setManualLat(e.target.value)} placeholder="Latitude" className="im-raw-input" />
          <input value={manualLng} onChange={(e) => setManualLng(e.target.value)} placeholder="Longitude" className="im-raw-input" />
          <button type="button" className="table-btn ok" onClick={() => void applyManualCoords()}>{t(lang, 'সেভ', 'Apply')}</button>
        </div>
      </section>
    </div>
  );
}
