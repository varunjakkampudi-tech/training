/** Local teaching fixture contrasting server-rendered content and client loading. */
import {createServer} from 'node:http';

const content={
  open:['Queue latency above target','Inventory sync delayed'],
  closed:['Search cache refreshed','Receipt service repaired'],
};
const shell=(title,html)=>'<!doctype html><html lang="en"><head><meta charset="utf-8">'+
  '<meta name="viewport" content="width=device-width, initial-scale=1">'+
  '<title>'+title+'</title></head><body>'+html+'</body></html>';
const navigation=current=>'<nav aria-label="Incident views">'+['open','closed'].map(state=>
  '<a href="/incidents/'+state+'"'+(current===state?' aria-current="page"':'')+'>'+
  (state==='open'?'Open incidents':'Closed incidents')+'</a>').join(' ')+'</nav>';
const panel=state=>'<main id="results" tabindex="-1"><h1>'+state[0].toUpperCase()+state.slice(1)+
  ' incidents</h1><ul aria-label="Incidents">'+content[state].map(label=>'<li>'+label+'</li>').join('')+
  '</ul></main>';
const source="document.documentElement.dataset.enhancement='available';";
const client=`
  const list=document.querySelector('#runtime-list');
  const loaded=document.querySelector('#progress');
  const panel=document.querySelector('#viewer');
  fetch('/api/incidents/open',{signal:AbortSignal.timeout(4000)}).then(response=>{
    if(!response.ok) throw Error('fixture response not OK');
    return response.json();
  }).then(message=>{
    for(const label of message.incidents) {
      const item=document.createElement('li');
      item.textContent=label;
      list.append(item);
    }
    list.hidden=false;
    loaded.textContent=message.incidents.length+' incidents loaded';
  }).catch(()=>{
    loaded.textContent='Client list unavailable. The server-rendered list is still available.';
  }).finally(()=>panel.removeAttribute('aria-busy'));
`;

export async function startRenderingLab() {
  const server=createServer((req,res)=>{
    if (req.method!=='GET') return res.writeHead(404).end();
    const path=req.url;
    let result;
    if (path==='/incidents/open'||path==='/incidents/closed') {
      const state=path.endsWith('/open')?'open':'closed';
      result=['text/html',shell((state==='open'?'Open':'Closed')+' incidents',
        '<a href="#results">Skip to incident list</a>'+navigation(state)+panel(state)+
        '<script defer src="/optional.js"></script>')];
    } else if (path==='/client') {
      result=['text/html',shell('Client incident comparison',
        '<main id="viewer" aria-busy="true"><h1>Client incident comparison</h1>'+
        '<ul aria-label="Incidents" id="runtime-list" hidden></ul></main>'+
        '<p role="status" id="progress">Loading incident list</p>'+
        '<a href="/incidents/open">Open server-rendered list</a>'+
        '<script defer src="/client.js"></script>')];
    } else if (path==='/api/incidents/open') {
      result=['application/json',JSON.stringify({incidents:content.open})];
    } else if (path==='/optional.js') result=['text/javascript',source];
    else if (path==='/client.js') result=['text/javascript',client];
    if (!result) return res.writeHead(404).end();
    return res.writeHead(200,{'Content-Type':result[0]+'; charset=utf-8',
      'Cache-Control':'no-store'}).end(result[1]);
  });
  await new Promise((resolve,reject)=>{
    server.once('error',reject);
    server.listen(0,'127.0.0.1',resolve);
  });
  return {base:'http://127.0.0.1:'+server.address().port,
    close:()=>new Promise((resolve,reject)=>{
      server.close(error=>error?reject(error):resolve());
      server.closeAllConnections();
    })};
}
