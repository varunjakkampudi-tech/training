import { decideCanary } from './lib/release.mjs';
import { auditThemes } from './lib/tokens.mjs';

const themes = ['light', 'dark'];
const root = document.documentElement;
const status = document.querySelector('#preview-status');
const results = document.querySelector('#theme-results');
const releaseResult = document.querySelector('#release-result');
let plan;
let tokenData;

function cssValue(value) {
  if (value && typeof value === 'object' && typeof value.hex === 'string') return value.hex;
  if (value && typeof value === 'object' && typeof value.value === 'number') return value.value + value.unit;
  return String(value);
}

function setTheme(name) {
  for (const [path, value] of Object.entries(tokenData.themes[name])) {
    root.style.setProperty('--ds-' + path.replaceAll('.', '-'), cssValue(value));
  }
  root.dataset.theme = name;
  for (const button of document.querySelectorAll('[data-theme-choice]')) {
    button.setAttribute('aria-pressed', String(button.dataset.themeChoice === name));
  }
  status.textContent = name[0].toUpperCase() + name.slice(1) + ' theme loaded. Use Tab to inspect the visible focus ring.';
}

function renderAudit() {
  results.replaceChildren();
  for (const name of themes) {
    const report = tokenData.audit[name];
    const card = document.createElement('section');
    card.className = 'theme-result';
    const heading = document.createElement('h3');
    heading.textContent = name[0].toUpperCase() + name.slice(1) + ' theme · focus width ' + report.focusWidth;
    const list = document.createElement('ul');
    for (const check of report.checks) {
      const item = document.createElement('li');
      item.append(document.createTextNode(check.foreground + ' on ' + check.background + ': ' + check.ratio.toFixed(2) + ':1 (minimum ' + check.minimum + ':1) '));
      const mark = document.createElement('span');
      mark.className = check.pass ? 'pass' : 'fail';
      mark.textContent = check.pass ? 'PASS' : 'FAIL';
      item.append(mark);
      list.append(item);
    }
    card.append(heading, list);
    results.append(card);
  }
}

function showDecision(shouldFail) {
  const candidateThemes = structuredClone(plan.themes);
  if (shouldFail) candidateThemes.dark.focusContrast = false;
  const decision = decideCanary({
    stableVersion: plan.stableVersion,
    candidateVersion: plan.candidateVersion,
    themes: candidateThemes
  });
  if (decision.outcome === 'rollback') {
    releaseResult.textContent = 'ROLLBACK rehearsal: ' + decision.failed.join(', ') + ' failed. Version ' + decision.activeVersion + ' remains active; candidate ' + decision.candidateVersion + ' was not promoted.';
    releaseResult.dataset.outcome = 'rollback';
  } else {
    releaseResult.textContent = 'PROMOTE rehearsal: both theme contexts passed all checks. Candidate ' + decision.activeVersion + ' would be eligible for promotion.';
    releaseResult.dataset.outcome = 'promote';
  }
}

async function start() {
  const responses = await Promise.all([fetch('./tokens.json'), fetch('./release-plan.json')]);
  if (responses.some(response => !response.ok)) throw new Error('Could not load the local token or release fixture.');
  const tokenDocument = await responses[0].json();
  const audit = auditThemes(tokenDocument);
  const themeValues = {};
  for (const name of themes) {
    const prefix = 'theme.' + name + '.';
    themeValues[name] = Object.fromEntries(
      [...audit.result.resolved.entries()]
        .filter(([path]) => path.startsWith(prefix))
        .map(([path, value]) => [path.slice(prefix.length), value])
    );
  }
  tokenData = { themes: themeValues, audit: audit.report };
  plan = await responses[1].json();
  document.querySelector('#stable-version').textContent = plan.stableVersion;
  document.querySelector('#candidate-version').textContent = plan.candidateVersion;
  for (const name of themes) {
    document.querySelector('[data-theme-choice="' + name + '"]').addEventListener('click', () => setTheme(name));
  }
  document.querySelector('#run-canary').addEventListener('click', () => showDecision(false));
  document.querySelector('#fail-dark-canary').addEventListener('click', () => showDecision(true));
  document.querySelector('#focus-preview').addEventListener('click', () => {
    status.textContent = 'Focus preview activated. The focus ring remains visible after keyboard navigation.';
  });
  document.querySelector('#sample-action').addEventListener('click', () => {
    status.textContent = 'Check the theme report for text contrast and focus-ring contrast.';
  });
  renderAudit();
  setTheme('light');
}

start().catch(error => {
  const alert = document.createElement('p');
  alert.className = 'fail';
  alert.setAttribute('role', 'alert');
  alert.textContent = error.message;
  document.querySelector('main').prepend(alert);
});
