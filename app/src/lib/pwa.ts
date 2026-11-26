// Install detection. Chromium: capture beforeinstallprompt. iOS/macOS Safari: manual "Add to Home Screen / Dock" instructions.
import { createStore, useStore } from './store';

type BIP = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };

const ua = navigator.userAgent;
export const platform = {
  ios: /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1),
  android: /Android/.test(ua),
  safariMac: /Macintosh/.test(ua) && /Safari/.test(ua) && !/Chrome|Chromium|Edg|Firefox/.test(ua) && navigator.maxTouchPoints <= 1,
  firefox: /Firefox|FxiOS/.test(ua),
};

export const isStandalone = () =>
  matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: window-controls-overlay)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

/** flow: null → idle; 'installing' → user accepted prompt, waiting for appinstalled; 'done' → installed, waiting for user to continue */
export const pwaStore = createStore<{ prompt: BIP | null; installed: boolean; flow: null | 'installing' | 'done' }>({ prompt: null, installed: isStandalone(), flow: null });
if (import.meta.env.DEV) (window as unknown as { __pwa: typeof pwaStore }).__pwa = pwaStore;
export const usePWA = <S,>(sel: (s: ReturnType<typeof pwaStore.get>) => S) => useStore(pwaStore, sel);

addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  pwaStore.set({ prompt: e as BIP });
});
addEventListener('appinstalled', () => pwaStore.set({ installed: true, prompt: null, flow: pwaStore.get().flow ? 'done' : null }));
matchMedia('(display-mode: standalone)').addEventListener('change', (e) => e.matches && pwaStore.set({ installed: true }));

export async function promptInstall(): Promise<boolean> {
  const p = pwaStore.get().prompt;
  if (!p) return false;
  await p.prompt();
  const { outcome } = await p.userChoice;
  pwaStore.set({ prompt: null });
  if (outcome === 'accepted' && !pwaStore.get().installed) {
    pwaStore.set({ flow: 'installing' });
    // some browsers never fire appinstalled → finish anyway
    setTimeout(() => pwaStore.get().flow === 'installing' && pwaStore.set({ flow: 'done', installed: true }), 12000);
  }
  return outcome === 'accepted';
}

/** which install UI to show */
export function installMode(): 'native' | 'ios' | 'safari-mac' | 'none' {
  if (pwaStore.get().prompt) return 'native';
  if (platform.ios) return 'ios';
  if (platform.safariMac) return 'safari-mac';
  return 'none';
}
