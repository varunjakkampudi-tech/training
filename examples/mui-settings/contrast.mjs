// Learner probe for the simple solid-fill settings fixture, not a generic auditor.
function parseRgb(color) {
  const match = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*(\d+(?:\.\d+)?))?\)$/.exec(color);
  if (!match) throw new TypeError('Unsupported color: ' + color);
  const [,r,g,b,a = '1'] = match;
  const channels = [Number(r), Number(g), Number(b), Number(a)];
  if (channels.slice(0,3).some(value => value > 255) || channels[3] > 1) {
    throw new RangeError('Out-of-range color: ' + color);
  }
  return channels;
}

function over([r,g,b,a], background) {
  return [r,g,b].map((channel, i) => channel * a + background[i] * (1 - a));
}

function luminance(color) {
  const [r,g,b] = color.map(value => {
    const srgb = value / 255;
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126*r + 0.7152*g + 0.0722*b;
}

export function contrast(foreground, layers) {
  let background = null;
  for (const layer of layers) {
    const rgba = parseRgb(layer);
    if (rgba[3] === 1) background = rgba.slice(0, 3);
    else if (background) background = over(rgba, background);
  }
  if (!background) throw new TypeError('No auditable opaque solid background');
  const light = [luminance(over(parseRgb(foreground), background)), luminance(background)].sort((a,b) => b-a);
  return (light[0] + 0.05) / (light[1] + 0.05);
}

export async function measureSolidText(locator) {
  const colors = await locator.evaluate(element => {
    const layers = [];
    let foreground;
    for (let node = element; node; node = node.parentElement) {
      const css = getComputedStyle(node);
      if (css.backgroundImage !== 'none' || css.opacity !== '1' || css.mixBlendMode !== 'normal' ||
          css.filter !== 'none') throw new Error('Fixture contrast probe requires simple solid fills');
      layers.unshift(css.backgroundColor);
      if (node === element) foreground = css.webkitTextFillColor || css.color;
    }
    return {foreground, layers};
  });
  return contrast(colors.foreground, colors.layers);
}
