import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import AppDialogHost from './components/AppDialogHost.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <>
    <AppDialogHost />
    <App />
  </>
);
