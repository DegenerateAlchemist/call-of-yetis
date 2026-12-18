import '@fontsource/bowlby-one/latin-400.css';
import '@fontsource/overpass/latin-600.css';
import '@fontsource/overpass/latin-700.css';
import '@fontsource/overpass/latin-800.css';
import { createRoot } from 'react-dom/client';
import App from './App';
import './ui/styles/base.css';
import './ui/styles/screens.css';
import './ui/styles/hud.css';
import './ui/styles/touch.css';
import './ui/styles/pass.css';

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => void navigator.serviceWorker.register('/sw.js').catch(() => {}));
}

createRoot(document.getElementById('root')!).render(<App />);
