import React from 'react';
import ReactDOM from 'react-dom/client';

import App from './components/App';

// Fake location used for initial testing
const START_POS = { lat: "51.051384", lon: "-0.728487" };
const params = new URLSearchParams(window.location.search);

const root = ReactDOM.createRoot(
  document.getElementById('root')!
);

const testMode = params.get('t') || null;

if (params.get('e')) {
  import('eruda').then(eruda => eruda.default.init());
}

if (params.get('sw') !== '0') {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('svcw.js')
      .then(registration => {
        let serviceWorker;
        if (registration.installing) {
          serviceWorker = registration.installing;
        } else if (registration.waiting) {
          serviceWorker = registration.waiting;
        } else if (registration.active) {
          serviceWorker = registration.active;
        }

      })

      .catch(e => {
        console.error(`Service worker registration failed: ${e}`);
      });
  }
}

root.render(<App fakeLat={testMode ? START_POS.lat : params.get('lat')} fakeLon={testMode ? START_POS.lon : params.get('lon')} />);
