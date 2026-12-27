import { referenceOnly } from './catalog/references.js';
import type { Font, Purchase } from './types.js';

export interface Inquiry {
  subject: string;
  body: string;
}
export const metricNames = {
  monthlyPageviews: 'Monthly pageviews',
  monthlyVisitors: 'Monthly unique visitors',
  employees: 'Employees',
  companyEmployees: 'People at the licensed company',
  monthlyViews: 'Monthly views',
} as const;
const usageText = {
  web: 'a website',
  'web-app': 'a web app',
  app: 'an app',
  desktop: 'a desktop project',
  other: 'a custom project',
} as const;
type Facts = Pick<
  Purchase,
  | 'use'
  | 'licenseClass'
  | 'styles'
  | 'licensee'
  | 'domain'
  | 'role'
  | 'swissPlan'
  | 'companyEmployees'
  | 'sharingExtension'
  | 'licenseTerm'
  | 'monthlyPageviews'
  | 'monthlyVisitors'
  | 'monthlyViews'
  | 'employees'
  | 'desktopComputers'
  | 'enterprise'
>;

// This is deliberately a pure text formatter. It never opens a mail client or a checkout.
// Accept the public listing and verified facts, never the cart or the entire project record.
export function composeInquiry(
  font: Font,
  facts: Facts,
  styleHints: string[] = [],
): Inquiry | undefined {
  if (font.source === 'open' || font.source === 'demo' || referenceOnly(font)) return;
  const product = new URL(font.url);
  const family = font.source === 'web' && font.family === font.seller ? undefined : font.family;
  const usage = usageText[facts.use];
  const computer = font.hasDesktopTier ? facts.desktopComputers : undefined;
  const metric =
    font.metric ??
    font.webTiers?.options.find((o) => o.licenseClass === facts.licenseClass)?.range?.metric;
  const swiss = font.id.startsWith('foundry:swiss:');
  const amount = swiss ? undefined : metric && facts[metric];
  const enterprise = font.source === 'dinamo' && (facts.enterprise || Number(facts.employees) > 2000);
  const web = facts.use === 'web' || facts.use === 'web-app';
  const lines = [
    'Hello,',
    '',
    `I’d like to use ${family ?? 'the typeface on this page'} ${facts.use === 'web' ? 'on' : 'in'} ${usage}. Could you send ${enterprise ? 'an enterprise license quote' : 'a license quote'}?`,
    product.origin + product.pathname,
    '',
    facts.styles?.length
      ? 'Requested styles — ' + facts.styles.join(', ')
      : styleHints.length
        ? 'The project references ' + styleHints.join(', ') + '. Could you confirm the matching styles?'
        : undefined,
    facts.licensee ? 'License owner — ' + facts.licensee : undefined,
    web && facts.domain ? 'Website — ' + facts.domain : undefined,
    metric && amount !== undefined
      ? metricNames[metric] + ' — ' + amount.toLocaleString('en-US')
      : undefined,
    font.id.startsWith('foundry:rene:') && facts.monthlyPageviews
      ? 'Three-month average pageviews per month — ' + facts.monthlyPageviews.toLocaleString('en-US')
      : undefined,
    swiss && facts.swissPlan ? 'Swiss Typefaces plan — ' + facts.swissPlan : undefined,
    swiss && facts.swissPlan === 'company' && facts.companyEmployees !== undefined
      ? 'Employees of the licensed company — ' + facts.companyEmployees.toLocaleString('en-US')
      : undefined,
    swiss && facts.swissPlan === 'company' && facts.sharingExtension !== undefined
      ? 'Sharing Extension — ' + (facts.sharingExtension ? 'include' : 'exclude')
      : undefined,
    computer !== undefined ? 'Desktop computers — ' + computer.toLocaleString('en-US') : undefined,
    facts.licenseClass && font.webTiers ? 'Requested license class — ' + facts.licenseClass : undefined,
    facts.licenseTerm ? 'Requested term — ' + facts.licenseTerm : undefined,
    '',
    facts.role === 'client'
      ? 'I’m buying on behalf of a client. How can we cover the work I do for them?'
      : undefined,
    '',
    web
      ? 'Please confirm the included styles, traffic or company limits, permitted domains and whether we can self-host WOFF2 files.'
      : 'Please confirm the included styles, permitted uses and applicable limits.',
    '',
    'Please include the agreement, license term, renewal costs and a purchase link. I’d appreciate the final price and currency including taxes and fees, or a list of details you need to calculate it.',
    '',
    'Thank you.',
  ];
  return {
    subject: `${enterprise ? 'Enterprise license' : 'License'} quote for ${family ?? usage}${family && web ? ' on the web' : ''}`,
    body: lines
      .filter((v) => v !== undefined)
      .join('\n')
      .replace(/\n{3,}/g, '\n\n'),
  };
}
