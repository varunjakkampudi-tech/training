import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareSustainedAdmission } from './sustained-admission.mjs';

test('a bounded local admission service sheds sustained pressure and recovers',
    { timeout: 15_000 }, async (t) => {
  const [failFast, queued] = await compareSustainedAdmission();
  for (const run of [failFast, queued]) {
    assert.deepEqual(run.plannedPhases.map(({ count }) => count), [6, 36, 6]);
    assert.ok(run.peakOutstanding <= run.maxOutstanding);
    assert.equal(run.server.peakActive, run.workers);
    assert.ok(run.server.peakWaiting <= run.waiting);
    assert.equal(run.server.active, 0);
    assert.equal(run.server.waiting, 0);
    assert.equal(run.server.abandonedWaiting, 0);

    let successful = 0;
    let rejected = 0;
    for (const phase of Object.values(run.phases)) {
      const { offered, sent, skippedLate, skippedClientCap } = phase;
      assert.equal(offered, sent + skippedLate + skippedClientCap);
      assert.equal(sent, phase.successful.count + phase.rejected.count);
      assert.equal(phase.rejected.workStarts, 0);
      assert.ok(phase.successful.withinExampleBudget <= phase.successful.count);
      successful += phase.successful.count;
      rejected += phase.rejected.count;
    }
    assert.equal(run.server.admitted, successful);
    assert.equal(run.server.rejected, rejected);
    assert.ok(run.phases.baseline.successful.count > 0);
    assert.ok(run.phases.pressure.successful.count > 0);
    assert.ok(run.phases.pressure.rejected.count > 0);
    assert.ok(run.phases.recovery.successful.count > 0);
    const { recovery, pressure } = run.phases;
    assert.ok(recovery.rejected.count * pressure.sent < pressure.rejected.count * recovery.sent);
    t.diagnostic(JSON.stringify(run));
  }
  assert.equal(failFast.server.peakWaiting, 0);
  assert.ok(queued.server.peakWaiting > 0);
});
