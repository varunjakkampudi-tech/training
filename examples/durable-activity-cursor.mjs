import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { createFeedFixture } from './stable-activity-cursor.mjs';

// This synchronous demo owns one local SQLite file. Do not use it as a hosted API.
export function openDurableActivity(path, {retain = 2} = {}) {
  if (!Number.isSafeInteger(retain) || retain < 1 || retain > 10) {
    throw new RangeError('Retain between 1 and 10 generations');
  }
  const db = new DatabaseSync(path, {enableForeignKeyConstraints: true});
  try {
    db.exec(`
      PRAGMA busy_timeout=3000;
      CREATE TABLE IF NOT EXISTS metadata (id INTEGER PRIMARY KEY CHECK (id=1), secret BLOB NOT NULL CHECK (length(secret)=32));
      CREATE TABLE IF NOT EXISTS generations (id INTEGER PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS activity (
        generation INTEGER NOT NULL REFERENCES generations(id) ON DELETE CASCADE,
        id INTEGER NOT NULL, timestamp INTEGER NOT NULL, status TEXT NOT NULL,
        PRIMARY KEY(generation,id)
      );
      CREATE INDEX IF NOT EXISTS activity_order ON activity(generation,timestamp DESC,id DESC);
      CREATE INDEX IF NOT EXISTS activity_status_order ON activity(generation,status,timestamp DESC,id DESC);
    `);
    db.prepare('INSERT OR IGNORE INTO metadata VALUES (1,?)').run(randomBytes(32));
    const secret = Buffer.from(db.prepare('SELECT secret FROM metadata WHERE id=1').get().secret);
    const current = db.prepare('SELECT COALESCE(MAX(id),0) AS id FROM generations');
    const insertGeneration = db.prepare('INSERT INTO generations VALUES (?)');
    const add = db.prepare('INSERT INTO activity VALUES (?,?,?,?)');
    const expire = db.prepare('DELETE FROM generations WHERE id <= ?');
    const exists = db.prepare('SELECT id FROM generations WHERE id=?');

    function transaction(begin, fn) {
      db.exec(begin);
      try {
        const result = fn();
        db.exec('COMMIT');
        return result;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    }

    const store = {
      secret,
      publish(rows) {
        if (rows.length > 1000) throw new RangeError('Lab snapshot exceeds 1000 rows');
        return transaction('BEGIN IMMEDIATE', () => {
          const id = current.get().id + 1;
          insertGeneration.run(id);
          for (const row of rows) add.run(id, row.id, row.timestamp, row.status);
          expire.run(id - retain);
          return id;
        });
      },
      read(generation, filter, boundary, limit) {
        return transaction('BEGIN', () => {
          const id = generation ?? current.get().id;
          if (!id && generation == null) return {generation: 0, rows: []};
          if (!exists.get(id)) return null;
          const where = ['generation=?'];
          const args = [id];
          if (filter !== 'all') { where.push('status=?'); args.push(filter); }
          if (boundary) {
            where.push('(timestamp,id)<(?,?)');
            args.push(boundary.timestamp, boundary.id);
          }
          // The SQL fragments are constants; all values are bound.
          const sql = 'SELECT id,timestamp,status FROM activity WHERE ' + where.join(' AND ') +
            ' ORDER BY timestamp DESC,id DESC LIMIT ?';
          return {generation: id, rows: db.prepare(sql).all(...args, limit)};
        });
      },
    };
    return {...createFeedFixture({store}), close: () => db.close()};
  } catch (error) {
    db.close();
    throw error;
  }
}
