import { referenceOnly } from './catalog/references.js';
import { z } from 'zod';
import { marketFamily, productHandle, collectionProductStyle } from './catalog/marketplace.js';
import { planWebTiers, tierMetric } from './catalog/tiers.js';
import { cartProvider, selectionProvider } from './capabilities.js';
import { resolveFont, applyProject, planFor } from './engine.js';
import { projectKits, profile } from './vault.js';
import { details, projectName, purchaseSchema, same, friendly, type Font, type Kit } from './types.js';

export const planningSchema = z.strictObject({
  fonts: z
    .array(purchaseSchema.shape.font)
    .min(1)
    .max(25)
    .describe('Public family names, product links or listing IDs. Use one entry per typeface.'),
  offline: z
    .boolean()
    .optional()
    .describe('Use the bundled public index, without making any network requests.'),
  profile: projectName.optional(),
  usage: details
    .pick({
      monthlyPageviews: true,
      monthlyVisitors: true,
      monthlyViews: true,
      employees: true,
      companyEmployees: true,
      desktopComputers: true,
    })
    .optional()
    .describe(
      'Known figures for this project. Keep the seller’s units distinct. Used only for local planning.',
    ),
  swissPlan: purchaseSchema.shape.swissPlan,
  licenseClass: purchaseSchema.shape.licenseClass,
});

const listing = (f: Font) => ({
  id: f.id,
  family: f.family,
  seller: f.seller,
  url: f.url,
  ...(f.publisher ? { publisher: f.publisher } : {}),
});
async function one(
  font: string,
  project: Omit<z.input<typeof planningSchema>, 'fonts'>,
  local: Kit[],
  publicOnly: boolean,
) {
  // Never let saved values turn planning into a checkout, lookup by customer or trial download.
  const request = purchaseSchema.parse({ font });
  const match = await resolveFont(request, publicOnly, project.offline);
  if ('status' in match)
    return {
      input: font,
      status: 'choose_font',
      candidates: match.candidates?.slice(0, 5).map(listing),
      message: match.message,
    };
  const product = {
    input: font,
    ...listing(match),
    termsUrl: match.termsUrl,
    requestedStyles: request.styles,
    ...(match.notes?.length ? { notes: match.notes } : {}),
  };
  if (referenceOnly(match)) return { ...product, status: 'reference_only', message: match.notes![0] };
  if (match.source === 'demo' || match.source === 'web')
    return {
      ...product,
      status: 'verify_seller',
      message: 'Confirm the exact public listing and seller before proceeding.',
    };
  const prior = local
    .filter(
      (k) =>
        (match.source === 'open' ? k.kind === 'open' : k.kind !== 'open') &&
        (same(k.family, match.family) ||
          (marketFamily(match) && collectionProductStyle(match, k.family, k.source))),
    )
    .map(({ id, kind, styles }) => ({ id, kind, styles }));
  if (match.source === 'open')
    return { ...product, status: 'open_catalog', license: match.license, records: prior };
  const adapter = cartProvider(match);
  const swiss = adapter === 'swiss';
  if (swiss) request.swissPlan = project.swissPlan;
  // Leave the owner and site unset while asking the adapter for its questions. Only
  // merge project facts after that call. No shop receives a project value.
  if (match.webTiers) request.licenseClass = project.licenseClass;
  const draft = await planFor(request, match, false);
  const filled = { ...request, profile: project.profile };
  await applyProject(filled, match);
  const sizes = { ...filled, ...project.usage };
  const key = tierMetric(match, request);
  if (key && project.usage?.[key] !== undefined) filled[key] = project.usage[key];
  const plan = match.webTiers ? planWebTiers(match, filled) : draft;
  const questions = plan.questions?.filter(({ field }) => sizes[field] === undefined) ?? [];
  const metric = swiss
    ? request.swissPlan === 'company'
      ? 'companyEmployees'
      : undefined
    : (match.metric ?? tierMetric(match, request));
  const route =
    match.source === 'direct'
      ? 'connected_seller'
      : marketFamily(match) && productHandle(match)
        ? 'check_variant'
        : adapter || (match.source === 'shop' && match.webOffer)
          ? 'cart'
          : selectionProvider(match)
            ? 'selection'
            : 'verify_seller';
  return {
    ...product,
    status: plan.status === 'manual_review' ? 'verify_seller' : 'commercial',
    route,
    metric,
    ...(match.webTiers
      ? { webTiers: match.webTiers, webTier: plan.webTier, actionUrl: plan.actionUrl }
      : {}),
    ...(swiss && !request.swissPlan ? { companyMetric: 'companyEmployees' } : {}),
    ...(plan.status === 'manual_review' || match.webTiers ? { message: plan.message } : {}),
    questions,
    records: prior,
  };
}

// A single response for the whole project. Keep input order, including mistakes, and
// keep a failure in one shop from discarding other results.
export async function planFonts(raw: z.input<typeof planningSchema>, publicOnly = false) {
  const { fonts, ...project } = planningSchema.parse(raw);
  if (publicOnly) delete project.profile;
  const local = publicOnly
    ? []
    : await projectKits(project.profile ? await profile(project.profile) : {});
  const items = [];
  const missing = new Set<string>();
  for (const font of fonts) {
    try {
      const item = await one(font, project, local, publicOnly);
      items.push(item);
      if ('questions' in item) for (const question of item.questions ?? []) missing.add(question.field);
    } catch (e) {
      items.push({ input: font, status: 'unavailable', message: friendly(e) });
    }
  }
  return {
    items,
    missing: [...missing],
    instruction:
      'Check matching records and exact editions first. Ask for outstanding facts together, respecting each seller’s counting rules. Styles are requested, not checked. No quote, cart or download was requested.',
  };
}
