import assert from 'node:assert/strict';
import {test} from 'node:test';
import {triageDeploymentAudit} from './gcp-deployment-audit-triage.mjs';

const start = '2026-02-03T10:00:00.000Z';
const end = '2026-02-03T10:10:00.000Z';
const resourceName = 'namespaces/training-observe-demo/services/synthetic-checkout';
const scope = {projectId:'training-observe-demo',resourceName,start,end};
const entry = ({timestamp='2026-02-03T10:04:00.000Z',projectId=scope.projectId,logType='activity',method='google.cloud.run.v2.Services.UpdateService',resource=resourceName,principal='release-bot@example.test'}={}) => ({
  timestamp,
  logName:`projects/${projectId}/logs/cloudaudit.googleapis.com%2F${logType}`,
  resource:{labels:{project_id:projectId}},
  protoPayload:{serviceName:'run.googleapis.com',methodName:method,resourceName:resource,authenticationInfo:{principalEmail:principal}},
});

test('finds only in-scope Cloud Run update activity and retains actor/resource/time', () => {
  const result = triageDeploymentAudit([
    entry(), entry({timestamp:'2026-02-03T10:05:00.000Z',principal:'operator@example.test'}),
    entry({method:'google.cloud.run.v2.Services.GetService',logType:'data_access'}),
    entry({projectId:'other-project'}), entry({timestamp:end}),
  ], scope);
  assert.deepEqual(result.deploymentUpdates, [
    {timestamp:'2026-02-03T10:04:00.000Z',principal:'release-bot@example.test',method:'google.cloud.run.v2.Services.UpdateService',resourceName},
    {timestamp:'2026-02-03T10:05:00.000Z',principal:'operator@example.test',method:'google.cloud.run.v2.Services.UpdateService',resourceName},
  ]);
  assert.equal(result.dataAccessVisibility,'record_observed');
  assert.equal(result.dataAccessReads.length,1);
});

test('keeps a missing Data Access record separate from observed Admin Activity', () => {
  const result = triageDeploymentAudit([entry()], scope);
  assert.equal(result.deploymentUpdates.length,1);
  assert.deepEqual(result.dataAccessReads,[]);
  assert.equal(result.dataAccessVisibility,'no_visible_record');
});

test('does not invent a deployment update when only unrelated activity is present', () => {
  const result = triageDeploymentAudit([entry({method:'google.cloud.run.v2.Services.GetService'})], scope);
  assert.deepEqual(result.deploymentUpdates,[]);
});

test('rejects incomplete scope and invalid time range', () => {
  assert.throws(() => triageDeploymentAudit([], {...scope,projectId:''}), TypeError);
  assert.throws(() => triageDeploymentAudit([], {...scope,end:start}), TypeError);
});
