// Material UI capstone: design-token → theme mapping with contrast checks.
// Mirrors createTheme inputs; contrast math is WCAG relative luminance.

export function luminance(hex) {
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = rgb.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(fg, bg) {
  const [hi, lo] = [luminance(fg), luminance(bg)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}

export function buildThemeTokens({ primary, background, text, spacingUnit = 8 }) {
  const ratio = contrastRatio(text, background);
  if (ratio < 4.5) throw new Error(`text contrast ${ratio.toFixed(2)} below WCAG AA 4.5`);
  return {
    palette: { primary: { main: primary }, background: { default: background }, text: { primary: text } },
    spacing: (n) => `${n * spacingUnit}px`,
    shape: { borderRadius: 8 },
    breakpoints: { xs: 0, sm: 600, md: 900, lg: 1200, xl: 1536 },
  };
}

export function responsiveValue(values, width, breakpoints) {
  const order = ["xs", "sm", "md", "lg", "xl"];
  let current = values.xs;
  for (const key of order) {
    if (width >= breakpoints[key] && values[key] !== undefined) current = values[key];
  }
  return current;
}
