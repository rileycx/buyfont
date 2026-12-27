import type { Font } from '../types.js';

// These links identify system font licenses. Never treat them as products or
// give an agent instructions to obtain or convert a developer download.
export const systemFonts: Font[] = ['SF Pro', 'SF Mono', 'SF Compact'].map((family) => ({
  id: 'reference:apple:' + family.toLowerCase().replace(' ', '-'),
  family,
  seller: 'Apple',
  source: 'foundry',
  url: 'https://developer.apple.com/fonts/',
  termsUrl: 'https://developer.apple.com/fonts/',
  ...(family === 'SF Pro'
    ? { relatedNames: ['San Francisco', 'SF Pro Text', 'SF Pro Display', 'SF Pro Rounded'] }
    : {}),
  notes: [
    'Reference only. Apple’s developer download does not establish a web embedding license. Check the current Apple terms and separate written rights. Never extract, convert or host a system font from a device.',
  ],
}));
export const referenceOnly = (font: Font) => font.id.startsWith('reference:apple:');
