import assert from 'node:assert/strict';
import {test} from 'node:test';
import {diagnoseSyntheticOpsAgentFlow} from './gcp-ops-agent-triage.mjs';

const healthy = Object.freeze({agent:'running',config:'valid',pipeline:'connected',source:'readable',writeAccess:'allowed',ingestion:'visible'});

test('reports the earliest failing stage in the synthetic collection path', () => {
  const cases = [
    [{...healthy,agent:'missing'}, 'agent_missing'],
    [{...healthy,agent:'stopped',config:'invalid'}, 'agent_stopped'],
    [{...healthy,config:'invalid'}, 'config_invalid'],
    [{...healthy,pipeline:'receiver_missing'}, 'receiver_not_wired'],
    [{...healthy,source:'missing'}, 'source_missing'],
    [{...healthy,source:'unreadable'}, 'source_unreadable'],
    [{...healthy,writeAccess:'denied'}, 'write_access_denied'],
    [{...healthy,writeAccess:'allowed',ingestion:'not_visible'}, 'not_visible_downstream'],
    [healthy, 'observed'],
  ];
  for (const [observation, expected] of cases)
    assert.equal(diagnoseSyntheticOpsAgentFlow(observation).code, expected);
});

test('keeps unknown observations explicit and rejects invalid states', () => {
  assert.equal(diagnoseSyntheticOpsAgentFlow({...healthy,source:'unknown'}).code, 'source_unknown');
  assert.equal(diagnoseSyntheticOpsAgentFlow({...healthy,writeAccess:'unknown'}).code, 'write_access_unknown');
  assert.equal(diagnoseSyntheticOpsAgentFlow({...healthy,ingestion:'unknown'}).code, 'ingestion_unknown');
  assert.throws(() => diagnoseSyntheticOpsAgentFlow({...healthy,config:'ready'}), {name:'TypeError'});
});
