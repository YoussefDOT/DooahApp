import '@fontsource-variable/vazirmatn';
import '@fontsource/amiri-quran';
import './styles/springs.css';
import './styles/global.css';
import './styles/anim.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { initPress } from './lib/anim';
import { lsGet } from './lib/kv';
import { applyTheme } from './screens/Account';

applyTheme(lsGet('theme', 'system'));
initPress();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
