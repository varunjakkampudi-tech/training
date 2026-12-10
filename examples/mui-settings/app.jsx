import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CssBaseline from '@mui/material/CssBaseline';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import Paper from '@mui/material/Paper';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { createTheme, ThemeProvider } from '@mui/material/styles';

// Explicit lab switch keeps the existing default light-mode contract.
const switches = new URLSearchParams(location.hash.slice(1));
const dark = switches.get('mode') === 'dark';
const showDisabled = switches.get('states') === 'disabled';
const darkTokens = {
  canvas: '#10141d', surface: '#181d27', primary: '#a8c7fa',
  boundary: '#8999ad', invalid: '#ffb4ab', keyboard: '#ffde77',
};
const keyboardRing = { outline: '2px solid ' + darkTokens.keyboard, outlineOffset: 3 };
const forcedFocus = { outline: '2px solid CanvasText', outlineOffset: 3 };
const theme = createTheme({
  palette: dark ? {
    mode: 'dark',
    background: { default: darkTokens.canvas, paper: darkTokens.surface },
    primary: { main: darkTokens.primary, contrastText: '#10141d' },
    error: { main: darkTokens.invalid },
  } : { primary: { main: '#16436f', contrastText: '#ffffff' } },
  breakpoints: { values: { xs: 0, sm: 480, md: 720, lg: 1100, xl: 1500 } },
  spacing: 8,
  components: {
    ...(dark ? { MuiPaper: { styleOverrides: { root: { backgroundImage: 'none' } } } } : {}),
    MuiOutlinedInput: { styleOverrides: {
      root: {
        ...(dark ? {
          '&:has(input:focus-visible)': keyboardRing,
          '& .MuiOutlinedInput-notchedOutline': { borderColor: darkTokens.boundary },
          '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: darkTokens.boundary },
          '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: darkTokens.primary },
          '&.Mui-error .MuiOutlinedInput-notchedOutline': { borderColor: darkTokens.invalid },
        } : {}),
        '@media (forced-colors: active)': {
          '&:has(input:focus-visible)': forcedFocus,
        },
      },
    } },
    MuiDialog: { styleOverrides: {
      paper: { '@media (forced-colors: active)': { border: '1px solid CanvasText' } },
    } },
    MuiButton: {
      styleOverrides: {
        root: {
          minHeight: 44,
          '&.Mui-focusVisible': dark ? keyboardRing : {
            outline: '2px solid currentColor', outlineOffset: 2,
            boxShadow: '0 0 0 5px #16436f',
          },
          '@media (forced-colors: active)': {
            // Forced colors can make the fill equal to the surrounding surface.
            '&.MuiButton-contained': { border: '1px solid ButtonText' },
            '&.MuiButton-contained.Mui-disabled': { borderColor: 'GrayText', color: 'GrayText' },
            '&.Mui-focusVisible': forcedFocus,
          },
        },
      },
    },
  },
});

function Settings() {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [saved, setSaved] = useState('');
  function edit() {
    setName(saved);
    setInvalid(false);
    setOpen(true);
  }
  function submit(event) {
    event.preventDefault();
    const cleaned = name.trim();
    if (!cleaned) {
      setInvalid(true);
      event.currentTarget.elements.namedItem('displayName').focus();
      return;
    }
    setSaved(cleaned);
    setOpen(false);
  }

  return <Box component="main" sx={{ maxWidth: 950, mx: 'auto', p: { xs: 2, md: 3 } }}>
    <Typography component="h1" variant="h4" sx={{ mb: 2 }}>Workspace settings</Typography>
    <Box data-testid="settings-layout" sx={{ display: 'grid',
      gap: { xs: 2, md: 3 }, gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))' } }}>
      <Paper component="section" variant="outlined" sx={{ p: 2 }}>
        <Typography component="h2" variant="h6">Profile</Typography>
        <Typography role="status" sx={{ my: 1, overflowWrap: 'anywhere' }}>
          {saved ? 'Saved display name: ' + saved : 'No display name saved.'}
        </Typography>
        <Button variant="contained" onClick={edit}>Edit display name</Button>
      </Paper>
      <Paper component="section" variant="outlined" sx={{ p: 2 }}>
        <Typography component="h2" variant="h6">Storage note</Typography>
        <Typography>Changes exist only in this tab. No account or server is used.</Typography>
        {showDisabled && <Button variant="contained" disabled sx={{ mt: 1 }}>Export unavailable</Button>}
      </Paper>
    </Box>
    <Dialog open={open} onClose={() => setOpen(false)} fullWidth maxWidth="sm"
      transitionDuration={0} aria-labelledby="profile-title" aria-describedby="profile-help">
      <Box component="form" noValidate onSubmit={submit}>
        <DialogTitle id="profile-title">Edit workspace profile</DialogTitle>
        <DialogContent>
          <DialogContentText id="profile-help">Choose a display name for this demo.</DialogContentText>
          <TextField id="display-name" name="displayName" label="Display name" value={name}
            onChange={event => { setName(event.target.value); if (invalid) setInvalid(false); }}
            autoFocus fullWidth margin="normal" error={invalid}
            helperText={invalid ? <span role="alert">Enter a display name.</span> : 'Required. Maximum 40 characters.'}
            slotProps={{ htmlInput: { maxLength: 40, 'aria-required': true } }} />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant="contained" type="submit">Save name</Button>
        </DialogActions>
      </Box>
    </Dialog>
  </Box>;
}

createRoot(document.getElementById('root')).render(
  <ThemeProvider theme={theme}><CssBaseline /><Settings /></ThemeProvider>,
);
