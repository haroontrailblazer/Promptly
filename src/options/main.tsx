import { createRoot } from 'react-dom/client';
import App from '../popup/App';
import '../design/tokens.css';
import '../design/components.css';
import '../popup/index.css';

createRoot(document.getElementById('root')!).render(<App mode="page" />);
