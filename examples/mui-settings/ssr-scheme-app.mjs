import React from 'react';
import CssBaseline from '@mui/material/CssBaseline';
import Paper from '@mui/material/Paper';
import Button from '@mui/material/Button';
import {createTheme, ThemeProvider} from '@mui/material/styles';

const h = React.createElement;
const colors = {
  dark: {background:'#101820', foreground:'#f1f5f9'},
  light: {background:'#f6f8fb', foreground:'#17212a'},
};
const themes = Object.fromEntries(Object.entries(colors).map(([mode, c]) =>
  [mode, createTheme({palette:{mode, background:{default:c.background,paper:c.background},
    text:{primary:c.foreground}}})]));

export function scheme(value) {
  return value === 'dark' ? 'dark' : 'light';
}

export function SchemeApp({initialMode}) {
  const [mode, setMode] = React.useState(() => scheme(initialMode));
  const [ready, setReady] = React.useState(false);
  React.useEffect(() => setReady(true), []);
  return h(ThemeProvider, {theme:themes[mode]},
    h(CssBaseline),
    h(Paper, {component:'main', elevation:0, sx:{p:3}, 'aria-label':'Theme settings'},
      h('h1', null, 'Theme settings'),
      h('p', {role:'status'}, 'Active scheme: ' + mode),
      h(Button, {id:'toggle', variant:'contained', 'data-ready':String(ready),
        onClick:() => setMode(previous => previous === 'dark' ? 'light' : 'dark')}, 'Toggle scheme')));
}
