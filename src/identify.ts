import { extname } from 'node:path';
import { parse, type Rule, type AtRule, type Root } from 'postcss';
import parseValue from 'postcss-value-parser';
import { BuyfontError, ensure, label, normalize } from './types.js';

export type Usage = 'primary' | 'fallback' | 'face' | 'file' | 'import';
export interface FamilyRef {
  family: string;
  styles: string[];
  source: 'CSS' | 'font metadata';
  roles: Usage[];
  warning?: string;
}
const generic =
  /^(?:initial|unset|revert(?:-layer)?|inherit|serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-serif|ui-sans-serif|ui-monospace|ui-rounded|emoji|math|fangsong|-apple-system|blinkmacsystemfont)$/i;
const variables = /^--[\w-]+$/;
export interface ScanStatus {
  limitReached: boolean;
}
function familyNames(
  raw: string,
  vars: Map<string, string>,
  budget: { remaining: number; status: ScanStatus },
  depth = 0,
): string[] {
  if (depth > 4 || (budget.remaining -= raw.length + 1) < 0) {
    budget.status.limitReached = true;
    return [''];
  }
  const out: string[] = [];
  let text = '';
  const push = () => {
    const value = text.trim();
    if (label.safeParse(value).success && !/[{}<>@:/\\]/.test(value)) out.push(value);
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
          '',
          ...familyNames(parseValue.stringify(n.nodes.slice(fallback + 1)), vars, budget, depth + 1),
        );
      else out.push('');
    } else if (['string', 'word', 'space'].includes(n.type)) text += n.value;
    if (out.length > 200) {
      budget.status.limitReached = true;
      break;
    }
  }
  push();
  return out;
}
function declaredStyle(parent: Rule | AtRule | Root | undefined) {
  if (!parent) return '';
  const options: Record<string, string> = {};
  for (const node of parent.nodes ?? [])
    if (node.type === 'decl' && ['font-weight', 'font-style'].includes(node.prop.toLowerCase()))
      options[node.prop.toLowerCase()] = node.value.toLowerCase();
  const weight = options['font-weight'] || '';
  const slant = options['font-style'];
  if (weight && !/^(?:normal|bold|(?:[1-9]\d{0,2}|1000)(?: (?:[1-9]\d{0,2}|1000))?)$/i.test(weight))
    return '';
  return [weight, slant === 'italic' || slant === 'oblique' ? slant : ''].filter(Boolean).join(' ');
}
// Static hints only. No network activity, local URLs, imports or CSS are executed.
export function inspectCSS(css: string, status: ScanStatus = { limitReached: false }): FamilyRef[] {
  ensure(Buffer.byteLength(css) < 2_000_000, 'Use a stylesheet under 2 MB.');
  try {
    const doc = parse(css, { from: undefined });
    const found = new Map<string, FamilyRef>();
    function remember(family: string, style: string, role: Usage) {
      if (!family || generic.test(family)) return;
      const key = normalize(family);
      if (found.size >= 100 && !found.has(key)) {
        status.limitReached = true;
        return;
      }
      const entry: FamilyRef = found.get(key) ?? { family, styles: [], roles: [], source: 'CSS' };
      if (style && !entry.styles.includes(style)) {
        if (entry.styles.length < 30) entry.styles.push(style);
        else status.limitReached = true;
      }
      if (!entry.roles.includes(role)) entry.roles.push(role);
      found.set(key, entry);
    }
    // Only read declared family parameters. Never follow @import or src URLs.
    doc.walkAtRules(/^import$/i, (rule) => {
      if (rule.params.length > 4096) {
        status.limitReached = true;
        return;
      }
      const start = parseValue(rule.params).nodes[0];
      const value =
        start?.type === 'string'
          ? start.value
          : start?.type === 'function' && start.value.toLowerCase() === 'url'
            ? start.nodes[0]?.value
            : undefined;
      if (!value || !/^https:\/\/fonts\.googleapis\.com\/css2?\?/i.test(value)) return;
      const url = new URL(value);
      for (const param of url.searchParams.getAll('family')) {
        for (const item of param.split('|')) {
          const name = item.split(':')[0]!.trim();
          if (label.safeParse(name).success && !/[{}<>@:/\\]/.test(name)) remember(name, '', 'import');
        }
      }
    });
    const vars = new Map<string, string>();
    doc.walkDecls((d) => {
      if (variables.test(d.prop)) vars.set(d.prop, d.value);
    });
    const hints = new WeakMap<object, string>();
    const budget = { remaining: 4_000_000, status };
    doc.walkDecls(/^font(?:-family)?$/i, (d) => {
      let value = d.value;
      if (budget.remaining < 0) return;
      // Design tools often copy a bare declaration list, with the weight and slant at the root.
      const parent = d.parent;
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
      const face = parent?.type === 'atrule' && parent.name.toLowerCase() === 'font-face';
      for (const [index, family] of familyNames(value, vars, budget).entries())
        remember(family, style, face ? 'face' : index === 0 ? 'primary' : 'fallback');
    });
    return Array.from(found.values());
  } catch {
    throw new BuyfontError('Could not read that stylesheet. Use a plain CSS file.');
  }
}
// OS/2.usWeightClass and the variable wght axis use the CSS numeric scale.
// Some statically instanced variable fonts keep their original "Regular" name.
export function styleFromTables(
  name: string | undefined,
  weight: number | undefined,
  slant: 'italic' | 'oblique' | '',
  range?: { min: number; max: number },
) {
  const slope = slant ? ' ' + slant : '';
  if (range) return { style: `${range.min}–${range.max} variable` + slope };
  if (!weight || !Number.isInteger(weight) || weight < 1 || weight > 1000) return { style: name };
  const words = (name ?? '')
    .toLowerCase()
    .replace(/\b(?:italic|oblique)\b/g, '')
    .trim()
    .replace(/[\s-]+/g, '');
  const known = new Map<string, number>([
    ['thin', 100],
    ['extralight', 200],
    ['light', 300],
    ['regular', 400],
    ['normal', 400],
    ['medium', 500],
    ['semibold', 600],
    ['bold', 700],
    ['extrabold', 800],
    ['black', 900],
  ]);
  const canonical = known.get(words);
  const warning =
    canonical && canonical !== weight
      ? `The file calls this style “${name}” but its numeric weight is ${weight}. Confirm the exact cut with the seller.`
      : undefined;
  return {
    style: words && !canonical ? `${name} (${weight}${slope})` : String(weight) + slope,
    warning,
  };
}
export async function inspectFile(
  filename: string,
  data: Buffer,
  status?: ScanStatus,
): Promise<FamilyRef[]> {
  if (extname(filename).toLowerCase() === '.css') return inspectCSS(data.toString(), status);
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
    const name = font.getName('preferredSubfamily') || font.subfamilyName || '';
    const os2 = font['OS/2'];
    const slant =
      os2?.fsSelection?.oblique || /oblique/i.test(name)
        ? 'oblique'
        : os2?.fsSelection?.italic || /italic/i.test(name)
          ? 'italic'
          : '';
    const { style, warning } = styleFromTables(
      name ? label.parse(name) : undefined,
      os2?.usWeightClass,
      slant,
      font.variationAxes?.wght,
    );
    return [
      {
        family,
        styles: style ? [label.parse(style)] : [],
        source: 'font metadata',
        roles: ['file'],
        ...(warning ? { warning } : {}),
      },
    ];
  } catch {
    throw new BuyfontError('Could not read this font’s family name. Enter the name or seller link.');
  }
}
