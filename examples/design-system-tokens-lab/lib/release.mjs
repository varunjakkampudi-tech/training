function versionParts(version) {
  const match = version.match(/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/);
  if (!match) throw new Error('Expected a stable semantic version: ' + version);
  return match.slice(1).map(Number);
}

export function compareTokenContracts(previous, candidate) {
  const added = Object.keys(candidate).filter(path => !Object.hasOwn(previous, path)).sort();
  const removed = Object.keys(previous).filter(path => !Object.hasOwn(candidate, path)).sort();
  const typeChanged = Object.keys(previous).filter(path => Object.hasOwn(candidate, path) && previous[path] !== candidate[path]).sort();
  return { added, removed, typeChanged, breaking: removed.length > 0 || typeChanged.length > 0 };
}

export function validateVersionBump(change, stableVersion, candidateVersion) {
  const stable = versionParts(stableVersion);
  const candidate = versionParts(candidateVersion);
  if (candidate[0] < stable[0]) throw new Error('Candidate major version cannot move backwards');
  if (change.breaking && candidate[0] <= stable[0]) throw new Error('Removing or retyping a public token requires a new major version');
  if (!change.breaking && candidate[0] === stable[0] && candidate[1] <= stable[1]) {
    throw new Error('An additive token contract change needs a higher minor version');
  }
  return { breaking: change.breaking, stableVersion, candidateVersion };
}

export function decideCanary({ stableVersion, candidateVersion, themes }) {
  const requiredThemes = ['light', 'dark'];
  const requiredChecks = ['tokenResolution', 'textContrast', 'focusContrast', 'keyboardFocus'];
  const failed = requiredThemes.flatMap(theme => {
    const checks = themes[theme];
    if (!checks) return [theme + '.theme-not-tested'];
    return requiredChecks.filter(check => checks[check] !== true).map(check => theme + '.' + check);
  });
  if (failed.length) {
    return { outcome: 'rollback', activeVersion: stableVersion, candidateVersion, failed, verified: 'stable version retained; candidate not promoted' };
  }
  return { outcome: 'promote', activeVersion: candidateVersion, candidateVersion, failed: [], verified: 'all theme canary checks passed' };
}
