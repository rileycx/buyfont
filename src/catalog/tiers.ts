import type { Font, Plan, Purchase, Question, WebTiers } from '../types.js';

type Tier = WebTiers['options'][number];
type Size = NonNullable<Tier['range']>['metric'];
const prompts: Record<Size, string> = {
  companyEmployees: 'How many employees does the licensed company have?',
  employees: 'How many employees are covered across the group?',
  monthlyPageviews: 'How many monthly pageviews does the seller count?',
  monthlyVisitors: 'How many monthly visitors does the seller count?',
  monthlyViews: 'How many monthly views under the seller’s definition?',
};

export function tierMetric(font: Font, request: Purchase) {
  return font.webTiers?.options.find((o) => o.licenseClass === request.licenseClass)?.range?.metric;
}

// Published rules help choose which web terms to inspect. They confer no rights
// and never provide payment instructions, executable adapters or a binding price.
export function planWebTiers(font: Font, request: Purchase): Plan {
  const { options } = font.webTiers!;
  const classes = [...new Set(options.flatMap((o) => (o.licenseClass ? [o.licenseClass] : [])))];
  const base: Plan = {
    font,
    request,
    status: 'manual_review',
    actionUrl: font.url,
    notes: font.notes,
    ...(font.publishedStyles ? { options: { styles: font.publishedStyles } } : {}),
    message: 'Check the license class and current web rights directly with this seller.',
  };
  const questions: Question[] = [];
  if (!request.licenseClass && classes.length) {
    const conditions = classes.map((c) => {
      const metric = options.find((o) => o.licenseClass === c)?.range?.metric;
      return metric ? c + ' (' + metric + ')' : c;
    });
    questions.push({
      field: 'licenseClass',
      prompt:
        'Confirm web use and include any applicable usage figure. ' + conditions.join(' or ') + '.',
      choices: classes,
    });
  } else if (request.licenseClass && !classes.includes(request.licenseClass)) return base;
  const metric = tierMetric(font, request);
  if (metric && request[metric] === undefined)
    questions.push({ field: metric, prompt: prompts[metric] });
  if (request.licenseClass && !metric && request.companyEmployees !== undefined)
    return {
      ...base,
      message:
        'The supplied company size does not apply to this license class. Confirm the intended rights with the seller.',
    };
  if (!request.styles)
    questions.push({
      field: 'styles',
      prompt: 'Which exact styles or package?',
      ...(font.publishedStyles ? { choices: font.publishedStyles } : {}),
    });
  if (!request.licensee)
    questions.push({ field: 'licensee', prompt: 'Which legal name should appear on the license?' });
  if (!request.domain) questions.push({ field: 'domain', prompt: 'Which website will use the font?' });
  const value = metric ? request[metric] : undefined;
  const matches = options.filter(
    (o) =>
      o.licenseClass === request.licenseClass &&
      (!o.range ||
        (value !== undefined &&
          o.range.min <= value &&
          (o.range.max === undefined || value <= o.range.max))),
  );
  if ((!classes.length || request.licenseClass) && (!metric || value !== undefined)) {
    if (matches.length !== 1)
      return {
        ...base,
        message: matches.length
          ? 'Published tiers overlap for this usage. Confirm the correct tier with the seller.'
          : 'No published tier covers this request. Ask the seller for a quote.',
      };
    const webTier = matches[0]!;
    base.webTier = webTier;
    base.actionUrl = webTier.url;
    base.notes = [...(base.notes ?? []), ...(webTier.note ? [webTier.note] : [])];
    base.message =
      webTier.billing === 'quote'
        ? 'This tier requires a seller quote. Review the unsent inquiry.'
        : 'Verify ' +
          webTier.name +
          (webTier.webModule ? ' and web module ' + webTier.webModule : '') +
          ' directly with the seller.' +
          (webTier.billing === 'recurring'
            ? ' Confirm the recurring price and billing interval.'
            : '') +
          ' Check the requested cuts and the current agreement. No checkout was prepared.';
  }
  return questions.length ? { ...base, status: 'needs_info', questions } : base;
}
