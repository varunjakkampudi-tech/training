import React, {useState} from 'react';
import {createRoot} from 'react-dom/client';

function Selection({value, onSelect}) {
  return <button type="button" onClick={() => onSelect(value)}>Choose derived value {value}</button>;
}

export default function CompilerFixture() {
  const [count, setCount] = useState(0);
  const [selected, setSelected] = useState('none');
  const doubled = count * 2;

  return <main>
    <h1>React Compiler fixture</h1>
    <p>Count: <output aria-label="Count">{count}</output></p>
    <p>Derived value: <output aria-label="Derived value">{doubled}</output></p>
    <p role="status">Selected: {selected}</p>
    <button type="button" onClick={() => setCount(value => value + 1)}>Increment count</button>
    <Selection value={doubled} onSelect={value => setSelected(value)} />
  </main>;
}

createRoot(document.getElementById('root')).render(<CompilerFixture />);
