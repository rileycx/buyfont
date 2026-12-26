import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { unzipSync, strFromU8 } from 'fflate';
import type { TypeReport } from '../figma/report.js';

// Exercise the distributed controller against a deliberately small read-only Plugin API fixture.
const files = unzipSync(readFileSync('dist/buyfont-figma.zip'));
const code = strFromU8(files['code.js']!);
const html = strFromU8(files['ui.html']!);
function controller() {
  const page: { selection: unknown[]; selectedTextRange?: unknown } = { selection: [] };
  let result: { report: TypeReport } | undefined;
  let changed: () => void;
  const ui = {
    postMessage(data: { report: TypeReport }) {
      result = structuredClone(data);
    },
    onmessage: undefined as undefined | ((value: string) => void),
  };
  const figma = Object.freeze({
    currentPage: page,
    ui,
    on(name: string, callback: () => void) {
      assert.equal(name, 'selectionchange');
      changed = callback;
    },
    showUI(value: string) {
      assert.equal(value, html);
    },
  });
  runInNewContext(code, { figma, __html__: html }, { timeout: 1000 });
  return {
    page,
    refresh: () => {
      ui.onmessage!('refresh');
      return result!.report;
    },
    change: () => {
      changed();
      return result!.report;
    },
  };
}
const text = (fn: (start: number, end: number) => unknown[]) =>
  Object.freeze({
    type: 'TEXT',
    visible: true,
    name: 'Private layer',
    characters: 'Private text',
    getRangeAllFontNames: fn,
  });
test('Figma ZIP has both template replacements and the UI makes no network requests', () => {
  assert.deepEqual(Object.keys(files).sort(), ['LICENSE.txt', 'README.txt', 'code.js', 'ui.html']);
  assert.match(html, /default-src 'none'/);
  assert.doesNotMatch(
    code + html,
    /https?:\/\/|fetch\(|XMLHttpRequest|WebSocket|loadFontAsync|readText\(|localStorage/,
  );
});
test('active text range wins over a frame, outputs include axes but omit text, layer and file identifiers', () => {
  const { page, refresh, change } = controller();
  assert.equal(refresh().faces.length, 0);
  let called = false;
  page.selection = [
    text(() => {
      called = true;
      return [];
    }),
  ];
  const calls: number[][] = [];
  page.selectedTextRange = {
    node: text((start, end) => {
      calls.push([start, end]);
      return [
        {
          family: 'Fraunces',
          style: 'Italic',
          variationSettings: { wght: 625, opsz: 14 },
          secret: 'Private',
        },
      ];
    }),
    start: 2,
    end: 6,
  };
  const report = change();
  assert.equal(called, false);
  assert.deepEqual(calls, [[2, 6]]);
  assert.deepEqual(report, {
    faces: [{ family: 'Fraunces', style: 'Italic', axes: { opsz: 14, wght: 625 } }],
    textLayers: 1,
    range: true,
    partial: false,
    missing: false,
  });
  assert.doesNotMatch(JSON.stringify(report), /Private/);
});
test('frame selection skips empty and hidden text, deduplicates styles and distinguishes axis values', () => {
  const { page, change } = controller();
  const base = { family: 'Studio', style: 'Regular' };
  const v = { ...base, variationSettings: { wght: 450, slnt: -5 } };
  let hidden = false;
  const skip = text(() => {
    hidden = true;
    return [];
  });
  page.selection = [
    {
      type: 'FRAME',
      visible: true,
      children: [
        { type: 'INSTANCE', visible: false, children: [skip] },
        { ...skip, opacity: 0 },
        { ...skip, characters: '' },
        text(() => [base, v]),
        {
          ...text(() => [
            base,
            { ...base, variationSettings: { slnt: -5, wght: 450 } },
            { ...base, variationSettings: { wght: 460 } },
          ]),
          type: 'TEXT_PATH',
          hasMissingFont: true,
        },
      ],
    },
  ];
  const result = change();
  assert.equal(result.textLayers, 2);
  assert.equal(hidden, false);
  assert.equal(result.faces.length, 3);
  assert.equal(result.missing, true);
  assert.equal(result.partial, false);
  assert.equal(result.faces[2]?.axes?.wght, 460);
});
test('unreadable and large Figma selections produce an explicit partial result', () => {
  const { page, refresh } = controller();
  page.selection = [
    text(() => {
      throw Error('Detached');
    }),
  ];
  assert.ok(refresh().partial);
  page.selection = [
    text(() => Array.from({ length: 305 }, (_, i) => ({ family: 'Sample', style: 'Style ' + i }))),
  ];
  const report = refresh();
  assert.ok(report.partial);
  assert.equal(report.faces.length, 300);
  page.selection = Array(5001).fill({ type: 'RECTANGLE', visible: true });
  assert.ok(refresh().partial);
});
