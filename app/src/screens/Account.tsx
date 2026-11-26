import { Camera, ChevronLeft, Download, Pencil, LocateFixed, LogOut, MapPin, Moon, Shield, Sun, SunMoon } from 'lucide-react';
import { useState } from 'react';
import { Avatar, Calligraphy, Pill } from '../components/ui';
import { authStore, isAdmin, signOut, updateProfile, useAuth } from '../lib/auth';
import { lsGet, lsSet } from '../lib/kv';
import { CITIES, locate, setPlace, usePrayer } from '../lib/prayer';
import { isStandalone, installMode, promptInstall } from '../lib/pwa';
import { switchTab } from '../lib/router';
import { useGlide } from '../lib/anim';
import { photoUtils, usePhotoPick } from '../lib/photo';
import './screens.css';

type Theme = 'system' | 'light' | 'dark';
const BAR = { light: '#F3F6FD', dark: '#070D24' };
const darkMq = typeof matchMedia !== 'undefined' ? matchMedia('(prefers-color-scheme: dark)') : null;
let current: Theme = 'system';
/** Status bar / PWA title bar colour = page background of the *effective* theme (both <meta theme-color> tags,
 * so the media-query one the browser picks is overwritten too when the user forces light/dark). */
function syncBar() {
  const dark = current === 'dark' || (current === 'system' && !!darkMq?.matches);
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', current === 'system' ? (m.getAttribute('media')?.includes('dark') ? BAR.dark : BAR.light) : dark ? BAR.dark : BAR.light));
}
darkMq?.addEventListener('change', syncBar);
export function applyTheme(t: Theme) {
  current = t;
  if (t === 'system') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', t);
  syncBar();
}

export function Account() {
  const user = useAuth((s) => s.user);
  const admin = useAuth(isAdmin);
  const sup = useAuth((s) => s.superAdmin);
  const place = usePrayer((s) => s.place);
  const [theme, setTheme] = useState<Theme>(() => lsGet('theme', 'system'));
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(user?.name ?? '');
  const pill = useGlide<HTMLSpanElement>(theme);
  const photo = usePhotoPick(async (c) => {
    const u = authStore.get().user;
    if (!u) return;
    const { canvasToDataUrl } = await photoUtils();
    await updateProfile({ name: u.name, photo: canvasToDataUrl(c) });
  }, { size: 256, title: 'الصورة الشخصية' });
  if (!user) return null;

  return (
    <div className="scr">
      <header className="pg-head">
        <h1 className="t-display">حسابي</h1>
      </header>
      <div className="pg-sec card a-soft-y10" style={{ overflow: 'hidden', position: 'relative' }}>
        <div style={{ position: 'absolute', inset: '0 0 auto', height: 64, background: 'linear-gradient(135deg,#2e55e6,var(--navy))', color: '#fff', overflow: 'hidden' }}>
          <Calligraphy variant="loop" color="#fff" opacity={0.22} style={{ ['--tile-w' as string]: '360px', ['--loop-dur' as string]: '30s' }} />
        </div>
        <div style={{ position: 'relative', padding: '22px 18px 16px', display: 'flex', alignItems: 'flex-start', gap: 14 }}>
          <button className="acc-avatar tap" onClick={photo.open} aria-label="تغيير الصورة الشخصية">
            <Avatar src={user.photo} size={84} ring />
            <span className="acc-cam"><Camera size={14} /></span>
          </button>
          {/* text starts below the band (64px) so it always sits on the card surface */}
          <div style={{ flex: 1, minWidth: 0, paddingTop: 52 }}>
            {editing ? (
              <input
                className="input"
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                onBlur={() => {
                  setEditing(false);
                  if (name.trim() && name.trim() !== user.name) updateProfile({ name: name.trim(), photo: user.photo });
                }}
                style={{ height: 42, fontWeight: 700 }}
              />
            ) : (
              <button className="t-head" onClick={() => setEditing(true)} aria-label="تعديل الاسم" style={{ display: 'flex', alignItems: 'center', gap: 6, maxWidth: '100%', textAlign: 'start' }}>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{user.name}</span>
                <Pencil size={14} color="var(--ink-3)" style={{ flex: 'none' }} />
              </button>
            )}
            <div className="t-small" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{user.email}</div>
          </div>
          {admin && <span style={{ alignSelf: 'flex-end', paddingBottom: 6 }}><Pill tone="gold">{sup ? 'المشرف العام' : 'مشرف'}</Pill></span>}
        </div>
      </div>

      {admin && (
        <div className="pg-sec card row-list">
          <button className="row" onClick={() => switchTab({ name: 'admin' })}>
            <span className="row-ic" style={{ background: 'var(--gold)' }}><Shield size={17} /></span>
            <span className="row-t">لوحة الإدارة<span className="row-sub">رفع المحاضرات، المحاضرون، الأعضاء</span></span>
            <ChevronLeft size={18} color="var(--ink-3)" />
          </button>
        </div>
      )}

      <div className="pg-sec card row-list">
        <button className="row" onClick={photo.open}>
          <span className="row-ic" style={{ background: '#7a5cff' }}><Camera size={17} /></span>
          <span className="row-t">تغيير الصورة الشخصية<span className="row-sub">اختر صورة ثم حرّكها وكبّرها ودوّرها</span></span>
          <ChevronLeft size={18} color="var(--ink-3)" />
        </button>
      </div>
      {photo.node}

      <p className="t-small" style={{ margin: '18px 32px 6px', fontWeight: 700 }}>مواقيت الصلاة</p>
      <div className="pg-sec card row-list">
        <button className="row" onClick={() => locate().catch(() => {})}>
          <span className="row-ic" style={{ background: 'var(--blue)' }}><LocateFixed size={17} /></span>
          <span className="row-t">استخدم موقعي الحالي<span className="row-sub">الحالي: {place.label}</span></span>
        </button>
        <div className="row">
          <span className="row-ic" style={{ background: '#5b6cff' }}><MapPin size={17} /></span>
          <span className="row-t">اختر مدينة</span>
          <select
            className="input"
            style={{ width: 'auto', height: 38, padding: '0 12px' }}
            value={place.kind === 'city' ? place.city : ''}
            onChange={(e) => {
              const p = CITIES.find((x) => x.kind === 'city' && x.city === e.target.value);
              if (p) setPlace(p);
            }}
          >
            {place.kind === 'coords' && <option value="">موقعي</option>}
            {CITIES.map((x) => x.kind === 'city' && <option key={x.city} value={x.city}>{x.label}</option>)}
          </select>
        </div>
      </div>

      <p className="t-small" style={{ margin: '18px 32px 6px', fontWeight: 700 }}>المظهر والتطبيق</p>
      <div className="pg-sec card row-list">
        <div className="row">
          <span className="row-ic" style={{ background: '#2a2f45' }}><SunMoon size={17} /></span>
          <span className="row-t">المظهر</span>
          <div className="ob-seg" style={{ margin: 0, width: 'auto', maxWidth: 'none' }}>
            {([['system', 'تلقائي', SunMoon], ['light', 'فاتح', Sun], ['dark', 'داكن', Moon]] as const).map(([k, label]) => (
              <button
                key={k}
                className="ob-seg-b"
                aria-selected={theme === k}
                style={{ padding: '0 12px', height: 34, fontSize: 13 }}
                onClick={() => {
                  setTheme(k);
                  lsSet('theme', k);
                  applyTheme(k);
                }}
              >
                {theme === k && <span ref={pill} className="ob-seg-bg" />}
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>
        {!isStandalone() && installMode() !== 'none' && (
          <button className="row" onClick={() => promptInstall()}>
            <span className="row-ic" style={{ background: 'var(--ok)' }}><Download size={17} /></span>
            <span className="row-t">تثبيت التطبيق<span className="row-sub">فتح أسرع واستماع دون إنترنت</span></span>
          </button>
        )}
        <button className="row" onClick={() => signOut()} style={{ color: 'var(--danger)' }}>
          <span className="row-ic" style={{ background: 'var(--danger)' }}><LogOut size={17} /></span>
          <span className="row-t">تسجيل الخروج</span>
        </button>
      </div>
      <p className="t-small" style={{ textAlign: 'center', margin: '24px 0' }}>
        جمعية الدعاة الخيرية · الإصدار ٠٫١
        <br />
        رقم البناء <bdi dir="ltr" className="t-num">{__BUILD__}</bdi>
      </p>
    </div>
  );
}
