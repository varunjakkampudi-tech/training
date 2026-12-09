/** Bounded synthetic loopback admission. Client disconnect is not active-work cancellation. */
import {createServer} from 'node:http';

export async function startAdmission({workers,waiting,work}) {
  if (!Number.isInteger(workers) || workers < 1 || workers > 16 ||
      !Number.isInteger(waiting) || waiting < 0 || waiting > 64 || typeof work !== 'function') {
    throw new RangeError('expected 1..16 workers, 0..64 waiters and a work function');
  }
  const queue = [];
  const counts = {admitted:0,rejected:0,abandonedWaiting:0,active:0,peakActive:0,peakWaiting:0};
  let closing = false;

  function respond(response,status,body) {
    if (!response.destroyed) response.writeHead(status,{'Content-Type':'application/json',
      'Cache-Control':'no-store'}).end(JSON.stringify(body));
  }

  function start(job) {
    counts.active++;
    counts.peakActive = Math.max(counts.peakActive,counts.active);
    Promise.resolve().then(() => work(job.id)).then(
      result => typeof result === 'string' ? respond(job.response,200,{id:job.id,result})
        : respond(job.response,500,{code:'fixture-work-failed'}),
      () => respond(job.response,500,{code:'fixture-work-failed'}),
    ).finally(() => {
      counts.active--;
      while (!closing && counts.active < workers && queue.length) {
        const next=queue.shift();
        if (!next.response.destroyed) start(next);
        else counts.abandonedWaiting++;
      }
    });
  }

  const server=createServer({maxHeaderSize:4096,requestTimeout:3000},(request,response)=>{
    const match = /^\/work\/([a-z0-9]{1,12})$/.exec(request.url ?? '');
    if (request.method !== 'GET' || !match) return respond(response,404,{code:'not-found'});
    if (closing || (counts.active >= workers && queue.length >= waiting)) {
      counts.rejected++;
      return respond(response,503,{code:'admission-full'});
    }
    const job={id:match[1],response};
    counts.admitted++;
    if (counts.active < workers) return start(job);
    queue.push(job);
    counts.peakWaiting=Math.max(counts.peakWaiting,queue.length);
    response.once('close',()=>{
      const index=queue.indexOf(job);
      if (index !== -1) {
        queue.splice(index,1);
        counts.abandonedWaiting++;
      }
    });
  });
  await new Promise((resolve,reject)=>{
    server.once('error',reject);
    server.listen(0,'127.0.0.1',resolve);
  });
  return {
    url:'http://127.0.0.1:'+server.address().port,
    snapshot:()=>({...counts,waiting:queue.length}),
    close:()=>new Promise((resolve,reject)=>{
      closing=true;
      server.close(error=>error?reject(error):resolve());
      server.closeAllConnections();
    }),
  };
}
