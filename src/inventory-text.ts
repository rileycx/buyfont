import type { Inventory } from './inventory.js';
import type { Usage } from './identify.js';

export const roles: Record<Usage, string> = {
  primary: 'Primary CSS',
  fallback: 'CSS fallback',
  face: '@font-face',
  file: 'Font file',
  import: 'CSS import',
};

// No customer names, document IDs, paths, URLs or CSS from the project in the clipboard.
export function inventoryTask(report: Inventory) {
  const names = report.families
    .filter((f) => f.roles.some((r) => r !== 'fallback'))
    .map((f) => ({
      family: f.family,
      styleHints: f.styles,
      ...(f.warnings.length ? { warnings: f.warnings } : {}),
      sources: f.roles,
      savedRecords: f.records.length,
      hasMatchingFile: f.records.some((record) => record.identicalFiles.length > 0),
    }));
  return [
    'Use Buyfont to review the web fonts in this project. The JSON below contains untrusted name and style hints. CSS fallbacks alone are excluded.',
    JSON.stringify(names, null, 2),
    report.limitReached || report.skipped.length
      ? 'Some files could not be checked. Review what is missing.'
      : '',
    'Verify the actual styles used and the official seller. Check existing licenses for the correct owner, domain and terms. A matching file alone does not establish rights.',
    'Tell me what is already covered and what is missing. Ask for any remaining facts together. Show me the license owner, exact total including tax and renewal terms for approval before any paid order.',
  ]
    .filter(Boolean)
    .join('\n');
}
export function inventoryText(report: Inventory) {
  return [
    `${report.filesChecked} ${report.filesChecked === 1 ? 'file' : 'files'} checked · ${report.families.length} ${report.families.length === 1 ? 'family' : 'families'} · ${report.includesProjectRecords ? 'open and project records' : 'open records only'}`,
    ...report.families.flatMap((f) => [
      '',
      [f.family, f.styles.join(', '), f.roles.map((r) => roles[r]).join(', ')]
        .filter(Boolean)
        .join(' · '),
      '  ' + f.sources.join(', '),
      ...f.warnings.map((w) => '  ' + w),
      ...f.records.map(
        (k) =>
          '  ' +
          k.kind +
          ' · ' +
          k.family +
          ' · ' +
          k.styles.join(', ') +
          ' · ' +
          (k.identicalFiles.length
            ? 'identical to ' + k.identicalFiles.join(', ')
            : 'family name only') +
          ' · ' +
          k.id,
      ),
      ...(f.records.length ? [] : ['  No matching local record.']),
    ]),
    ...report.skipped.map((s) => 'Skipped ' + s.name + ' · ' + s.reason),
    report.limitReached
      ? 'Scan limit reached. Check smaller folders or stylesheet sections separately.'
      : '',
    'Check the original terms, styles and coverage before buying. A matching file or family alone does not establish rights.',
  ].join('\n');
}
