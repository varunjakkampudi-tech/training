import React, {useState} from 'react';
import {createRoot} from 'react-dom/client';

const entries = [
  {id: 'profile', title: 'Review profile form', owner: 'Ari', status: 'Open'},
  {id: 'focus', title: 'Check keyboard focus', owner: 'Mina', status: 'Open'},
  {id: 'release', title: 'Publish course notes', owner: 'Jo', status: 'Done'},
];

function SassDashboard() {
  const [filter, setFilter] = useState('All');
  const visible = entries.filter(item => filter === 'All' || item.status === filter);

  return <main className="sass-lab">
    <header className="sass-lab__header">
      <p className="sass-lab__eyebrow">React + Sass practice</p>
      <h1>Workshop tasks</h1>
      <p>Use the filters to inspect a small responsive task board.</p>
    </header>
    <section className="sass-lab__board" aria-labelledby="task-title">
      <div className="sass-lab__board-heading">
        <div><h2 id="task-title">Tasks</h2><p>{visible.length} shown of {entries.length}</p></div>
        <div className="sass-lab__filters" role="group" aria-label="Filter tasks">
          {['All', 'Open', 'Done'].map(value => <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}>{value}</button>)}
        </div>
      </div>
      <ul className="sass-lab__list">
        {visible.map(item => <li className="sass-lab__task" key={item.id}>
          <div><h3>{item.title}</h3><p>Owner: {item.owner}</p></div>
          <span className={`sass-lab__status sass-lab__status--${item.status.toLowerCase()}`}>{item.status}</span>
        </li>)}
      </ul>
    </section>
    <footer className="sass-lab__footer">Sass is compiled to CSS before the browser receives this page.</footer>
  </main>;
}

createRoot(document.getElementById('root')).render(<SassDashboard />);
