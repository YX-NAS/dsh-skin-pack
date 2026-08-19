/**
 * dsh-skin-pack — 纯颜色工具（无外部依赖）。
 * 主题派生（palettes.js）与客户端壁纸层（client.js）共用。
 */

/** '#rrggbb' → { r, g, b }；支持 '#rgb' 与 'rgb(r,g,b)'。 */
export function parseColor(input) {
  if (typeof input !== 'string') return null;
  const hex = /^#([0-9a-f]{6})$/i.exec(input.trim());
  if (hex) {
    const n = parseInt(hex[1], 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }
  const hex3 = /^#([0-9a-f]{3})$/i.exec(input.trim());
  if (hex3) {
    const s = hex3[1];
    return { r: parseInt(s[0] + s[0], 16), g: parseInt(s[1] + s[1], 16), b: parseInt(s[2] + s[2], 16) };
  }
  const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(input.trim());
  if (rgb) {
    return { r: Number(rgb[1]), g: Number(rgb[2]), b: Number(rgb[3]) };
  }
  return null;
}

/** { r, g, b } → '#rrggbb'。 */
export function toHex({ r, g, b }) {
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return `#${[r, g, b].map((v) => clamp(v).toString(16).padStart(2, '0')).join('')}`;
}

/** 两个颜色按 t 混合（t=0 → a，t=1 → b）。 */
export function mix(a, b, t) {
  const ca = parseColor(a);
  const cb = parseColor(b);
  if (!ca || !cb) return a;
  const k = Math.max(0, Math.min(1, t));
  return toHex({
    r: ca.r + (cb.r - ca.r) * k,
    g: ca.g + (cb.g - ca.g) * k,
    b: ca.b + (cb.b - ca.b) * k
  });
}

/** 变亮：与白色混合。 */
export function lighten(color, t) {
  return mix(color, '#ffffff', t);
}

/** 变暗：与黑色混合。 */
export function darken(color, t) {
  return mix(color, '#000000', t);
}

/** 颜色 → 'rgba(r, g, b, a)' 字符串。 */
export function alpha(color, a) {
  const c = parseColor(color);
  if (!c) return color;
  const k = Math.max(0, Math.min(1, a));
  return `rgba(${c.r}, ${c.g}, ${c.b}, ${Number(k.toFixed(3))})`;
}

/** 相对亮度（WCAG 近似），用于挑选前景对比色。 */
export function luminance(color) {
  const c = parseColor(color);
  if (!c) return 0;
  const f = (v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
}

/** 在给定背景上可读的前景：亮底 → 深字，暗底 → 白字。 */
export function contrastText(color) {
  return luminance(color) > 0.45 ? '#17191f' : '#f7f8fa';
}

/**
 * 任意 CSS 颜色 → 'rgba(r, g, b, a)'。
 * 支持 '#hex'、'rgb()'、'rgba()'；无法解析时原样返回。
 * 客户端壁纸层「fog:none」分支用它把活动主题的表面色转半透明。
 */
export function cssToRgba(input, a) {
  if (typeof input !== 'string') return input;
  const c = parseColor(input);
  if (!c) return input;
  const k = Math.max(0, Math.min(1, a));
  return `rgba(${c.r}, ${c.g}, ${c.b}, ${Number(k.toFixed(3))})`;
}
