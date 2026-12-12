import { createRoot } from 'react-dom/client';
import '@fontsource/instrument-serif/400.css';
import '@fontsource/instrument-serif/400-italic.css';
import '@fontsource-variable/bricolage-grotesque/standard.css';
import '@fontsource/fragment-mono/400.css';
import App from './App';
import './styles.css';

createRoot(document.getElementById('root')!).render(<App />);
