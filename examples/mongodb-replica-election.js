async function main() {
  // Uses only the synthetic, isolated, loopback replica set started by the runner.
  const ports = [27017, 27018, 27019];
  const server = port => new Mongo('mongodb://127.0.0.1:' + port +
    '/?directConnection=true&serverSelectionTimeoutMS=1400&connectTimeoutMS=1000');
  const nodes = new Map();
  for (const port of ports) nodes.set(port, server(port));
  const admin = port => nodes.get(port).getDB('admin');
  const app = port => nodes.get(port).getDB('training_replica');
  const namespace = 'checkpoints';

  function assertThat(condition, message) {
    if (!condition) throw new Error(message);
  }
  async function primary(candidates) {
    for (const port of candidates) {
      try {
        if ((await admin(port).runCommand({hello:1})).isWritablePrimary === true) return port;
      } catch (error) {
        if (!/Mongo(Network|ServerSelection)Error/.test(error.name)) throw error;
      }
    }
    return null;
  }
  async function waitFor(label, check, seconds = 35) {
    const deadline = Date.now() + seconds * 1000;
    while (Date.now() < deadline) {
      const result = await check();
      if (result) return result;
      await sleep(200);
    }
    throw new Error('Timed out waiting for ' + label);
  }
  async function write(port, name) {
    const reply = await app(port).runCommand({
      insert: namespace, documents:[{_id:name}], writeConcern:{w:'majority',wtimeout:5000},
    });
    assertThat(reply.ok === 1 && Number(reply.n) === 1 && !reply.writeConcernError &&
      !reply.writeErrors?.length, 'Expected confirmed majority write: ' + EJSON.stringify(reply));
  }
  async function committed(port, name) {
    const reply = await app(port).runCommand({find:namespace, filter:{_id:name},
      readConcern:{level:'majority'}, limit:1, singleBatch:true, maxTimeMS:2000});
    assertThat(reply.ok === 1 && String(reply.cursor.id) === '0', 'Expected one completed majority read');
    for (const row of reply.cursor.firstBatch) if (row._id === name) return true;
    return false;
  }

  const members = [];
  for (const port of ports) members.push({_id:members.length, host:'127.0.0.1:' + port, votes:1});
  const initiated = await admin(ports[0]).runCommand({replSetInitiate:{_id:'training', members}});
  assertThat(initiated.ok === 1, 'Replica set initialization failed: ' + EJSON.stringify(initiated));
  const old = await waitFor('one primary and two healthy secondaries', async () => {
    const port = await primary(ports);
    if (!port) return null;
    const status = await admin(port).runCommand({replSetGetStatus:1});
    assertThat(Number(status.votingMembersCount) === 3 && Number(status.writeMajorityCount) === 2, 'Unexpected quorum');
    const items = status.members;
    let ready = 0;
    for (const item of items ?? []) if (item.health === 1 && item.stateStr === 'SECONDARY') ready++;
    return ready === 2 ? port : null;
  });
  await write(old, 'before');
  assertThat(await committed(old,'before'), 'Pre-election marker is absent');

  try {
    const result = await admin(old).runCommand({shutdown:1,force:true,timeoutSecs:1});
    assertThat(result.ok === 1, 'Shutdown command not accepted');
  } catch (error) {
    // A successful shutdown can close the transport before sending its response.
    if (!/Mongo(Network|ServerSelection)Error/.test(error.name)) throw error;
  }
  await waitFor('old primary no longer serves hello', async () => {
    try { await admin(old).runCommand({hello:1}); return false; }
    catch (error) { return /Mongo(Network|ServerSelection)Error/.test(error.name); }
  });
  const remaining = [];
  for (const port of ports) if (port !== old) remaining.push(port);
  const replacement = await waitFor('new primary on a surviving member', () => primary(remaining));
  assertThat(await committed(replacement,'before'), 'Confirmed majority write is absent after election');
  await write(replacement,'after');
  assertThat(await committed(replacement,'after'), 'Replacement did not confirm a majority write');
  print('PASS: 3 members; previous primary stopped; different primary elected; both majority markers visible.');
}

main();
