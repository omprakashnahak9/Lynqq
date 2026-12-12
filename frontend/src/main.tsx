import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(<App />);

// NOTE: no forced reload on service-worker controllerchange. With
// registerType:'autoUpdate' + skipWaiting + clientsClaim the new worker
// activates immediately, and forcing a reload here made every deploy show
// the loading splash twice (bootstrap splash, then reload splash) —
// especially painful right after login. The running page keeps its bundle
// until the next natural launch/reload, which for PWA installs is every
// cold start, so updates still land promptly without interrupting anyone.
