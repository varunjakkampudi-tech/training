import http from 'node:http';

const keys = [
  'jobs/2026-01/report.csv',
  'jobs/2026-02/report.csv',
  'jobs/2026-03/report.csv',
  'jobs/2026-04/report.csv',
  'jobs/2026-05/report.csv',
  'notes/readme.txt',
];

// Deliberately narrow S3 ListObjectsV2 fixture. Tokens are fixture internals.
const tokenOffsets = new Map([['p2', 2], ['p4', 4]]);
const server = http.createServer((request, response) => {
  const url = new URL(request.url, 'http://127.0.0.1');
  const query = url.searchParams;
  if (request.method === 'GET' && url.pathname === '/ready') {
    response.end('ready');
    return;
  }
  function error(status, code) {
    response.writeHead(status, { 'Content-Type': 'application/xml' });
    response.end('<Error><Code>' + code + '</Code><Message>Training fixture only</Message></Error>');
  }
  if (request.method !== 'GET' || url.pathname !== '/training-fixture' ||
      request.headers.authorization || query.has('X-Amz-Signature') ||
      query.get('list-type') !== '2' || query.get('prefix') !== 'jobs/') {
    error(400, 'InvalidRequest');
    return;
  }
  const token = query.get('continuation-token');
  const offset = token === null ? 0 : tokenOffsets.get(token);
  const size = query.get('max-keys');
  if (offset === undefined || !['2'].includes(size)) {
    error(400, 'InvalidArgument');
    return;
  }

  const filtered = keys.filter(key => key.startsWith('jobs/'));
  const items = filtered.slice(offset, offset + Number(size));
  const end = offset + items.length;
  const more = end < filtered.length;
  const next = more ? '<NextContinuationToken>p' + end + '</NextContinuationToken>' : '';
  const objects = items.map(key => '<Contents><Key>' + key + '</Key><Size>4</Size></Contents>').join('');
  response.writeHead(200, { 'Content-Type': 'application/xml' });
  response.end('<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/">' +
    '<Name>training-fixture</Name><Prefix>jobs/</Prefix><MaxKeys>2</MaxKeys><KeyCount>' +
    items.length + '</KeyCount><IsTruncated>' + more + '</IsTruncated>' + next +
    objects + '</ListBucketResult>');
});
server.listen(8123, '127.0.0.1');
