import React, {useState} from 'react';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {act, render, screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {cleanup} from '@testing-library/react';
import {InviteForm} from './rtl-component.jsx';
import {FunctionTicker, LegacyTicker} from './lifecycle-migration.jsx';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('InviteForm user-facing behavior', () => {
  it('associates the field label and reports invalid input accessibly', async () => {
    const user = userEvent.setup();
    render(<InviteForm />);
    const email = screen.getByRole('textbox', {name: 'Email address'});
    await user.type(email, 'not-an-email');
    await user.click(screen.getByRole('button', {name: 'Validate invite'}));
    expect(email).toHaveAttribute('aria-invalid', 'true');
    expect(email).toHaveAttribute('aria-describedby', 'invite-message');
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a valid email address.');
    await user.type(email, 'learner@example.test');
    expect(email).toHaveAttribute('aria-invalid', 'false');
    expect(email).not.toHaveAttribute('aria-describedby');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('reports a valid address', async () => {
    const user = userEvent.setup();
    render(<InviteForm />);
    await user.type(screen.getByRole('textbox', {name: 'Email address'}), 'learner@example.test');
    await user.click(screen.getByRole('button', {name: 'Validate invite'}));
    expect(screen.getByRole('textbox', {name: 'Email address'})).toHaveAttribute('aria-invalid', 'false');
    expect(screen.getByRole('status')).toHaveTextContent('Invite ready for learner@example.test.');
  });
});

describe('React.memo render isolation', () => {
  it('skips a child render when only its parent state changes and props stay equal', async () => {
    const user = userEvent.setup();
    const renderChild = vi.fn(({label}) => <p>{label}</p>);
    const MemoChild = React.memo(renderChild);
    function Parent() {
      const [count, setCount] = useState(0);
      return <>
        <button type="button" onClick={() => setCount(value => value + 1)}>Update parent</button>
        <p role="status">Parent updates: {count}</p>
        <MemoChild label="Stable child prop" />
      </>;
    }

    render(<Parent />);
    expect(renderChild).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', {name: 'Update parent'}));
    expect(screen.getByRole('status')).toHaveTextContent('Parent updates: 1');
    expect(screen.getByText('Stable child prop')).toBeInTheDocument();
    expect(renderChild).toHaveBeenCalledTimes(1);
  });
});

describe('React state snapshots and updater queues', () => {
  it('renders one direct update from a fixed event snapshot and composes updater functions', async () => {
    const user = userEvent.setup();
    function Counter() {
      const [count, setCount] = useState(0);
      const [eventSnapshot, setEventSnapshot] = useState('No update yet.');
      return <>
        <p role="status" aria-label="Counter value">Count: {count}</p>
        <button type="button" onClick={() => {
          const snapshot = count;
          setCount(count + 1);
          setCount(count + 1);
          setCount(count + 1);
          setEventSnapshot(`Event snapshot: ${snapshot}`);
        }}>Queue direct updates</button>
        <button type="button" onClick={() => {
          const snapshot = count;
          setCount(value => value + 1);
          setCount(value => value + 1);
          setCount(value => value + 1);
          setEventSnapshot(`Event snapshot: ${snapshot}`);
        }}>Queue updater functions</button>
        <p>{eventSnapshot}</p>
      </>;
    }

    render(<Counter />);
    await user.click(screen.getByRole('button', {name: 'Queue direct updates'}));
    expect(screen.getByRole('status', {name: 'Counter value'})).toHaveTextContent('Count: 1');
    expect(screen.getByText('Event snapshot: 0')).toBeInTheDocument();

    await user.click(screen.getByRole('button', {name: 'Queue updater functions'}));
    expect(screen.getByRole('status', {name: 'Counter value'})).toHaveTextContent('Count: 4');
    expect(screen.getByText('Event snapshot: 1')).toBeInTheDocument();
  });
});

describe('class lifecycle migration', () => {
  for (const [name, Ticker] of [['class lifecycle', LegacyTicker], ['Effect cleanup', FunctionTicker]]) {
    it(`${name} resynchronizes when the interval changes and clears the timer on unmount`, () => {
      vi.useFakeTimers();
      const view = render(React.createElement(Ticker, {intervalMs: 100}));
      act(() => vi.advanceTimersByTime(100));
      expect(screen.getByLabelText('tick count')).toHaveTextContent('1');

      view.rerender(React.createElement(Ticker, {intervalMs: 200}));
      act(() => vi.advanceTimersByTime(100));
      expect(screen.getByLabelText('tick count')).toHaveTextContent('1');
      act(() => vi.advanceTimersByTime(100));
      expect(screen.getByLabelText('tick count')).toHaveTextContent('2');

      view.unmount();
      expect(vi.getTimerCount()).toBe(0);
    });
  }
});
