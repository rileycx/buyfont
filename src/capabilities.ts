import type { Font } from './types.js';

// Shared by the catalog, planner and interface. A seller link alone must never enable a cart.
export function cartProvider(font: Font) {
  if (font.source === 'dinamo') return 'dinamo';
  if (font.source !== 'foundry') return;
  if (font.id.startsWith('fontdue:') || font.id.startsWith('foundry:jtd:')) return 'fontdue';
  if (font.id.startsWith('foundry:swiss:')) return 'swiss';
  if (font.id.startsWith('foundry:grilli:')) return 'grilli';
  if (font.id.startsWith('foundry:klim:')) return 'klim';
  if (font.id.startsWith('foundry:commercial:')) return 'commercial';
}

// These storefronts expose current style or package choices without a transferable cart.
export function selectionProvider(font: Font) {
  if (font.source !== 'foundry') return;
  if (font.id.startsWith('foundry:pangram:')) return 'pangram';
  if (font.id.startsWith('foundry:djr:')) return 'djr';
  if (font.id.startsWith('foundry:lineto:')) return 'lineto';
  if (font.id.startsWith('foundry:ohno:')) return 'ohno';
  if (font.id.startsWith('foundry:general:')) return 'general';
}
