// Local simulation, not an ECS emulator. No credentials, packages, or cloud resources.
export function decideRelease({candidate, previous, results, migrationCompatible}) {
  if (!candidate || !previous || candidate === previous) throw new TypeError('Supply two distinct image digests');
  if (!Array.isArray(results) || results.length === 0) throw new TypeError('Smoke evidence is required');
  if (!results.every(result => typeof result === 'boolean')) throw new TypeError('Smoke evidence must be boolean');
  if (typeof migrationCompatible !== 'boolean') throw new TypeError('Record migration compatibility explicitly');
  if (results.every(Boolean)) return {decision: 'promote', image: candidate};
  if (!migrationCompatible) return {decision: 'stop-and-recover', image: null};
  return {decision: 'rollback', image: previous};
}
