import React, {useEffect, useState} from 'react';

export class LegacyTicker extends React.Component {
  state = {ticks: 0};
  timer = null;

  componentDidMount() {
    this.startTimer();
  }

  componentDidUpdate(previousProps) {
    if (previousProps.intervalMs !== this.props.intervalMs) {
      this.stopTimer();
      this.startTimer();
    }
  }

  componentWillUnmount() {
    this.stopTimer();
  }

  startTimer() {
    this.timer = window.setInterval(() => {
      this.setState(previous => ({ticks: previous.ticks + 1}));
    }, this.props.intervalMs);
  }

  stopTimer() {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  }

  render() {
    return <p aria-label="tick count">{this.state.ticks}</p>;
  }
}

export function FunctionTicker({intervalMs}) {
  const [ticks, setTicks] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setTicks(previous => previous + 1);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);

  return <p aria-label="tick count">{ticks}</p>;
}
