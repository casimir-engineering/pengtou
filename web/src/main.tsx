import { render } from 'preact';
import { App } from './components/App';
import { initSound } from './sound';
import { initTheme } from './lib/theme';
import './styles/index.css';

initSound();
initTheme();

// The server puts a short note for agents inside #app; empty it before the app takes over.
const root = document.getElementById('app')!;
while (root.firstChild) root.removeChild(root.firstChild);
render(<App />, root);
