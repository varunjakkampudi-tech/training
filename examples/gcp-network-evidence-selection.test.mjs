import assert from 'node:assert/strict';
import {test} from 'node:test';
import {selectNetworkEvidence} from './gcp-network-evidence-selection.mjs';

test('maps each network incident question to a distinct evidence source and known limit', () => {
  const cases = [
    ['firewall_decision', 'VPC firewall rules logging', /logged rules/u],
    ['sampled_flow', 'VPC Flow Logs', /aggregation/u],
    ['load_balancer_request', 'Cloud Load Balancing request logs', /packet capture/u],
    ['nat_translation', 'Cloud NAT logs and metrics', /does not log every packet/u],
    ['packet_behavior', 'Packet Mirroring to an authorized collector', /payloads/u],
    ['configuration_path', 'Network Intelligence Center Connectivity Tests and Network Analyzer', /not proof/u],
  ];
  for (const [question, source, limit] of cases) {
    const result = selectNetworkEvidence(question);
    assert.equal(result.source, source);
    assert.match(result.limit, limit);
    assert.ok(result.firstCheck.length > 20);
  }
});

test('rejects unknown questions rather than silently selecting a source', () => {
  assert.throws(() => selectNetworkEvidence('guess'), {name: 'TypeError'});
  assert.throws(() => selectNetworkEvidence(null), {name: 'TypeError'});
});
