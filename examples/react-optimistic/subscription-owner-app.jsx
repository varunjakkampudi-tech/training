import React, {StrictMode,useCallback,useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';

const names=['alpha','beta'];
const handlers=new Map(names.map(name=>[name,new Set()]));
const counts=new Map(names.map(name=>[name,{setup:0,cleanup:0}]));
let sequence=0;
const source={
  subscribe(channel,listener) {
    handlers.get(channel).add(listener);
    counts.get(channel).setup++;
    return ()=>{
      if (handlers.get(channel).delete(listener)) counts.get(channel).cleanup++;
    };
  },
  send(channel) {
    const event={channel,label:channel+' sample '+(++sequence)};
    for (const listener of handlers.get(channel)) listener(event);
  },
  inspect() {
    return Object.fromEntries(names.map(name=>[name,{
      ...counts.get(name),active:handlers.get(name).size,
    }]));
  },
};
globalThis.trainingEffectStats=()=>source.inspect();

function RoomEditor() {
  const [draft,setDraft]=useState('');
  return <label>Local note <input value={draft} onChange={event=>setDraft(event.target.value)} /></label>;
}

function RoomPanel({channel,history,onRead}) {
  useEffect(()=>{
    const stop=source.subscribe(channel,event=>onRead(event));
    return stop;
  },[channel,onRead]);
  return <section aria-label="Active room">
    <h2>Room {channel}</h2>
    <RoomEditor key={channel} />
    <ol aria-label="Delivered samples">
      {history.map((entry,index)=><li key={index}>{entry}</li>)}
    </ol>
  </section>;
}

function App() {
  const [channel,setChannel]=useState('alpha');
  const [visible,setVisible]=useState(true);
  const [history,setHistory]=useState({alpha:[],beta:[]});
  const onRead=useCallback(({channel:room,label})=>{
    setHistory(previous=>({...previous,[room]:[...previous[room],label].slice(-8)}));
  },[]);
  return <main>
    <h1>Subscription ownership</h1>
    <button type="button" onClick={()=>setChannel('alpha')}>View alpha</button>
    <button type="button" onClick={()=>setChannel('beta')}>View beta</button>
    <button type="button" onClick={()=>setVisible(v=>!v)}>{visible?'Hide panel':'Show panel'}</button>
    <button type="button" onClick={()=>source.send('alpha')}>Emit alpha</button>
    <button type="button" onClick={()=>source.send('beta')}>Emit beta</button>
    {visible&&<RoomPanel channel={channel} history={history[channel]} onRead={onRead}/>}
  </main>;
}

createRoot(document.getElementById('root')).render(<StrictMode><App/></StrictMode>);
