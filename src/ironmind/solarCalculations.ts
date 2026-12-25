import type { AsrSchool, CalcMethod, IronFaithConfig, ReligionType } from './types';

export interface SolarTimes {
  sunrise: string; // HH:mm
  solarNoon: string;
  sunset: string;
  fajr: string;
  isha: string;
  asrHanafi: string;
  asrShafi: string;
  brahmaMuhurtaStart: string;
  brahmaMuhurtaEnd: string;
  raw: {
    sunriseMins: number;
    solarNoonMins: number;
    sunsetMins: number;
    fajrMins: number;
    ishaMins: number;
    asrHanafiMins: number;
    asrShafiMins: number;
    brahmaStartMins: number;
    brahmaEndMins: number;
  };
}

export interface FaithScheduleItem {
  id: string;
  labelEn: string;
  labelBn: string;
  time: string; // HH:mm
  minutesOfDay: number;
  subtitleEn?: string;
  subtitleBn?: string;
  isDone: boolean;
  isNext: boolean;
}

const CALC_METHOD_ANGLES: Record<CalcMethod, { fajr: number; isha: number; ishaIntervalMins: number | null }> = {
  KARACHI: { fajr: 18.0, isha: 18.0, ishaIntervalMins: null },
  MWL: { fajr: 18.0, isha: 17.0, ishaIntervalMins: null },
  MAKKAH: { fajr: 18.5, isha: 0.0, ishaIntervalMins: 90 },
  EGYPT: { fajr: 19.5, isha: 17.5, ishaIntervalMins: null },
  ISNA: { fajr: 15.0, isha: 15.0, ishaIntervalMins: null },
};

const toRad = (deg: number) => (deg * Math.PI) / 180;
const toDeg = (rad: number) => (rad * 180) / Math.PI;

function getJulianDay(year: number, month: number, day: number): number {
  let y = year;
  let m = month;
  if (m <= 2) {
    y -= 1;
    m += 12;
  }
  const a = Math.floor(y / 100);
  const b = 2 - a + Math.floor(a / 4);
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + day + b - 1524.5;
}

function hourAngle(latitudeDeg: number, declinationDeg: number, zenithDeg: number): number | null {
  const latRad = toRad(latitudeDeg);
  const decRad = toRad(declinationDeg);
  const zenRad = toRad(zenithDeg);
  const cosHa = (Math.cos(zenRad) - Math.sin(latRad) * Math.sin(decRad)) / (Math.cos(latRad) * Math.cos(decRad));
  if (cosHa < -1 || cosHa > 1) return null;
  return toDeg(Math.acos(cosHa));
}

function normalizeMinutes(mins: number): number {
  let m = Math.round(mins) % 1440;
  if (m < 0) m += 1440;
  return m;
}

function minsToHHMM(totalMins: number): string {
  const m = normalizeMinutes(totalMins);
  const h = Math.floor(m / 60);
  const min = m % 60;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

export function formatTime12h(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

/** Get timezone UTC offset hours at midday for an IANA zoneId without external libraries. */
export function getTimeZoneOffsetHours(timeZoneId: string, date: Date): number {
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: timeZoneId,
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    const parts = formatter.formatToParts(date);
    const map: Record<string, number> = {};
    for (const p of parts) {
      if (p.type !== 'literal') map[p.type] = Number(p.value);
    }
    const tzUtc = Date.UTC(map.year, map.month - 1, map.day, map.hour === 24 ? 0 : map.hour, map.minute, map.second);
    const actualUtc = Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      date.getUTCDate(),
      date.getUTCHours(),
      date.getUTCMinutes(),
      date.getUTCSeconds()
    );
    return (tzUtc - actualUtc) / 3600000;
  } catch {
    return 6; // Default Asia/Dhaka
  }
}

export function getCurrentMinutesInZone(timeZoneId: string): number {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timeZoneId,
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
    }).formatToParts(new Date());
    const h = Number(parts.find((p) => p.type === 'hour')?.value || '0');
    const m = Number(parts.find((p) => p.type === 'minute')?.value || '0');
    return (h === 24 ? 0 : h) * 60 + m;
  } catch {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  }
}

/**
 * Exact port of IronMind2 SolarCalculations.kt (NOAA Solar + standard Islamic Prayer formulas).
 */
export function calculateSolarTimes(
  date: Date,
  latitude: number,
  longitude: number,
  timeZoneId: string,
  calcMethod: CalcMethod = 'KARACHI'
): SolarTimes {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();

  const julianDay = getJulianDay(year, month, day);
  const julianCentury = (julianDay - 2451545.0) / 36525.0;

  const geomMeanLongSun = (280.46646 + julianCentury * (36000.76983 + julianCentury * 0.0003032)) % 360.0;
  const geomMeanAnomSun = 357.52911 + julianCentury * (35999.05029 - 0.0001537 * julianCentury);
  const eccentEarthOrbit = 0.016708634 - julianCentury * (0.000042037 + 0.0000001267 * julianCentury);
  const sunEqOfCtr =
    Math.sin(toRad(geomMeanAnomSun)) * (1.914602 - julianCentury * (0.004817 + 0.000014 * julianCentury)) +
    Math.sin(toRad(2.0 * geomMeanAnomSun)) * (0.019993 - 0.000101 * julianCentury) +
    Math.sin(toRad(3.0 * geomMeanAnomSun)) * 0.000289;
  const sunTrueLong = geomMeanLongSun + sunEqOfCtr;
  const sunAppLong = sunTrueLong - 0.00569 - 0.00478 * Math.sin(toRad(125.04 - 1934.136 * julianCentury));
  const meanObliqEcliptic =
    23.0 + (26.0 + (21.448 - julianCentury * (46.815 + julianCentury * (0.00059 - julianCentury * 0.001813))) / 60.0) / 60.0;
  const obliqCorr = meanObliqEcliptic + 0.00256 * Math.cos(toRad(125.04 - 1934.136 * julianCentury));
  const sunDeclinRad = Math.asin(Math.sin(toRad(obliqCorr)) * Math.sin(toRad(sunAppLong)));
  const sunDeclinDeg = toDeg(sunDeclinRad);

  const varY = Math.pow(Math.tan(toRad(obliqCorr) / 2.0), 2.0);
  const eqOfTime =
    4.0 *
    toDeg(
      varY * Math.sin(2.0 * toRad(geomMeanLongSun)) -
        2.0 * eccentEarthOrbit * Math.sin(toRad(geomMeanAnomSun)) +
        4.0 * eccentEarthOrbit * varY * Math.sin(toRad(geomMeanAnomSun)) * Math.cos(2.0 * toRad(geomMeanLongSun)) -
        0.5 * varY * varY * Math.sin(4.0 * toRad(geomMeanLongSun)) -
        1.25 * eccentEarthOrbit * eccentEarthOrbit * Math.sin(2.0 * toRad(geomMeanAnomSun))
    );

  const noonUtc = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  const timeZoneOffsetHours = getTimeZoneOffsetHours(timeZoneId, noonUtc);

  const solarNoonHours = (720.0 - 4.0 * longitude - eqOfTime + timeZoneOffsetHours * 60.0) / 60.0;

  const haSunrise = hourAngle(latitude, sunDeclinDeg, 90.8333);
  const sunriseHours = haSunrise !== null ? solarNoonHours - haSunrise / 15.0 : solarNoonHours - 6.0;
  const sunsetHours = haSunrise !== null ? solarNoonHours + haSunrise / 15.0 : solarNoonHours + 6.0;

  const method = CALC_METHOD_ANGLES[calcMethod];
  const haFajr = hourAngle(latitude, sunDeclinDeg, 90.0 + method.fajr);
  const fajrHours = haFajr !== null ? solarNoonHours - haFajr / 15.0 : sunriseHours - 1.5;

  let ishaMins: number;
  if (method.ishaIntervalMins !== null) {
    ishaMins = normalizeMinutes(sunsetHours * 60 + method.ishaIntervalMins);
  } else {
    const haIsha = hourAngle(latitude, sunDeclinDeg, 90.0 + method.isha);
    const ishaHours = haIsha !== null ? solarNoonHours + haIsha / 15.0 : sunsetHours + 1.5;
    ishaMins = normalizeMinutes(ishaHours * 60);
  }

  const latRad = toRad(latitude);
  const noonShadow = Math.abs(Math.tan(latRad - sunDeclinRad));
  const asrShafiZenith = 90.0 - toDeg(Math.atan(1.0 / (1.0 + noonShadow)));
  const haAsrShafi = hourAngle(latitude, sunDeclinDeg, asrShafiZenith);
  const asrShafiHours = haAsrShafi !== null ? solarNoonHours + haAsrShafi / 15.0 : solarNoonHours + 3.0;

  const asrHanafiZenith = 90.0 - toDeg(Math.atan(1.0 / (2.0 + noonShadow)));
  const haAsrHanafi = hourAngle(latitude, sunDeclinDeg, asrHanafiZenith);
  const asrHanafiHours = haAsrHanafi !== null ? solarNoonHours + haAsrHanafi / 15.0 : solarNoonHours + 4.0;

  const sunriseMins = normalizeMinutes(sunriseHours * 60);
  const solarNoonMins = normalizeMinutes(solarNoonHours * 60);
  const sunsetMins = normalizeMinutes(sunsetHours * 60);
  const fajrMins = normalizeMinutes(fajrHours * 60);
  const asrShafiMins = normalizeMinutes(asrShafiHours * 60);
  const asrHanafiMins = normalizeMinutes(asrHanafiHours * 60);
  const brahmaStartMins = normalizeMinutes(sunriseMins - 96);
  const brahmaEndMins = normalizeMinutes(sunriseMins - 48);

  return {
    sunrise: minsToHHMM(sunriseMins),
    solarNoon: minsToHHMM(solarNoonMins),
    sunset: minsToHHMM(sunsetMins),
    fajr: minsToHHMM(fajrMins),
    isha: minsToHHMM(ishaMins),
    asrHanafi: minsToHHMM(asrHanafiMins),
    asrShafi: minsToHHMM(asrShafiMins),
    brahmaMuhurtaStart: minsToHHMM(brahmaStartMins),
    brahmaMuhurtaEnd: minsToHHMM(brahmaEndMins),
    raw: {
      sunriseMins,
      solarNoonMins,
      sunsetMins,
      fajrMins,
      ishaMins,
      asrHanafiMins,
      asrShafiMins,
      brahmaStartMins,
      brahmaEndMins,
    },
  };
}

export function calculateTahajjudMins(ishaMins: number, fajrMins: number): number {
  const nightDuration = fajrMins >= ishaMins ? fajrMins - ishaMins : 1440 - ishaMins + fajrMins;
  return normalizeMinutes(fajrMins - nightDuration / 3);
}

const HIJRI_MONTHS_EN = [
  'Muharram', 'Safar', 'Rabi al-Awwal', 'Rabi al-Thani', 'Jumada al-Ula', 'Jumada al-Akhirah',
  'Rajab', 'Shaban', 'Ramadan', 'Shawwal', 'Dhul Qadah', 'Dhul Hijjah',
];
const HIJRI_MONTHS_BN = [
  'মুহাররম', 'সফর', 'রবিউল আউয়াল', 'রবিউস সানি', 'জুমাদাল উলা', 'জুমাদাল উখরা',
  'রজব', 'শাবান', 'রমজান', 'শাওয়াল', 'জিলকদ', 'জিলহজ',
];

export function getHijriDate(date: Date): { year: number; month: number; day: number; monthNameEn: string; monthNameBn: string } {
  const jd = getJulianDay(date.getFullYear(), date.getMonth() + 1, date.getDate()) + 0.5;
  const l = Math.floor(jd - 1948440 + 10632);
  const n = Math.floor((l - 1) / 10631);
  const l1 = l - 10631 * n + 354;
  const j =
    Math.floor((10985 - l1) / 5316) * Math.floor((50 * l1) / 17719) +
    Math.floor(l1 / 5670) * Math.floor((43 * l1) / 15238);
  const l2 =
    l1 -
    Math.floor((30 - j) / 15) * Math.floor((17719 * j) / 50) -
    Math.floor(j / 16) * Math.floor((15238 * j) / 43) +
    29;
  const month = Math.floor((24 * l2) / 709);
  const day = l2 - Math.floor((709 * month) / 24);
  const year = 30 * n + j - 30;
  const idx = Math.max(0, Math.min(11, month - 1));
  return { year, month, day, monthNameEn: HIJRI_MONTHS_EN[idx], monthNameBn: HIJRI_MONTHS_BN[idx] };
}

export function getMoonPhase(date: Date): number {
  const jd = getJulianDay(date.getFullYear(), date.getMonth() + 1, date.getDate());
  const newMoons = (jd - 2451549.5) / 29.53058770576;
  return newMoons - Math.floor(newMoons);
}

export function getNextUposatha(date: Date): { date: Date; labelEn: string; labelBn: string } {
  for (let i = 0; i <= 35; i++) {
    const cur = new Date(date);
    cur.setDate(cur.getDate() + i);
    const p = getMoonPhase(cur);
    if (p >= 0.47 && p <= 0.53) return { date: cur, labelEn: 'Full Moon (Purnima)', labelBn: 'পূর্ণিমা উপোসথ' };
    if (p >= 0.97 || p <= 0.03) return { date: cur, labelEn: 'New Moon (Amavasya)', labelBn: 'অমাবস্যা উপোসথ' };
    if (p >= 0.22 && p <= 0.28) return { date: cur, labelEn: 'First Quarter Moon', labelBn: 'প্রথম চতুর্থাংশ চাঁদ' };
    if (p >= 0.72 && p <= 0.78) return { date: cur, labelEn: 'Last Quarter Moon', labelBn: 'শেষ চতুর্থাংশ চাঁদ' };
  }
  return { date, labelEn: 'Uposatha Day', labelBn: 'উপোসথ দিবস' };
}

export function buildFaithSchedule(
  config: IronFaithConfig,
  date: Date,
  doneIds: string[]
): {
  solar: SolarTimes;
  items: FaithScheduleItem[];
  nextItem: FaithScheduleItem | null;
  countdownText: string;
} {
  const solar = calculateSolarTimes(date, config.lat, config.lng, config.timeZoneId, config.calcMethod);
  const doneSet = new Set(doneIds);
  const asrSchool: AsrSchool = config.asrSchool;
  const asrMins = asrSchool === 'HANAFI' ? solar.raw.asrHanafiMins : solar.raw.asrShafiMins;
  const asrTime = asrSchool === 'HANAFI' ? solar.asrHanafi : solar.asrShafi;

  const base: Omit<FaithScheduleItem, 'isNext'>[] = [];
  const religion: ReligionType = config.religion;

  if (religion === 'MUSLIM') {
    const tahajjudMins = calculateTahajjudMins(solar.raw.ishaMins, solar.raw.fajrMins);
    base.push(
      { id: 'tahajjud', labelEn: 'Tahajjud', labelBn: 'তাহাজ্জুদ', time: minsToHHMM(tahajjudMins), minutesOfDay: tahajjudMins, subtitleEn: 'Last 3rd of night', subtitleBn: 'রাতের শেষ তৃতীয়াংশ', isDone: doneSet.has('tahajjud') },
      { id: 'fajr', labelEn: 'Fajr', labelBn: 'ফজর', time: solar.fajr, minutesOfDay: solar.raw.fajrMins, isDone: doneSet.has('fajr') },
      { id: 'sunrise', labelEn: 'Sunrise', labelBn: 'সূর্যোদয়', time: solar.sunrise, minutesOfDay: solar.raw.sunriseMins, subtitleEn: 'End of Fajr', subtitleBn: 'ফজরের সময় শেষ', isDone: doneSet.has('sunrise') },
      { id: 'dhuhr', labelEn: 'Dhuhr', labelBn: 'যোহর', time: solar.solarNoon, minutesOfDay: solar.raw.solarNoonMins, isDone: doneSet.has('dhuhr') },
      { id: 'asr', labelEn: 'Asr', labelBn: 'আসর', time: asrTime, minutesOfDay: asrMins, subtitleEn: asrSchool === 'HANAFI' ? 'Hanafi' : 'Shafi', subtitleBn: asrSchool === 'HANAFI' ? 'হানাফি' : 'শাফেয়ী', isDone: doneSet.has('asr') },
      { id: 'maghrib', labelEn: 'Maghrib', labelBn: 'মাগরিব', time: solar.sunset, minutesOfDay: solar.raw.sunsetMins, subtitleEn: 'Sunset', subtitleBn: 'সূর্যাস্ত', isDone: doneSet.has('maghrib') },
      { id: 'isha', labelEn: 'Isha', labelBn: 'ইশা', time: solar.isha, minutesOfDay: solar.raw.ishaMins, isDone: doneSet.has('isha') }
    );
  } else if (religion === 'HINDU') {
    base.push(
      { id: 'brahma_muhurta', labelEn: 'Brahma Muhurta', labelBn: 'ব্রাহ্ম মুহূর্ত', time: solar.brahmaMuhurtaStart, minutesOfDay: solar.raw.brahmaStartMins, subtitleEn: `Ends ${formatTime12h(solar.brahmaMuhurtaEnd)}`, subtitleBn: `শেষ ${formatTime12h(solar.brahmaMuhurtaEnd)}`, isDone: doneSet.has('brahma_muhurta') },
      { id: 'pratah_sandhya', labelEn: 'Pratah Sandhya', labelBn: 'প্রাতঃসন্ধ্যা', time: solar.sunrise, minutesOfDay: solar.raw.sunriseMins, subtitleEn: 'Sunrise devotion', subtitleBn: 'সূর্যোদয় উপাসনা', isDone: doneSet.has('pratah_sandhya') },
      { id: 'madhyahna_sandhya', labelEn: 'Madhyahna Sandhya', labelBn: 'মধ্যাহ্ন সন্ধ্যা', time: solar.solarNoon, minutesOfDay: solar.raw.solarNoonMins, subtitleEn: 'Solar noon', subtitleBn: 'মধ্যাহ্ন সূর্য', isDone: doneSet.has('madhyahna_sandhya') },
      { id: 'sayam_sandhya', labelEn: 'Sayam Sandhya', labelBn: 'সায়ংসন্ধ্যা', time: solar.sunset, minutesOfDay: solar.raw.sunsetMins, subtitleEn: 'Sunset devotion', subtitleBn: 'সূর্যাস্ত উপাসনা', isDone: doneSet.has('sayam_sandhya') }
    );
  } else if (religion === 'CHRISTIAN') {
    const [sh, sm] = (config.sundayServiceTime || '10:00').split(':').map(Number);
    const sunMins = (Number.isFinite(sh) ? sh : 10) * 60 + (Number.isFinite(sm) ? sm : 0);
    base.push(
      { id: 'morning_prayer', labelEn: 'Morning Prayer', labelBn: 'প্রভাতী প্রার্থনা', time: solar.sunrise, minutesOfDay: solar.raw.sunriseMins, isDone: doneSet.has('morning_prayer') },
      { id: 'terce', labelEn: 'Terce (09:00)', labelBn: 'টার্স (সকাল ৯:০০)', time: '09:00', minutesOfDay: 540, isDone: doneSet.has('terce') },
      { id: 'sext', labelEn: 'Sext (12:00)', labelBn: 'সেক্সট (দুপুর ১২:০০)', time: '12:00', minutesOfDay: 720, isDone: doneSet.has('sext') },
      { id: 'none', labelEn: 'None (15:00)', labelBn: 'নান (বিকাল ৩:০০)', time: '15:00', minutesOfDay: 900, isDone: doneSet.has('none') },
      { id: 'evening_prayer', labelEn: 'Evening Prayer', labelBn: 'সন্ধ্যা প্রার্থনা', time: solar.sunset, minutesOfDay: solar.raw.sunsetMins, isDone: doneSet.has('evening_prayer') },
      { id: 'compline', labelEn: 'Compline (21:00)', labelBn: 'কম্পলাইন (রাত ৯:০০)', time: '21:00', minutesOfDay: 1260, isDone: doneSet.has('compline') },
      { id: 'sunday_service', labelEn: 'Sunday Service', labelBn: 'রবিবার উপাসনা', time: minsToHHMM(sunMins), minutesOfDay: sunMins, subtitleEn: 'Weekly worship', subtitleBn: 'সাপ্তাহিক উপাসনা', isDone: doneSet.has('sunday_service') }
    );
  } else if (religion === 'BUDDHIST') {
    base.push(
      { id: 'buddhist_morning', labelEn: 'Morning Chanting', labelBn: 'প্রভাতী বন্দনা', time: solar.sunrise, minutesOfDay: solar.raw.sunriseMins, isDone: doneSet.has('buddhist_morning') },
      { id: 'buddhist_midday', labelEn: 'Midday Meditation', labelBn: 'মধ্যাহ্ন ভাবনা', time: solar.solarNoon, minutesOfDay: solar.raw.solarNoonMins, isDone: doneSet.has('buddhist_midday') },
      { id: 'buddhist_evening', labelEn: 'Evening Chanting', labelBn: 'সান্ধ্য বন্দনা', time: solar.sunset, minutesOfDay: solar.raw.sunsetMins, isDone: doneSet.has('buddhist_evening') }
    );
  } else {
    base.push(
      { id: 'custom_morning', labelEn: 'Morning Reflection', labelBn: 'প্রভাতী অনুধ্যান', time: solar.sunrise, minutesOfDay: solar.raw.sunriseMins, isDone: doneSet.has('custom_morning') },
      { id: 'custom_midday', labelEn: 'Midday Pause', labelBn: 'মধ্যাহ্ন বিরতি', time: solar.solarNoon, minutesOfDay: solar.raw.solarNoonMins, isDone: doneSet.has('custom_midday') },
      { id: 'custom_evening', labelEn: 'Evening Gratitude', labelBn: 'সান্ধ্য কৃতজ্ঞতা', time: solar.sunset, minutesOfDay: solar.raw.sunsetMins, isDone: doneSet.has('custom_evening') }
    );
  }

  const nowMins = getCurrentMinutesInZone(config.timeZoneId);
  const upcoming = [...base].filter((it) => it.minutesOfDay > nowMins).sort((a, b) => a.minutesOfDay - b.minutesOfDay);
  const fallbackNext = [...base].sort((a, b) => a.minutesOfDay - b.minutesOfDay)[0] || null;
  const nextRaw = upcoming[0] || fallbackNext;

  const items: FaithScheduleItem[] = base.map((it) => ({
    ...it,
    isNext: nextRaw ? it.id === nextRaw.id : false,
  }));

  const nextItem = items.find((i) => i.isNext) || null;
  let countdownText = '';
  if (nextItem) {
    let diff = nextItem.minutesOfDay - nowMins;
    if (diff < 0) diff += 1440;
    const h = Math.floor(diff / 60);
    const m = diff % 60;
    countdownText = h > 0 ? `${h}h ${m}m` : `${m}m`;
  }

  return { solar, items, nextItem, countdownText };
}
