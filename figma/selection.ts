import type { TypeReport, StyleHint } from './report.js';
const clean = (v: string) =>
  v.length > 0 &&
  v.length <= 180 &&
  v.trim().length > 0 &&
  !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(v);
const MAX_NODES = 5000;
const MAX_STYLES = 300;
export function readType(page: Pick<PageNode, 'selectedTextRange' | 'selection'>): TypeReport {
  const range = page.selectedTextRange;
  const active = range && range.end > range.start ? range : undefined;
  const report: TypeReport = {
    faces: [],
    textLayers: 0,
    range: !!active,
    partial: false,
    missing: false,
  };
  const seen = new Set<string>();
  let visited = 0;
  const stack: SceneNode[] = [];
  function add(nodes: readonly SceneNode[]) {
    const count = Math.min(nodes.length, MAX_NODES - visited - stack.length);
    if (count < nodes.length) report.partial = true;
    for (let i = count - 1; i >= 0; i--) stack.push(nodes[i]!);
  }
  if (active) add([active.node]);
  else add(page.selection);
  while (stack.length) {
    const node = stack.pop()!;
    visited++;
    try {
      if (!node.visible || ('opacity' in node && node.opacity === 0)) continue;
      if (node.type !== 'TEXT' && node.type !== 'TEXT_PATH') {
        if ('children' in node) add(node.children);
        continue;
      }
      const start = active?.start ?? 0;
      const end = active?.end ?? node.characters.length;
      if (start === end) continue;
      report.textLayers++;
      if (node.hasMissingFont) report.missing = true;
      const styles = node.getRangeAllFontNames(start, end);
      for (const { family, style, variationSettings } of styles) {
        if (!clean(family) || !clean(style)) {
          report.partial = true;
          continue;
        }
        const axes: Record<string, number> = {};
        for (const tag of Object.keys(variationSettings ?? {}).sort()) {
          const value = variationSettings![tag]!;
          if (!/^[\x20-\x7e]{4}$/.test(tag) || !Number.isFinite(value)) {
            report.partial = true;
            continue;
          }
          axes[tag] = value;
        }
        const hint: StyleHint = { family, style };
        if (Object.keys(axes).length) hint.axes = axes;
        const key = JSON.stringify(hint);
        if (seen.has(key)) continue;
        if (seen.size >= MAX_STYLES) {
          report.partial = true;
          return report;
        }
        seen.add(key);
        report.faces.push(hint);
      }
    } catch {
      report.partial = true;
    }
  }
  return report;
}
