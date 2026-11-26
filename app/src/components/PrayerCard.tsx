import { CloudSun, LocateFixed, MapPin, Moon, Sun, Sunrise, Sunset } from 'lucide-react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useGlide, useScreenActive } from '../lib/anim';
import { useMinute, useNow } from '../lib/hooks';
import { weekdayAr } from '../lib/format';
import { computeToday, ensurePrayer, locate, usePrayer, type PrayerKey, type Today } from '../lib/prayer';
import { Calligraphy } from './ui';
import './prayer.css';

const ICON: Record<PrayerKey, typeof Sun> = { Fajr: Moon, Sunrise, Dhuhr: Sun, Asr: CloudSun, Maghrib: Sunset, Isha: Moon };
const two = (n: number) => String(n).padStart(2, '0');
const toAr = (s: string) => s.replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[+d]);
const clock = (d: Date) => toAr(`${d.getHours() % 12 || 12}:${two(d.getMinutes())}`);
const ampm = (d: Date) => (d.getHours() < 12 ? 'ص' : 'م');

/** shared: today's times + "use my location" action. Re-renders once a MINUTE (prayer times are whole minutes);
 *  only <Countdown> below ticks every second, and nothing ticks while the page is hidden or covered. */
function usePrayerNow() {
  const month = usePrayer((s) => s.month);
  const place = usePrayer((s) => s.place);
  const error = usePrayer((s) => s.error);
  const active = useScreenActive();
  const minuteKey = useMinute(active);
  const [locating, setLocating] = useState(false);
  useEffect(() => {
    ensurePrayer();
  }, []);
  const now = useMemo(() => new Date(), [minuteKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const today = useMemo(() => computeToday(month, now), [month, now]);
  const relocate = async () => {
    setLocating(true);
    try {
      await locate();
    } catch {
      /* denied → keep city */
    }
    setLocating(false);
  };
  return { today, now, place, error, locating, relocate };
}

function countdown(today: Today, now: Date) {
  const left = Math.max(0, today.next.at.getTime() - now.getTime());
  const h = Math.floor(left / 3600000), m = Math.floor((left % 3600000) / 60000), s = Math.floor((left % 60000) / 1000);
  const span = today.next.at.getTime() - today.prev.getTime();
  return { h, m, s, progress: span > 0 ? 1 - left / span : 0, text: h ? `${two(h)}:${two(m)}:${two(s)}` : `${two(m)}:${two(s)}` };
}

/** One rolling digit: the new one drops in while the old one falls away — two tiny CSS animations (prayer.css),
 *  no JS per frame (this runs every second for as long as the home screen is open). */
function Roll({ d }: { d: string }) {
  const st = useRef({ cur: d, old: null as string | null, gen: 0 });
  if (st.current.cur !== d) st.current = { cur: d, old: st.current.cur, gen: st.current.gen + 1 };
  const { old, gen } = st.current;
  return (
    <>
      {old != null && (
        <span key={`o${gen}`} className="pc-roll-out" aria-hidden>
          {old}
        </span>
      )}
      <span key={`n${gen}`} className={gen ? 'pc-roll-in' : undefined}>
        {d}
      </span>
    </>
  );
}

/** the live "time left" — the only part of the prayer card that re-renders every second */
function Countdown({ today, digits = false }: { today: Today; digits?: boolean }) {
  const now = useNow(1000, useScreenActive());
  const text = toAr(countdown(today, now).text);
  if (!digits) return <>{text}</>;
  return (
    <>
      {text.split('').map((d, k) => (
        <span key={k} className={d === ':' ? 'pc-colon' : 'pc-digit'}>
          {d === ':' ? ':' : <Roll d={d} />}
        </span>
      ))}
    </>
  );
}

/** Desktop sidebar: next prayer with countdown, then the day's six times as a quiet list. */
export const PrayerPanel = memo(function PrayerPanel() {
  const { today, now, place, error, locating, relocate } = usePrayerNow();
  const weekday = weekdayAr(now);
  return (
    <section className="pp" aria-label="مواقيت الصلاة">
      <div className="pp-head">
        <b>مواقيت الصلاة</b>
        <button className="pp-place" onClick={relocate} aria-label="تحديد موقعي" title="استخدم موقعي الحالي">
          {locating ? <span className="pc-spin pp-spin" /> : place.kind === 'coords' ? <MapPin size={12} /> : <LocateFixed size={12} />}
          {place.label}
        </button>
      </div>
      {!today ? (
        error ? <p className="pp-err">{error}</p> : <div className="skeleton" style={{ height: 210 }} />
      ) : (
        <PrayerPanelBody today={today} now={now} weekday={weekday} />
      )}
    </section>
  );
});

function PrayerPanelBody({ today, now, weekday }: { today: Today; now: Date; weekday: string }) {
  const { h, m, progress } = countdown(today, now);
  const NextIcon = ICON[today.next.key];
  const pill = useGlide<HTMLSpanElement>(today.next.key, 's60-b20');
  return (
    <>
      <div className="pp-date t-num">
        <span>{weekday}</span>
        <span>{today.hijri}</span>
      </div>
      <div className="pp-next">
        <Calligraphy variant="corner" color="#fff" opacity={0.12} size="260%" />
        <div className="pp-next-row">
          <span className="pc-ic"><NextIcon size={16} strokeWidth={2.3} /></span>
          <span className="pp-next-t">
            <span className="pp-k">الصلاة القادمة</span>
            <b>{today.next.name}</b>
          </span>
          <span className="pp-count t-num" aria-label={`متبقٍ ${h} ساعة و ${m} دقيقة`}>
            <span className="pp-k">بعد</span>
            <bdi dir="ltr"><Countdown today={today} /></bdi>
          </span>
        </div>
        <div className="pc-bar pp-bar" aria-hidden>
          <div className="pc-bar-fill" style={{ transform: `scaleX(${progress})` }} />
        </div>
      </div>
      <ol className="pp-list">
        {today.list.map((p) => {
          const active = p.key === today.next.key && p.at.getDate() === today.next.at.getDate();
          const passed = p.at < now && !active;
          return (
            <li key={p.key} className={`pp-item ${active ? 'is-next' : ''} ${passed ? 'is-past' : ''}`} aria-current={active ? 'time' : undefined}>
              {active && <span ref={pill} className="pp-item-bg" />}
              <span>{p.name}</span>
              <span className="t-num">
                {clock(p.at)} <small>{ampm(p.at)}</small>
              </span>
            </li>
          );
        })}
      </ol>
    </>
  );
}

/** Compact prayer strip: next prayer + live countdown on one line, the six times underneath. */
export const PrayerCard = memo(function PrayerCard({ wide = false }: { wide?: boolean }) {
  const { today, now, place, error, locating, relocate } = usePrayerNow();
  const pill = useGlide<HTMLSpanElement>(today?.next.key, 's60-b20');

  if (!today)
    return (
      <div className={`pc ${wide ? 'pc-wide' : ''}`}>
        <div className="pc-body">{error ? <p className="pc-kicker" style={{ margin: 0 }}>{error}</p> : <div className="skeleton" style={{ height: 70, opacity: 0.25 }} />}</div>
      </div>
    );

  const { h, m, progress } = countdown(today, now);
  const NextIcon = ICON[today.next.key];

  return (
    <section className={`pc a-pc ${wide ? 'pc-wide' : ''}`}>
      <Calligraphy variant="corner" color="#fff" opacity={0.13} size="230%" />
      <div className="pc-body">
        <div className="pc-row">
          <div className="pc-next">
            <span className="pc-ic"><NextIcon size={18} strokeWidth={2.3} /></span>
            <div className="pc-next-t">
              <span className="pc-kicker">
                الصلاة القادمة ·{' '}
                <button
                  className="pc-place"
                  onClick={relocate}
                  aria-label="تحديد موقعي"
                >
                  {locating ? <span className="pc-spin" /> : place.kind === 'coords' ? <MapPin size={11} /> : <LocateFixed size={11} />}
                  {place.label}
                </button>
              </span>
              <span className="pc-name">
                <span key={today.next.key}>{today.next.name}</span>
                <span className="pc-at t-num">{clock(today.next.at)} {ampm(today.next.at)}</span>
              </span>
            </div>
          </div>
          <div className="pc-count t-num" aria-label={`متبقٍ ${h} ساعة و ${m} دقيقة`}>
            <span className="pc-count-l">بعد</span>
            <bdi dir="ltr" className="pc-digits">
              <Countdown today={today} digits />
            </bdi>
          </div>
        </div>

        <div className="pc-bar" aria-hidden>
          <div className="pc-bar-fill" style={{ transform: `scaleX(${progress})` }} />
        </div>

        <div className="pc-list">
          {today.list.map((p) => {
            const active = p.key === today.next.key && p.at.getDate() === today.next.at.getDate();
            const passed = p.at < now && !active;
            return (
              <div key={p.key} className={`pc-item ${active ? 'is-next' : ''} ${passed ? 'is-past' : ''}`}>
                {active && <span ref={pill} className="pc-item-bg" />}
                <span className="pc-item-n">{p.name}</span>
                <span className="pc-item-t t-num">{clock(p.at)}</span>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
});
