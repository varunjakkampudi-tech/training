import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { compareTokenContracts, decideCanary, validateVersionBump } from '../lib/release.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const plan = JSON.parse(await readFile(path.join(root, 'release-plan.json'), 'utf8'));
const change = compareTokenContracts(plan.baselineContract, plan.candidateContract);
validateVersionBump(change, plan.stableVersion, plan.candidateVersion);
const themes = structuredClone(plan.themes);
const failure = process.argv.find(argument => argument.startsWith('--fail='));
if (failure) {
  const theme = failure.slice('--fail='.length);
  if (!themes[theme]) throw new Error('Unknown theme: ' + theme);
  themes[theme].focusContrast = false;
}
const decision = decideCanary({ stableVersion: plan.stableVersion, candidateVersion: plan.candidateVersion, themes });
console.log(JSON.stringify({ change, decision, published: false }, null, 2));
