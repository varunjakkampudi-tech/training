export class TokenValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'TokenValidationError';
  }
}

export function flattenTokens(document) {
  const tokens = new Map();
  function visit(node, path, inheritedType) {
    if (!node || typeof node !== 'object' || Array.isArray(node)) {
      throw new TokenValidationError('Expected a token or group object at ' + (path.join('.') || '<root>'));
    }
    const type = node.$type || inheritedType;
    if (Object.hasOwn(node, '$value')) {
      const children = Object.keys(node).filter(key => key[0] !== '$');
      if (children.length) throw new TokenValidationError('A token cannot also contain child groups: ' + path.join('.'));
      if (!type) throw new TokenValidationError('Missing $type for token ' + path.join('.'));
      tokens.set(path.join('.'), { type, value: node.$value });
      return;
    }
    for (const [key, child] of Object.entries(node)) {
      if (key[0] === '$') continue;
      visit(child, path.concat(key), type);
    }
  }
  visit(document, [], undefined);
  return tokens;
}

function resolveValue(value, path, stack, tokens) {
  if (typeof value === 'string') {
    const match = value.match(/^\{([^{}]+)\}$/);
    if (!match) return value;
    const target = match[1];
    if (!tokens.has(target)) throw new TokenValidationError('Missing reference ' + target + ' from ' + path);
    if (stack.includes(target)) throw new TokenValidationError('Reference cycle: ' + stack.concat(target).join(' -> '));
    const source = tokens.get(target);
    const current = tokens.get(path);
    if (current && current.type !== source.type) {
      throw new TokenValidationError('Type mismatch: ' + path + ' (' + current.type + ') aliases ' + target + ' (' + source.type + ')');
    }
    return resolveValue(source.value, target, stack.concat(target), tokens);
  }
  if (Array.isArray(value)) return value.map((item, index) => resolveValue(item, path + '[' + index + ']', stack, tokens));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, resolveValue(item, path + '.' + key, stack, tokens)]));
  }
  return value;
}

export function resolveTokens(document) {
  const tokens = flattenTokens(document);
  const resolved = new Map();
  for (const path of tokens.keys()) resolved.set(path, resolveValue(tokens.get(path).value, path, [path], tokens));
  return { tokens, resolved };
}

export function contrastRatio(foreground, background) {
  function luminance(hex) {
    const normalized = hex.replace('#', '');
    if (!/^[0-9a-fA-F]{6}$/.test(normalized)) throw new TypeError('Expected a six-digit hex color: ' + hex);
    const channels = [0, 2, 4].map(index => parseInt(normalized.slice(index, index + 2), 16) / 255);
    const linear = channels.map(channel => channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4));
    return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
  }
  const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

export function auditThemes(document) {
  const result = resolveTokens(document);
  const report = {};
  const roles = [
    ['color.text.primary', 'color.surface.canvas', 4.5],
    ['color.text.secondary', 'color.surface.panel', 4.5],
    ['color.action.primary.foreground', 'color.action.primary.background', 4.5],
    ['color.status.success', 'color.surface.panel', 4.5],
    ['color.status.error', 'color.surface.panel', 4.5],
    ['color.control.border', 'color.surface.panel', 3],
    ['focus.ring', 'color.surface.canvas', 3],
    ['focus.ring', 'color.surface.panel', 3]
  ];
  for (const theme of ['light', 'dark']) {
    const prefix = 'theme.' + theme + '.';
    const checks = roles.map(([foreground, background, minimum]) => {
      const fg = result.resolved.get(prefix + foreground);
      const bg = result.resolved.get(prefix + background);
      if (!fg || !bg || !fg.hex || !bg.hex) throw new TokenValidationError('Missing color role in ' + theme + ': ' + foreground + ' / ' + background);
      const ratio = contrastRatio(fg.hex, bg.hex);
      return { foreground, background, ratio: Number(ratio.toFixed(2)), minimum, pass: ratio >= minimum };
    });
    const width = result.resolved.get(prefix + 'focus.width');
    if (!width || width.unit !== 'px' || width.value < 2) throw new TokenValidationError('Focus outline must be at least 2px in ' + theme);
    report[theme] = { checks, focusWidth: width.value + width.unit, pass: checks.every(check => check.pass) };
  }
  return { result, report };
}
