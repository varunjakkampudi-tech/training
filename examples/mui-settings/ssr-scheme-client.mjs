import React from 'react';
import {hydrateRoot} from 'react-dom/client';
import {SchemeApp, scheme} from './ssr-scheme-app.mjs';

const root = document.getElementById('root');
const mode = scheme(root.dataset.initialScheme);
const recovery = [];
globalThis.labHydrationErrors = recovery;
hydrateRoot(root, React.createElement(SchemeApp, {initialMode:mode}), {
  onRecoverableError(error) { recovery.push(error.message); },
});
