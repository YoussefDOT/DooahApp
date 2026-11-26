// Prayer times via Aladhan API. One request per MONTH (calendar), cached locally → no network on most opens.
import { lsGet, lsSet } from './kv';
import { createStore, useStore } from './store';

export const PRAYERS = [
  { key: 'Fajr', name: 'الفجر' },
  { key: 'Sunrise', name: 'الشروق' },
  { key: 'Dhuhr', name: 'الظهر' },
  { key: 'Asr', name: 'العصر' },
  { key: 'Maghrib', name: 'المغرب' },
  { key: 'Isha', name: 'العشاء' },
] as const;
export type PrayerKey = (typeof PRAYERS)[number]['key'];

export type Place = { kind: 'coords'; lat: number; lng: number; label: string } | { kind: 'city'; city: string; country: string; label: string };

type Day = { date: string; timings: Record<PrayerKey, string>; hijri: string };
type Month = { key: string; days: Day[] };

export const DEFAULT_PLACE: Place = { kind: 'city', city: 'Cairo', country: 'Egypt', label: 'القاهرة' };

export const prayerStore = createStore<{ place: Place; month: Month | null; loading: boolean; error: string | null }>({
  place: lsGet<Place>('prayer:place', DEFAULT_PLACE),
  month: lsGet<Month | null>('prayer:month', null),
  loading: false,
  error: null,
});
export const usePrayer = <S,>(sel: (s: ReturnType<typeof prayerStore.get>) => S) => useStore(prayerStore, sel);

const placeKey = (p: Place) => (p.kind === 'coords' ? `${p.lat.toFixed(2)},${p.lng.toFixed(2)}` : `${p.city},${p.country}`);
const monthKey = (p: Place, d = new Date()) => `${placeKey(p)}|${d.getFullYear()}-${d.getMonth() + 1}`;
const ddmmyyyy = (d: Date) => `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;

async function fetchMonth(p: Place, d: Date): Promise<Month> {
  const y = d.getFullYear(), m = d.getMonth() + 1;
  const base = 'https://api.aladhan.com/v1';
  const url =
    p.kind === 'coords'
      ? `${base}/calendar/${y}/${m}?latitude=${p.lat}&longitude=${p.lng}`
      : `${base}/calendarByCity/${y}/${m}?city=${encodeURIComponent(p.city)}&country=${encodeURIComponent(p.country)}${p.country === 'Egypt' ? '&method=5' : ''}`;
  const r = await fetch(url);
  if (!r.ok) throw new Error('prayer api ' + r.status);
  const j = await r.json();
  const days: Day[] = j.data.map((x: { date: { gregorian: { date: string }; hijri: { day: string; month: { ar: string }; year: string } }; timings: Record<string, string> }) => ({
    date: x.date.gregorian.date, // DD-MM-YYYY
    timings: Object.fromEntries(PRAYERS.map(({ key }) => [key, x.timings[key].slice(0, 5)])) as Record<PrayerKey, string>,
    hijri: `${Number(x.date.hijri.day).toLocaleString('ar-EG')} ${x.date.hijri.month.ar} ${Number(x.date.hijri.year).toLocaleString('ar-EG', { useGrouping: false })} هـ`,
  }));
  return { key: monthKey(p, d), days };
}

export async function ensurePrayer(force = false) {
  const { place, month } = prayerStore.get();
  const now = new Date();
  // also need next month near month-end (for tomorrow's Fajr)
  if (!force && month?.key === monthKey(place, now) && now.getDate() < 28) return;
  prayerStore.set({ loading: true, error: null });
  try {
    let m = await fetchMonth(place, now);
    if (now.getDate() >= 28) {
      const nx = new Date(now.getFullYear(), now.getMonth() + 1, 1);
      try {
        const m2 = await fetchMonth(place, nx);
        m = { key: m.key, days: [...m.days, ...m2.days] };
      } catch {
        /* fine */
      }
    }
    lsSet('prayer:month', m);
    prayerStore.set({ month: m, loading: false });
  } catch {
    prayerStore.set({ loading: false, error: month ? null : 'تعذّر تحميل المواقيت' });
  }
}

export function setPlace(p: Place) {
  lsSet('prayer:place', p);
  prayerStore.set({ place: p });
  ensurePrayer(true);
}

export function locate(): Promise<void> {
  return new Promise((res, rej) => {
    if (!navigator.geolocation) return rej(new Error('no geo'));
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setPlace({ kind: 'coords', lat: pos.coords.latitude, lng: pos.coords.longitude, label: 'موقعي الحالي' });
        res();
      },
      (e) => rej(e),
      { maximumAge: 6 * 3600 * 1000, timeout: 10000 },
    );
  });
}

export type Today = { list: { key: PrayerKey; name: string; at: Date }[]; next: { key: PrayerKey; name: string; at: Date }; prev: Date; hijri: string };

export function computeToday(month: Month | null, now = new Date()): Today | null {
  if (!month) return null;
  const find = (d: Date) => month.days.find((x) => x.date === ddmmyyyy(d));
  const today = find(now);
  if (!today) return null;
  const toDate = (d: Date, hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number);
    const x = new Date(d);
    x.setHours(h, m, 0, 0);
    return x;
  };
  const list = PRAYERS.map((p) => ({ key: p.key, name: p.name, at: toDate(now, today.timings[p.key]) }));
  const prayersOnly = list.filter((p) => p.key !== 'Sunrise');
  let next = prayersOnly.find((p) => p.at > now);
  let prev: Date;
  if (!next) {
    const tm = new Date(now);
    tm.setDate(tm.getDate() + 1);
    const t2 = find(tm);
    next = { key: 'Fajr', name: 'الفجر', at: t2 ? toDate(tm, t2.timings.Fajr) : new Date(list[0].at.getTime() + 86400000) };
    prev = prayersOnly[prayersOnly.length - 1].at;
  } else {
    const i = prayersOnly.indexOf(next);
    prev = i > 0 ? prayersOnly[i - 1].at : new Date(prayersOnly[prayersOnly.length - 1].at.getTime() - 86400000);
  }
  return { list, next, prev, hijri: today.hijri };
}

export const CITIES: Place[] = [
  { kind: 'city', city: 'Cairo', country: 'Egypt', label: 'القاهرة' },
  { kind: 'city', city: 'Alexandria', country: 'Egypt', label: 'الإسكندرية' },
  { kind: 'city', city: 'Makkah', country: 'Saudi Arabia', label: 'مكة المكرمة' },
  { kind: 'city', city: 'Madinah', country: 'Saudi Arabia', label: 'المدينة المنورة' },
  { kind: 'city', city: 'Riyadh', country: 'Saudi Arabia', label: 'الرياض' },
  { kind: 'city', city: 'Dubai', country: 'United Arab Emirates', label: 'دبي' },
  { kind: 'city', city: 'Kuwait City', country: 'Kuwait', label: 'الكويت' },
  { kind: 'city', city: 'Doha', country: 'Qatar', label: 'الدوحة' },
  { kind: 'city', city: 'Amman', country: 'Jordan', label: 'عمّان' },
  { kind: 'city', city: 'Istanbul', country: 'Turkey', label: 'إسطنبول' },
  { kind: 'city', city: 'London', country: 'United Kingdom', label: 'لندن' },
];
