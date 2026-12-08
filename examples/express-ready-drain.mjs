import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {createHttpDrain} from './http-drain.mjs';

const require = createRequire(import.meta.url);
const installed = process.env.TRAINING_EXPRESS || 'express';
const express = require(installed);
assert.equal(require(installed + '/package.json').version,'5.2.1');

export function createExpressDrainFixture({work,closeResources}) {
  let accepting = true;
  const app = express();
  app.disable('x-powered-by');
  app.get('/live',(_req,res) => res.status(200).json({live:true}));
  app.get('/ready',(_req,res) => res.status(accepting ? 200 : 503).json({ready:accepting}));
  app.post('/work',async (_req,res) => {
    if (!accepting) return res.status(503).json({error:'draining'});
    const result = await work();
    return res.status(201).json({result});
  });
  const server = createServer(app);
  const shutdown = createHttpDrain(server,closeResources);
  return {
    server,
    beginDrain() {accepting = false;},
    stop(deadline) {
      accepting = false;
      return shutdown.stop(deadline);
    },
  };
}
