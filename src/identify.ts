import { extname } from 'node:path';
import { parse, type Rule, type AtRule } from 'postcss';
import parseValue from 'postcss-value-parser';
import { BuyfontError, ensure, label, normalize } from './types.js';

export interface FamilyRef {
  family: string;
  styles: string[];
  source: 'CSS' | 'font metadata';
}
const generic =
  /^(?:initial|unset|revert(?:-layer)?|inherit|serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-serif|ui-sans-serif|ui-monospace|ui-rounded|emoji|math|fangsong|-apple-system|blinkmacsystemfont)$/i;
const variables = /^--[\w-]+$/;
function familyNames(
  raw: string,
  vars: Map<string, string>,
  budget: { remaining: number },
  depth = 0,
): string[] {
  if (depth > 4 || (budget.remaining -= raw.length + 1) < 0) return [];
  const out: string[] = [];
  let text = '';
  const push = () => {
    const value = text.trim();
    if (label.safeParse(value).success && !generic.test(value) && !/[{}<>@:/\\]/.test(value))
      out.push(value);
    text = '';
  };
  for (const n of parseValue(raw).nodes) {
    if (n.type === 'div' && n.value === ',') push();
    else if (n.type === 'function' && n.value === 'var') {
      const key = n.nodes[0]?.value;
      const v = key && vars.get(key);
      const fallback = n.nodes.findIndex((n) => n.type === 'div' && n.value === ',');
      if (v) out.push(...familyNames(v, vars, budget, depth + 1));
      else if (fallback >= 0)
        out.push(
          ...familyNames(parseValue.stringify(n.nodes.slice(fallback + 1)), vars, budget, depth + 1),
        );
    } else if (['string', 'word', 'space'].includes(n.type)) text += n.value;
    if (out.length > 200) break;
  }
  push();
  return out;
}
function declaredStyle(parent: Rule | AtRule | undefined) {
  if (!parent) return '';
  const options: Record<string, string> = {};
  for (const node of parent.nodes ?? [])
    if (node.type === 'decl' && ['font-weight', 'font-style'].includes(node.prop))
      options[node.prop] = node.value;
  const weight = options['font-weight'] || '';
  const slant = options['font-style'];
  if (weight && !/^(?:normal|bold|[1-9]\d{0,2}(?: [1-9]\d{0,2})?)$/i.test(weight)) return '';
  return [weight, slant === 'italic' ? 'italic' : ''].filter(Boolean).join(' ');
}
// Static hints only. No network activity, local URLs, imports or CSS are executed.
export function inspectCSS(css: string): FamilyRef[] {
  ensure(Buffer.byteLength(css) < 2_000_000, 'Use a stylesheet under 2 MB.');
  try {
    const doc = parse(css, { from: undefined });
    const found = new Map<string, FamilyRef>();
    const vars = new Map<string, string>();
    doc.walkDecls((d) => {
      if (variables.test(d.prop)) vars.set(d.prop, d.value);
    });
    const hints = new WeakMap<object, string>();
    const budget = { remaining: 4_000_000 };
    doc.walkDecls(/^font(?:-family)?$/i, (d) => {
      let value = d.value;
      if (found.size >= 100 || budget.remaining < 0) return;
      const parent = d.parent?.type === 'root' ? undefined : d.parent;
      let style = parent ? (hints.get(parent) ?? declaredStyle(parent)) : '';
      if (parent) hints.set(parent, style);
      if (d.prop.toLowerCase() === 'font') {
        const size = value.match(
          /(?:^|\s)(?:\d*\.?\d+(?:px|em|rem|%|pt|vw|vh)|xx?-small|small|medium|large|xx?-large)(?:\s*\/\s*[^\s]+)?\s+/i,
        );
        if (!size) return;
        const before = value.slice(0, size.index);
        style =
          [before.match(/\b(?:[1-9]00|bold)\b/)?.[0], before.match(/\bitalic\b/i)?.[0]]
            .filter(Boolean)
            .join(' ') || style;
        value = value.slice(size.index! + size[0].length);
      }
      for (const family of familyNames(value, vars, budget)) {
        const key = normalize(family);
        const entry = found.get(key) ?? { family, styles: [] as string[], source: 'CSS' as const };
        if (style && !entry.styles.includes(style) && entry.styles.length < 30)
          entry.styles.push(style);
        if (found.size < 100) found.set(key, entry);
      }
    });
    return Array.from(found.values());
  } catch {
    throw new BuyfontError('Could not read that stylesheet. Use a plain CSS file.');
  }
}
export async function inspectFile(filename: string, data: Buffer): Promise<FamilyRef[]> {
  if (extname(filename).toLowerCase() === '.css') return inspectCSS(data.toString());
  ensure(
    /\.(woff2?|ttf|otf)$/i.test(filename) && data.length > 32 && data.length < 16_000_000,
    'Choose a CSS, WOFF, WOFF2, TTF or OTF file under 16 MB.',
  );
  try {
    const { create } = await import('fontkit');
    const font = create(data);
    ensure(!('fonts' in font), 'Select one font file.');
    const family = label.parse(font.getName('preferredFamily') || font.familyName);
    ensure(!/[{}<>@:/\\]/.test(family), 'Check the family name.');
    const w = font.variationAxes?.wght;
    const style = w
      ? `${w.min}–${w.max} variable`
      : font.getName('preferredSubfamily') || font.subfamilyName;
    return [{ family, styles: style ? [label.parse(style)] : [], source: 'font metadata' }];
  } catch {
    throw new BuyfontError('Could not read this font’s family name. Enter the name or seller link.');
  }
}
