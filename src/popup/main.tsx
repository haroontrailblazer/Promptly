import { createRoot } from 'react-dom/client';
import App from './App';
import '../design/tokens.css';
import '../design/components.css';
import './index.css';

createRoot(document.getElementById('root')!).render(<App mode="popup" />);
