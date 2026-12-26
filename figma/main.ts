import { readType } from './selection.js';
figma.showUI(__html__, { width: 364, height: 488, themeColors: true, title: 'Buyfont' });
function refresh() {
  try {
    figma.ui.postMessage({ type: 'type-report', report: readType(figma.currentPage) });
  } catch {
    figma.ui.postMessage({ type: 'unavailable' });
  }
}
figma.on('selectionchange', refresh);
figma.ui.onmessage = (message: unknown) => {
  if (message === 'refresh') refresh();
};
