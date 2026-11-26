import { AnimatePresence, motion } from 'motion/react';
import { Camera, Check, ChevronLeft, Download, Headphones, MonitorDown, PlusSquare, Share, Sparkles, WifiOff, Zap } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Avatar, Calligraphy, GoogleG, Logo, spring, springBouncy } from '../components/ui';
import { signInWithGoogle, updateProfile, useAuth } from '../lib/auth';
import { haptic, num } from '../lib/hooks';
import { photoUtils, usePhotoPick } from '../lib/photo';
import { installMode, promptInstall, pwaStore, usePWA } from '../lib/pwa';
import './onboarding.css';

const stagger = { hidden: {}, show: { transition: { staggerChildren: 0.07, delayChildren: 0.15 } } };
const rise = { hidden: { opacity: 0, y: 18, filter: 'blur(6px)' }, show: { opacity: 1, y: 0, filter: 'blur(0px)', transition: spring } };

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="ob">
      <div className="ob-sky" />
      <Calligraphy variant="tall" opacity={0.075} />
      <motion.div className="ob-inner" variants={stagger} initial="hidden" animate="show" exit={{ opacity: 0, scale: 0.98, filter: 'blur(8px)', transition: { duration: 0.25 } }}>
        {children}
      </motion.div>
    </div>
  );
}

// ——— 1. Install ———
export function InstallScreen({ onSkip }: { onSkip: () => void }) {
  const hasPrompt = usePWA((s) => !!s.prompt);
  const mode = hasPrompt ? 'native' : installMode();
  const [busy, setBusy] = useState(false);
  const flow = usePWA((s) => s.flow);
  return (
    <Shell>
      <AnimatePresence>{flow && <Installing done={flow === 'done'} onContinue={() => { pwaStore.set({ flow: null }); onSkip(); }} />}</AnimatePresence>
      <motion.div variants={rise} className="ob-hero">
        <motion.div initial={{ scale: 0.6, rotate: -8 }} animate={{ scale: 1, rotate: 0 }} transition={{ ...springBouncy, delay: 0.1 }}>
          <Logo size={96} />
        </motion.div>
      </motion.div>
      <motion.h1 variants={rise} className="t-display ob-title">
        ثبّت التطبيق
        <br />
        <span className="ob-gold">لتجربة أسرع</span>
      </motion.h1>
      <motion.p variants={rise} className="t-body ob-sub">
        يفتح فورًا من الشاشة الرئيسية، ويعمل دون اتصال، وتتحكم بالمحاضرة من شاشة القفل.
      </motion.p>

      <motion.div variants={rise} className="ob-perks">
        {([
          [Zap, 'فتح فوري'],
          [Headphones, 'تحكم من شاشة القفل'],
          [WifiOff, 'استماع دون إنترنت'],
        ] as const).map(([I, t]) => (
          <div key={t} className="ob-perk">
            <I size={15} color="var(--blue)" />
            {t}
          </div>
        ))}
      </motion.div>

      <motion.div variants={rise} className="ob-actions">
        {mode === 'native' && (
          <button
            className="btn btn-primary ob-cta"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              haptic();
              await promptInstall(); // accepted → «يتم التحميل» overlay takes over
              setBusy(false);
            }}
          >
            <Download size={20} /> تثبيت التطبيق
          </button>
        )}
        {mode === 'ios' && <IOSSteps />}
        {mode === 'safari-mac' && (
          <div className="ob-steps card">
            <Step n={1} icon={<MonitorDown size={18} />}>
              من شريط القوائم اختر <b>ملف ← إضافة إلى Dock</b>
            </Step>
          </div>
        )}
        {mode === 'none' && <p className="t-small" style={{ textAlign: 'center' }}>افتح الموقع في Chrome أو Edge أو Safari لتثبيته كتطبيق.</p>}
        <button className="btn btn-text ob-skip" onClick={onSkip}>
          المتابعة في المتصفح <ChevronLeft size={16} />
        </button>
      </motion.div>
    </Shell>
  );
}

/** «يتم التحميل» → «تم التثبيت» overlay */
function Installing({ done, onContinue }: { done: boolean; onContinue: () => void }) {
  useEffect(() => {
    if (done) haptic(20);
  }, [done]);
  const R = 66, C = 2 * Math.PI * R;
  return (
    <motion.div className="ins" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.25 } }}>
      <motion.div className="ins-card" initial={{ y: 40, scale: 0.94, opacity: 0 }} animate={{ y: 0, scale: 1, opacity: 1 }} transition={springBouncy}>
        <div className="ins-stage">
          <svg className={`ins-ring ${done ? '' : 'is-spin'}`} width="152" height="152" viewBox="0 0 152 152" aria-hidden>
            <defs>
              <linearGradient id="insg" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#F1D77A" />
                <stop offset="1" stopColor="#1F3FF4" />
              </linearGradient>
            </defs>
            <circle cx="76" cy="76" r={R} fill="none" stroke="var(--line-2)" strokeWidth="5" />
            <motion.circle
              cx="76" cy="76" r={R} fill="none" stroke="url(#insg)" strokeWidth="5" strokeLinecap="round"
              strokeDasharray={C}
              animate={{ strokeDashoffset: done ? 0 : C * 0.72 }}
              transition={done ? { type: 'spring', duration: 0.7, bounce: 0 } : { duration: 0.4 }}
            />
          </svg>
          <motion.div animate={done ? { scale: [1, 1.08, 1] } : { scale: [1, 0.96, 1] }} transition={done ? { duration: 0.45 } : { repeat: Infinity, duration: 1.6, ease: 'easeInOut' }}>
            <Logo size={92} />
          </motion.div>
          <AnimatePresence>
            {done && (
              <motion.span className="ob-w-check ins-check" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', duration: 0.5, bounce: 0.5, delay: 0.25 }}>
                <svg width="22" height="22" viewBox="0 0 24 24">
                  <motion.path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.4, duration: 0.3 }} />
                </svg>
              </motion.span>
            )}
          </AnimatePresence>
        </div>
        <AnimatePresence mode="wait">
          {done ? (
            <motion.div key="d" className="ins-text" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
              <h2 className="t-title">تم التثبيت</h2>
              <p className="t-body">افتح «الدعاة» من الشاشة الرئيسية أو قائمة التطبيقات.</p>
              <button className="btn btn-primary ob-cta" onClick={onContinue}>
                المتابعة <ChevronLeft size={18} />
              </button>
            </motion.div>
          ) : (
            <motion.div key="i" className="ins-text" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}>
              <h2 className="t-title">
                يتم التحميل
                <span className="ins-dots"><i>.</i><i>.</i><i>.</i></span>
              </h2>
              <p className="t-body">يُثبَّت التطبيق على جهازك، لحظات قليلة.</p>
              <div className="ins-bar"><span /></div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </motion.div>
  );
}

function Step({ n, icon, children }: { n: number; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="ob-step">
      <span className="ob-step-n">{n.toLocaleString('ar-EG')}</span>
      <span className="ob-step-t">{children}</span>
      <span className="ob-step-i">{icon}</span>
    </div>
  );
}

function IOSSteps() {
  return (
    <div className="ob-steps card">
      <Step n={1} icon={<Share size={18} />}>
        اضغط زر <b>المشاركة</b> في شريط Safari
      </Step>
      <Step n={2} icon={<PlusSquare size={18} />}>
        اختر <b>إضافة إلى الشاشة الرئيسية</b>
      </Step>
      <Step n={3} icon={<Check size={18} />}>
        افتح التطبيق من أيقونة <b>الدعاة</b>
      </Step>
      <motion.div className="ob-arrow" animate={{ y: [0, 8, 0] }} transition={{ repeat: Infinity, duration: 1.6, ease: 'easeInOut' }} aria-hidden>
        ↓
      </motion.div>
    </div>
  );
}

// ——— 2. Sign in ———
export function SignInScreen() {
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [busy, setBusy] = useState(false);
  const error = useAuth((s) => s.error);
  return (
    <Shell>
      <motion.div variants={rise} className="ob-hero ob-hero-sm">
        <Logo size={64} />
      </motion.div>
      <motion.div variants={rise} className="ob-seg" role="tablist">
        {(['in', 'up'] as const).map((m) => (
          <button key={m} role="tab" aria-selected={mode === m} className="ob-seg-b" onClick={() => setMode(m)}>
            {mode === m && <motion.span layoutId="seg" className="ob-seg-bg" transition={spring} />}
            <span>{m === 'in' ? 'تسجيل الدخول' : 'حساب جديد'}</span>
          </button>
        ))}
      </motion.div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={mode} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.2 }}>
          <h1 className="t-display ob-title">{mode === 'in' ? 'مرحبًا بعودتك' : 'ابدأ رحلة طلب العلم'}</h1>
          <p className="t-body ob-sub">{mode === 'in' ? 'سجّل الدخول لمتابعة محاضراتك وملاحظاتك.' : 'أنشئ حسابك في ثوانٍ باستخدام حساب Google.'}</p>
        </motion.div>
      </AnimatePresence>
      <Hadith />
      <motion.div variants={rise} className="ob-actions">
        <button
          className="btn btn-ghost ob-cta ob-google"
          disabled={busy}
          onClick={async () => {
            haptic();
            setBusy(true);
            await signInWithGoogle();
            setBusy(false);
          }}
        >
          {busy ? <span className="ob-spin" /> : <GoogleG />}
          {mode === 'in' ? 'المتابعة بحساب Google' : 'إنشاء حساب بـ Google'}
        </button>
        <AnimatePresence>
          {error && (
            <motion.p className="ob-error" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
              {error}
            </motion.p>
          )}
        </AnimatePresence>
        <p className="t-small ob-legal">بالمتابعة فإنك توافق على استخدام بياناتك الأساسية (الاسم والصورة والبريد) لإدارة حسابك فقط.</p>
      </motion.div>
    </Shell>
  );
}

/** The empty middle of the sign-in screen: one hadith on seeking knowledge, no card — just the words.
 *  Text copied from sunnah.com (Sahih Muslim 2699a, the part about knowledge); never edit it from memory. */
const HADITH = 'مَنْ سَلَكَ طَرِيقًا يَلْتَمِسُ فِيهِ عِلْمًا، سَهَّلَ اللَّهُ لَهُ بِهِ طَرِيقًا إِلَى الْجَنَّةِ';
const words = { hidden: {}, show: { transition: { staggerChildren: 0.045, delayChildren: 0.45 } } };
const word = { hidden: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0, transition: { type: 'spring' as const, duration: 0.6, bounce: 0 } } };
function Hadith() {
  return (
    <motion.figure variants={rise} className="ob-hadith">
      <span className="ob-h-kicker">قال رسول الله ﷺ</span>
      <motion.blockquote className="ob-h-text" variants={words} initial="hidden" animate="show" cite="https://sunnah.com/muslim:2699a">
        <span className="ob-h-q" aria-hidden>«</span>
        {HADITH.split(' ').map((w, i) => (
          <motion.span key={i} variants={word} className="ob-h-w">
            {w}{' '}
          </motion.span>
        ))}
        <span className="ob-h-q" aria-hidden>»</span>
      </motion.blockquote>
      <figcaption className="ob-h-src">
        <i className="ob-h-line" aria-hidden />
        رواه مسلم (٢٦٩٩)
        <i className="ob-h-line" aria-hidden />
      </figcaption>
    </motion.figure>
  );
}

// ——— 3. Profile card ———
export function ProfileScreen({ onDone }: { onDone: () => void }) {
  const user = useAuth((s) => s.user)!;
  const [name, setName] = useState(user.name);
  const [photo, setPhoto] = useState(user.photo);
  const [busy, setBusy] = useState(false);
  // ~15–30KB data URL: stored inside the user doc (no Storage cost)
  const pick = usePhotoPick(async (c) => setPhoto((await photoUtils()).canvasToDataUrl(c)), { size: 256, title: 'صورتك الشخصية' });
  return (
    <Shell>
      {pick.node}
      <motion.p variants={rise} className="t-small ob-kicker">
        <Sparkles size={14} /> خطوة أخيرة
      </motion.p>
      <motion.h1 variants={rise} className="t-display ob-title">
        هذا أنت؟
      </motion.h1>
      <motion.div variants={rise} className="ob-profile card" initial={{ opacity: 0, y: 30, rotateX: 12 }} animate={{ opacity: 1, y: 0, rotateX: 0 }} transition={{ ...springBouncy, delay: 0.2 }}>
        <div className="ob-profile-band">
          <Calligraphy variant="corner" color="#fff" opacity={0.16} size="240%" />
        </div>
        <button className="ob-avatar" onClick={pick.open} aria-label="تغيير الصورة">
          <Avatar src={photo} size={104} ring />
          <span className="ob-avatar-cam">
            <Camera size={16} />
          </span>
        </button>
        <label className="ob-field">
          <span className="t-small">الاسم الظاهر</span>
          <input className="input" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
        </label>
        <p className="t-small" style={{ margin: 0 }}>{user.email}</p>
      </motion.div>
      <motion.div variants={rise} className="ob-actions">
        <button
          className="btn btn-primary ob-cta"
          disabled={busy || !name.trim()}
          onClick={async () => {
            haptic(12);
            setBusy(true);
            try {
              if (name.trim() !== user.name || photo !== user.photo) await updateProfile({ name: name.trim(), photo });
            } finally {
              setBusy(false);
            }
            onDone();
          }}
        >
          متابعة <ChevronLeft size={18} />
        </button>
      </motion.div>
    </Shell>
  );
}

// ——— 4. "You're in" ———
export function WelcomeScreen({ onDone }: { onDone: () => void }) {
  const user = useAuth((s) => s.user)!;
  useEffect(() => {
    const t1 = setTimeout(() => haptic(18), 650);
    const t2 = setTimeout(onDone, 2300);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [onDone]);
  const parts = Array.from({ length: 18 }, (_, i) => {
    const a = (i / 18) * Math.PI * 2;
    const d = 120 + (i % 3) * 34;
    return { x: Math.cos(a) * d, y: Math.sin(a) * d, gold: i % 2 === 0, s: 6 + (i % 4) * 3 };
  });
  return (
    <motion.div className="ob ob-welcome" exit={{ opacity: 0, scale: 1.08, filter: 'blur(10px)', transition: { duration: 0.45, ease: [0.4, 0, 0.2, 1] } }}>
      <div className="ob-sky" />
      <Calligraphy variant="tall" opacity={0.08} />
      <div className="ob-w-center">
        <div className="ob-w-stage">
          {parts.map((p, i) => (
            <motion.span
              key={i}
              className="ob-w-dot"
              style={{ width: p.s, height: p.s, margin: -p.s / 2, background: p.gold ? 'var(--gold)' : 'var(--blue)' }}
              initial={{ x: 0, y: 0, opacity: 0, scale: 0 }}
              animate={{ x: p.x, y: p.y, opacity: [0, 1, 0], scale: [0, 1.2, 0.6] }}
              transition={{ delay: 0.62, duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
            />
          ))}
          <svg width="168" height="168" viewBox="0 0 168 168" className="ob-w-ring" aria-hidden>
            {/* no Motion `rotate` on the circle: an SVG child's transform-origin is measured by Motion a frame or more after
                mount, so on slow phones the ring first spun around the svg's corner (offset) and then snapped into place.
                The svg itself is turned with plain CSS (.ob-w-ring) so the stroke starts at 12 o'clock. */}
            <motion.circle cx="84" cy="84" r="78" fill="none" stroke="url(#wg)" strokeWidth="5" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.7, ease: [0.65, 0, 0.35, 1] }} />
            <defs>
              <linearGradient id="wg" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#F1D77A" />
                <stop offset="1" stopColor="#1F3FF4" />
              </linearGradient>
            </defs>
          </svg>
          <motion.div initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ ...springBouncy, delay: 0.1 }}>
            <Avatar src={user.photo} size={140} />
          </motion.div>
          <motion.span className="ob-w-check" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', duration: 0.5, bounce: 0.5, delay: 0.62 }}>
            <svg width="22" height="22" viewBox="0 0 24 24">
              <motion.path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.8, duration: 0.35 }} />
            </svg>
          </motion.span>
        </div>
        <motion.h1 className="t-display" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: 0.85 }} style={{ margin: '28px 0 6px', textAlign: 'center' }}>
          أهلًا بك، {user.name.split(' ')[0]}
        </motion.h1>
        <motion.p className="t-body" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.05 }} style={{ margin: 0, textAlign: 'center' }}>
          أنت الآن في رحاب مجالس العلم
        </motion.p>
      </div>
    </motion.div>
  );
}
