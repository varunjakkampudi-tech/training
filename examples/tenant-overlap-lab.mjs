/** Defensive, synthetic, loopback tenant isolation lab. No real identity provider. */
import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {pathToFileURL} from 'node:url';

const fixtureTokens = new Map([
  ['Bearer alpha-fixture-key','alice'],
  ['Bearer alpha-review-fixture-key','ari'],
  ['Bearer beta-fixture-key','bea'],
]);
const SCHEMA = `
  CREATE TABLE membership (
    tenant TEXT NOT NULL, actor TEXT NOT NULL, revision INTEGER NOT NULL,
    enabled INTEGER NOT NULL CHECK(enabled IN (0,1)), PRIMARY KEY(tenant,actor)
  );
  CREATE TABLE document (
    tenant TEXT NOT NULL, object TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY(tenant,object)
  );
  CREATE TABLE jobs (
    id INTEGER PRIMARY KEY, tenant TEXT NOT NULL, object TEXT NOT NULL, actor TEXT NOT NULL,
    revision INTEGER NOT NULL, state TEXT NOT NULL CHECK(state IN ('pending','denied','done')),
    UNIQUE (id,tenant,object),
    FOREIGN KEY (tenant,actor) REFERENCES membership,
    FOREIGN KEY (tenant,object) REFERENCES document
  );
  CREATE TABLE result (
    job_id INTEGER PRIMARY KEY, tenant TEXT NOT NULL, object TEXT NOT NULL, body TEXT NOT NULL,
    FOREIGN KEY (job_id,tenant,object) REFERENCES jobs (id,tenant,object),
    FOREIGN KEY (tenant,object) REFERENCES document
  );
  INSERT INTO membership VALUES ('alpha','alice',1,1),('alpha','ari',1,1),('beta','bea',1,1);
  INSERT INTO document VALUES ('alpha','shared','alpha synthetic content'),
    ('beta','shared','beta synthetic content');
`;

function localDatabase(path) {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=1500;');
  return db;
}

export function initialize(path) {
  const db = localDatabase(path);
  try { db.exec(SCHEMA); } finally { db.close(); }
}

function scopedDocument(db,tenant,object) {
  return db.prepare('SELECT body FROM document WHERE tenant=? AND object=?').get(tenant,object);
}

function membership(db,tenant,actor) {
  return db.prepare('SELECT enabled,revision FROM membership WHERE tenant=? AND actor=?').get(tenant,actor);
}

function transaction(db,operation) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = operation();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function reply(response,status,body,headers={}) {
  response.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store',...headers});
  response.end(JSON.stringify(body));
}

export async function startTenantLab(path) {
  const db = localDatabase(path);
  const cache = new Map();
  const server = createServer({maxHeaderSize:4096,requestTimeout:3000}, (request,response) => {
    try {
      const route = /^\/tenants\/(alpha|beta)\/documents\/(shared)(\/jobs)?$/.exec(request.url ?? '');
      if (!route) return reply(response,404,{code:'not-found'});
      const authorization = request.headersDistinct.authorization;
      const actor = authorization?.length === 1 ? fixtureTokens.get(authorization[0]) : undefined;
      if (!actor) return reply(response,401,{code:'fixture-identity-required'});
      const [,tenant,object,queue] = route;
      if (request.method === 'GET' && !queue) {
        // Authorization runs even when a tenant's object is already cached.
        if (membership(db,tenant,actor)?.enabled !== 1) return reply(response,403,{code:'tenant-denied'});
        const key = JSON.stringify([tenant,object]);
        const hit = cache.has(key);
        if (!hit) {
          const document = scopedDocument(db,tenant,object);
          if (!document) return reply(response,404,{code:'not-found'});
          cache.set(key,document.body);
        }
        return reply(response,200,{object,body:cache.get(key)},{'X-Lab-Cache':hit ? 'hit' : 'miss'});
      }
      if (request.method === 'POST' && queue) {
        const id = transaction(db,() => {
          const grant = membership(db,tenant,actor);
          if (grant?.enabled !== 1) return null;
          const inserted = db.prepare(`
            INSERT INTO jobs (tenant,object,actor,revision,state) VALUES (?,?,?,?,'pending')
          `).run(tenant,object,actor,grant.revision);
          return Number(inserted.lastInsertRowid);
        });
        return id === null ? reply(response,403,{code:'tenant-denied'}) : reply(response,202,{job:id});
      }
      return reply(response,405,{code:'method-not-supported'});
    } catch {
      return reply(response,500,{code:'fixture-failed'});
    }
  });
  try {
    await new Promise((resolve,reject) => {
      server.once('error',reject);
      server.listen(0,'127.0.0.1',resolve);
    });
  } catch (error) {
    db.close();
    throw error;
  }
  return {url:'http://127.0.0.1:' + server.address().port,
    close:() => new Promise((resolve,reject) => {
      server.close(error => {
        db.close();
        if (error) reject(error); else resolve();
      });
      server.closeAllConnections();
    })};
}

export function runSingleJob(path) {
  const db = localDatabase(path);
  try {
    return transaction(db,() => {
      const job = db.prepare("SELECT * FROM jobs WHERE state='pending' ORDER BY id LIMIT 1").get();
      if (!job) return {state:'empty'};
      const grant = membership(db,job.tenant,job.actor);
      if (grant?.enabled !== 1 || grant.revision !== job.revision) {
        db.prepare("UPDATE jobs SET state='denied' WHERE id=?").run(job.id);
        return {id:job.id,state:'denied'};
      }
      const document = scopedDocument(db,job.tenant,job.object);
      if (!document) throw new Error('scope data missing; roll back worker transaction');
      db.prepare('INSERT INTO result VALUES (?,?,?,?)').run(job.id,job.tenant,job.object,document.body);
      db.prepare("UPDATE jobs SET state='done' WHERE id=?").run(job.id);
      return {id:job.id,state:'done'};
    });
  } finally {
    db.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.length !== 4 || process.argv[2] !== '--one-disposable-job') {
    throw new Error('expected --one-disposable-job and a synthetic fixture DB path');
  }
  console.log(JSON.stringify(runSingleJob(process.argv[3])));
}
