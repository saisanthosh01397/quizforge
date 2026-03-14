import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Seed API key from environment into localStorage so it's always available
const envApiKey = process.env.GEMINI_API_KEY;
if (envApiKey && !localStorage.getItem('quiz_gemini_api_key')) {
  localStorage.setItem('quiz_gemini_api_key', envApiKey);
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
