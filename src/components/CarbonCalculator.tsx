import { useEffect, useMemo, useState } from 'react';
import {
  Car, Bike, Bus, Zap, Plane, Footprints, TreePine, RotateCcw,
  BookmarkCheck, Leaf, Lightbulb, ArrowUpRight, Users
} from 'lucide-react';
import type { Page } from '../types';

const STORAGE_KEY = 'greencity_carbon_last_v1';

// Approximate emission factors (kg CO2e per unit)
const FACTORS = {
  carPerKm: 0.192,
  bikePerKm: 0.103,
  busPerKm: 0.089,
  cngPerKm: 0.068,
  flightPerKm: 0.255,
  treePerMonthKg: 22 / 12, // ~1.83 kg CO2 absorbed per mature tree per month
  bdtPerKwhApprox: 8.5,
};

type GridSource = 'bd' | 'global' | 'solar';

const GRID_OPTIONS: { id: GridSource; label: string; factor: number }[] = [
  { id: 'bd', label: 'বাংলাদেশ গ্রীড (~০.৫৮ kg/kWh)', factor: 0.58 },
  { id: 'global', label: 'বৈশ্বিক গড় (~০.৪৭ kg/kWh)', factor: 0.47 },
  { id: 'solar', label: 'সৌর / নবায়নযোগ্য (~০.০৫ kg/kWh)', factor: 0.05 },
];

interface SavedSnapshot {
  totalKg: number;
  perPersonKg: number;
  transportKg: number;
  electricityKg: number;
  savedAt: string;
}

const bn = (n: number, digits = 1) =>
  new Intl.NumberFormat('bn-BD', { maximumFractionDigits: digits, minimumFractionDigits: 0 }).format(n);

const bnInt = (n: number) =>
  new Intl.NumberFormat('bn-BD', { maximumFractionDigits: 0 }).format(n);

function clampNum(v: string, max: number): number {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(n, max);
}

export function CarbonCalculator({ go, notify }: { go: (p: Page) => void; notify: (s: string) => void }) {
  // Monthly transport inputs (km/month)
  const [carKm, setCarKm] = useState(120);
  const [bikeKm, setBikeKm] = useState(150);
  const [busKm, setBusKm] = useState(200);
  const [cngKm, setCngKm] = useState(60);
  const [flightKm, setFlightKm] = useState(0);
  const [activeKm, setActiveKm] = useState(40);

  // Monthly electricity inputs
  const [kwh, setKwh] = useState(220);
  const [billBdt, setBillBdt] = useState('');
  const [grid, setGrid] = useState<GridSource>('bd');
  const [household, setHousehold] = useState(4);

  // Last saved estimate in localStorage (client-side only)
  const [saved, setSaved] = useState<SavedSnapshot | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SavedSnapshot;
        if (typeof parsed?.totalKg === 'number') setSaved(parsed);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const gridFactor = GRID_OPTIONS.find((g) => g.id === grid)?.factor ?? 0.58;

  const result = useMemo(() => {
    const carKg = carKm * FACTORS.carPerKm;
    const bikeKg = bikeKm * FACTORS.bikePerKm;
    const busKg = busKm * FACTORS.busPerKm;
    const cngKg = cngKm * FACTORS.cngPerKm;
    const flightKg = flightKm * FACTORS.flightPerKm;
    const transportKg = carKg + bikeKg + busKg + cngKg + flightKg;

    const electricityTotalKg = kwh * gridFactor;
    const members = Math.max(1, Math.floor(household));
    const electricityPerPersonKg = electricityTotalKg / members;

    const householdTotalKg = transportKg + electricityTotalKg;
    const perPersonKg = transportKg + electricityPerPersonKg;
    const annualTonnes = (perPersonKg * 12) / 1000;

    const treesNeeded = Math.ceil(perPersonKg / FACTORS.treePerMonthKg);
    const avoidedByWalkingKg = activeKm * FACTORS.carPerKm;

    const transportShare = perPersonKg > 0 ? Math.round((transportKg / perPersonKg) * 100) : 0;
    const electricShare = perPersonKg > 0 ? 100 - transportShare : 0;

    let level: 'low' | 'mid' | 'high' = 'low';
    let levelLabel = 'কম নিঃসরণ';
    if (perPersonKg >= 280) {
      level = 'high';
      levelLabel = 'বেশি নিঃসরণ';
    } else if (perPersonKg >= 140) {
      level = 'mid';
      levelLabel = 'মাঝারি নিঃসরণ';
    }

    return {
      carKg,
      bikeKg,
      busKg,
      cngKg,
      flightKg,
      transportKg,
      electricityTotalKg,
      electricityPerPersonKg,
      householdTotalKg,
      perPersonKg,
      annualTonnes,
      treesNeeded,
      avoidedByWalkingKg,
      transportShare,
      electricShare,
      level,
      levelLabel,
    };
  }, [carKm, bikeKm, busKm, cngKm, flightKm, activeKm, kwh, gridFactor, household]);

  const applyBillEstimate = () => {
    const bdt = clampNum(billBdt, 500000);
    if (bdt <= 0) {
      notify('আগে মাসিক বিদ্যুৎ বিলের পরিমাণ (৳) লিখুন');
      return;
    }
    const estimated = Math.round(bdt / FACTORS.bdtPerKwhApprox);
    setKwh(Math.min(estimated, 5000));
    notify(`আনুমানিক ${bnInt(estimated)} kWh বিদ্যুৎ ব্যবহার বসানো হয়েছে`);
  };

  const saveSnapshot = () => {
    const snap: SavedSnapshot = {
      totalKg: Math.round(result.householdTotalKg * 10) / 10,
      perPersonKg: Math.round(result.perPersonKg * 10) / 10,
      transportKg: Math.round(result.transportKg * 10) / 10,
      electricityKg: Math.round(result.electricityPerPersonKg * 10) / 10,
      savedAt: new Date().toLocaleDateString('bn-BD'),
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(snap));
      setSaved(snap);
      notify('আপনার মাসিক কার্বন হিসাব এই ডিভাইসে সংরক্ষণ করা হয়েছে');
    } catch {
      notify('ডিভাইসে সংরক্ষণ করা যায়নি');
    }
  };

  const resetAll = () => {
    setCarKm(0);
    setBikeKm(0);
    setBusKm(0);
    setCngKm(0);
    setFlightKm(0);
    setActiveKm(0);
    setKwh(0);
    setBillBdt('');
    setGrid('bd');
    setHousehold(1);
    notify('সব মান শূন্য করা হয়েছে');
  };

  const tips = useMemo(() => {
    const list: string[] = [];
    if (result.carKg > 20) {
      list.push('ব্যক্তিগত গাড়ির বদলে সপ্তাহে ২–৩ দিন বাস বা শেয়ার্ড রাইড ব্যবহার করলে মাসে উল্লেখযোগ্য CO₂ কমবে।');
    }
    if (result.flightKg > 0) {
      list.push('সম্ভব হলে স্বল্প দূরত্বের ভ্রমণে বিমানের বদলে ট্রেন বা বাস বেছে নিন।');
    }
    if (result.electricityPerPersonKg > 35 && grid !== 'solar') {
      list.push('LED বাল্ব ব্যবহার, অপ্রয়োজনীয় ফ্যান/লাইট বন্ধ ও এসি ২৫–২৬°C-এ রাখলে বিদ্যুৎ নিঃসরণ ২০% পর্যন্ত কমানো সম্ভব।');
    }
    if (grid === 'bd') {
      list.push('ছাদে সোলার প্যানেল বা নবায়নযোগ্য শক্তি ব্যবহার করলে বিদ্যুতের কার্বন নিঃসরণ প্রায় ৯০% কমে যায়।');
    }
    if (activeKm < 20) {
      list.push('কাছাকাছি দূরত্বে হাঁটা বা সাইকেল চালালে নিঃসরণ শূন্য থাকে এবং স্বাস্থ্যও ভালো থাকে।');
    }
    if (list.length === 0) {
      list.push('দারুণ! আপনার মাসিক কার্বন নিঃসরণ বেশ কম। এই পরিবেশবান্ধব অভ্যাস ধরে রাখুন।');
    }
    return list.slice(0, 3);
  }, [result.carKg, result.flightKg, result.electricityPerPersonKg, grid, activeKm]);

  const diffFromSaved = saved ? result.perPersonKg - saved.perPersonKg : null;

  return (
    <>
      <div className="page-head">
        <div>
          <span className="eyebrow">CARBON FOOTPRINT ESTIMATOR • LOCAL CALCULATOR</span>
          <h2>কার্বন ফুটপ্রিন্ট ক্যালকুলেটর</h2>
          <p>মাসিক যাতায়াত ও বিদ্যুৎ ব্যবহারের ওপর ভিত্তি করে আপনার আনুমানিক কার্বন নিঃসরণ (CO₂e) হিসাব করুন।</p>
        </div>
        <button className="primary-btn" onClick={resetAll}>
          <RotateCcw size={15} /> রিসেট
        </button>
      </div>

      <div className="carbon-layout">
        {/* Left column: Inputs */}
        <div className="carbon-inputs">
          <div className="panel">
            <div className="panel-head">
              <div>
                <span className="eyebrow">TRANSPORTATION • KM / MONTH</span>
                <h3>মাসিক যাতায়াত</h3>
              </div>
              <span className="tag">{bn(result.transportKg)} kg CO₂</span>
            </div>

            <div className="carbon-field-list">
              <SliderField
                icon={<Car size={16} />}
                label="ব্যক্তিগত গাড়ি / কার"
                unit="km/মাস"
                value={carKm}
                max={1500}
                step={10}
                kg={result.carKg}
                onChange={setCarKm}
              />
              <SliderField
                icon={<Bike size={16} />}
                label="মোটরসাইকেল / বাইক"
                unit="km/মাস"
                value={bikeKm}
                max={1500}
                step={10}
                kg={result.bikeKg}
                onChange={setBikeKm}
              />
              <SliderField
                icon={<Bus size={16} />}
                label="বাস / পাবলিক ট্রান্সপোর্ট"
                unit="km/মাস"
                value={busKm}
                max={1500}
                step={10}
                kg={result.busKg}
                onChange={setBusKm}
              />
              <SliderField
                icon={<Leaf size={16} />}
                label="সিএনজি / অটোরিকশা"
                unit="km/মাস"
                value={cngKm}
                max={1000}
                step={10}
                kg={result.cngKg}
                onChange={setCngKm}
              />
              <SliderField
                icon={<Plane size={16} />}
                label="বিমান / ফ্লাইট"
                unit="km/মাস"
                value={flightKm}
                max={5000}
                step={50}
                kg={result.flightKg}
                onChange={setFlightKm}
              />
              <SliderField
                icon={<Footprints size={16} />}
                label="হাঁটা বা সাইকেল"
                unit="km/মাস"
                value={activeKm}
                max={500}
                step={5}
                kg={0}
                hint={activeKm > 0 ? `গাড়ির বদলে ~${bn(result.avoidedByWalkingKg)} kg সাশ্রয়` : undefined}
                onChange={setActiveKm}
              />
            </div>
          </div>

          <div className="panel mt-16">
            <div className="panel-head">
              <div>
                <span className="eyebrow">ELECTRICITY • KWH / MONTH</span>
                <h3>মাসিক বিদ্যুৎ ব্যবহার</h3>
              </div>
              <span className="tag">{bn(result.electricityPerPersonKg)} kg / জন</span>
            </div>

            <div className="carbon-field-list">
              <SliderField
                icon={<Zap size={16} />}
                label="মোট বিদ্যুৎ খরচ (পুরো পরিবার)"
                unit="kWh/মাস"
                value={kwh}
                max={2000}
                step={10}
                kg={result.electricityTotalKg}
                onChange={setKwh}
              />

              <div className="bill-helper">
                <input
                  type="number"
                  min={0}
                  max={500000}
                  placeholder="বিল (৳) দিয়ে অনুমান করুন, যেমন: 1870"
                  value={billBdt}
                  onChange={(e) => setBillBdt(e.target.value)}
                />
                <button type="button" className="table-btn ok" onClick={applyBillEstimate}>
                  kWh বের করুন
                </button>
              </div>

              <div className="carbon-select-grid">
                <label className="gc-form">
                  <span>বিদ্যুতের উৎস / গ্রিড</span>
                  <select value={grid} onChange={(e) => setGrid(e.target.value as GridSource)}>
                    {GRID_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>{opt.label}</option>
                    ))}
                  </select>
                </label>

                <label className="gc-form">
                  <span><Users size={13} /> পরিবারের সদস্য</span>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    step={1}
                    value={household}
                    onChange={(e) => setHousehold(Math.max(1, Math.min(12, Math.floor(clampNum(e.target.value, 12)) || 1)))}
                  />
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* Right column: Results & insights */}
        <div className="carbon-results">
          <div className="wallet-main carbon-hero-card">
            <span>আপনার আনুমানিক মাসিক নিঃসরণ (জনপ্রতি)</span>
            <div className="wallet-balance">
              <Leaf size={29} />
              <span>{bn(result.perPersonKg, 1)} <small className="carbon-unit">kg CO₂e</small></span>
            </div>
            <p>
              বছরে আনুমানিক <b>{bn(result.annualTonnes, 2)} টন CO₂e</b> • পুরো পরিবার: {bn(result.householdTotalKg, 1)} kg/মাস
            </p>
            <div className="wallet-bottom">
              <span>
                <i className={`carbon-dot ${result.level}`} />
                {result.levelLabel}
              </span>
              <span>লক্ষ্যমাত্রা: &lt; ১৪০ kg/মাস</span>
            </div>
          </div>

          <div className="panel mt-16">
            <span className="eyebrow">BREAKDOWN</span>
            <h3>উৎস অনুযায়ী ভাগ</h3>
            <div className="carbon-split-bar" aria-label="Transport and electricity split">
              <i className="part-transport" style={{ width: `${result.transportShare}%` }} />
              <i className="part-electric" style={{ width: `${result.electricShare}%` }} />
            </div>
            <div className="carbon-legend">
              <div>
                <span className="legend-dot transport" />
                <span>যাতায়াত</span>
                <b>{bn(result.transportKg)} kg ({bnInt(result.transportShare)}%)</b>
              </div>
              <div>
                <span className="legend-dot electric" />
                <span>বিদ্যুৎ (জনপ্রতি)</span>
                <b>{bn(result.electricityPerPersonKg)} kg ({bnInt(result.electricShare)}%)</b>
              </div>
            </div>

            {saved && diffFromSaved !== null && (
              <div className="info-banner mt-12">
                <BookmarkCheck size={15} />
                <span>
                  আগের হিসাব ({saved.savedAt}): <b>{bn(saved.perPersonKg)} kg</b> • পরিবর্তন:{' '}
                  <b className={diffFromSaved <= 0 ? 'green-text' : 'red-text'}>
                    {diffFromSaved > 0 ? '+' : ''}{bn(diffFromSaved)} kg
                  </b>
                </span>
              </div>
            )}

            <button className="primary-btn full" onClick={saveSnapshot}>
              <BookmarkCheck size={15} /> তুলনার জন্য হিসাবটি সেভ করুন
            </button>
          </div>

          <div className="panel mt-16 carbon-offset-card">
            <div className="impact-content">
              <div className="impact-visual">🌳<span>{bnInt(Math.min(result.treesNeeded, 99))}</span></div>
              <div>
                <strong>{bnInt(result.treesNeeded)}টি পূর্ণবয়স্ক গাছ</strong>
                <p>মাসে আপনার এই নিঃসরণ ভারসাম্য করতে আনুমানিক {bnInt(result.treesNeeded)}টি গাছ প্রয়োজন (প্রতিটি পূর্ণবয়স্ক গাছ গড়ে মাসে ~১.৮৩ kg CO₂ শোষণ করে)।</p>
                <button className="text-link" onClick={() => go('trees')}>
                  ভার্চুয়াল বাগানে গাছ লাগান <ArrowUpRight size={15} />
                </button>
              </div>
            </div>
          </div>

          <div className="panel mt-16">
            <span className="eyebrow">REDUCTION TIPS</span>
            <h3><Lightbulb size={16} /> কমানোর পরামর্শ</h3>
            <ul className="carbon-tips">
              {tips.map((tip, i) => (
                <li key={i}>
                  <TreePine size={15} />
                  <span>{tip}</span>
                </li>
              ))}
            </ul>
            <p className="carbon-disclaimer">
              * এটি সচেতনতামূলক আনুমানিক হিসাব (স্ট্যান্ডার্ড গড় ফ্যাক্টরের ওপর ভিত্তি করে)। কোনো কয়েন বা রিওয়ার্ড এতে যুক্ত নয়।
            </p>
          </div>
        </div>
      </div>
    </>
  );
}

function SliderField({
  icon, label, unit, value, max, step, kg, hint, onChange,
}: {
  icon: JSX.Element;
  label: string;
  unit: string;
  value: number;
  max: number;
  step: number;
  kg: number;
  hint?: string;
  onChange: (n: number) => void;
}) {
  return (
    <div className="carbon-field">
      <div className="carbon-field-head">
        <span className="carbon-field-label">{icon} {label}</span>
        <span className={`carbon-field-kg ${kg === 0 ? 'green-text' : ''}`}>
          {kg === 0 && hint ? hint : `${bn(kg)} kg CO₂`}
        </span>
      </div>
      <div className="carbon-field-controls">
        <input
          type="range"
          min={0}
          max={max}
          step={step}
          value={Math.min(value, max)}
          onChange={(e) => onChange(Number(e.target.value))}
        />
        <div className="carbon-num-wrap">
          <input
            type="number"
            min={0}
            max={max * 5}
            step={step}
            value={value}
            onChange={(e) => onChange(clampNum(e.target.value, max * 5))}
          />
          <small>{unit}</small>
        </div>
      </div>
    </div>
  );
}
