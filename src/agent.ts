import { referenceOnly } from './catalog/references.js';
import { type Plan, type Purchase } from './types.js';

// Stable next actions keep a host from mistaking a seller page, draft or subtotal for an order.
export function agentPlan(plan: Plan) {
  const { font, request, status, kit, questions, previous } = plan;
  if (font && referenceOnly(font))
    return {
      ...plan,
      instruction:
        'Stop here. Do not download, convert, embed or purchase a system font based on developer access. Confirm separate web rights with the rights holder.',
    };
  if (status === 'delivered' && kit?.kind === 'open') {
    const files = kit.files
      .map((f) => f.name)
      .filter((n) => n === 'fonts.css' || n === 'LICENSE.txt' || n.endsWith('.woff2'));
    const { options: _, ...delivery } = plan;
    return {
      ...delivery,
      websiteFiles: files,
      instruction:
        'For project installation use project_fonts with action add and kit.id as kitId. Otherwise keep websiteFiles together, load fonts.css and preserve license notices. Never publish source records.',
    };
  }
  if (status === 'existing_license')
    return {
      ...plan,
      instruction: plan.existingKitId
        ? 'Reuse the existing kit. For installation call project_fonts with action add, the existingKitId as kitId and a matching project profile. Do not pay again.'
        : 'Check existing_license and the original documents. Only request newLicense if the buyer explicitly needs new rights.',
    };
  if (status === 'choose_font')
    return {
      ...plan,
      instruction:
        'Resolve the exact edition from candidates or an official public seller URL. Ask if ambiguous. Never substitute.',
    };
  if (status === 'needs_info' && font) {
    // Resume by ID so the agent need not re-search or reinterpret a style suffix.
    const resume: Purchase = { ...request, font: font.id, prepareCart: false };
    delete resume.sellerUrl;
    for (const { field } of questions ?? []) if (field !== 'use') delete resume[field];
    return {
      ...plan,
      resume,
      missing: questions?.map((q) => q.field),
      instruction:
        'Use verified facts already in context. Ask the buyer for the remaining fields together in one message. Pass resume with the answers to buy_font. Never estimate traffic or infer the owner.',
    };
  }
  if (status === 'awaiting_approval' && plan.reviewId)
    return {
      ...plan,
      instruction:
        'Stop. Only the buyer may run buyfont review ' +
        plan.reviewId +
        ' in their own terminal. Check status before proceeding. Never answer for them.',
    };
  const check = previous?.length
    ? 'Earlier orders match this font, licensee and domain. Check the original styles, rights and term with existing_license before proceeding. '
    : '';
  const next =
    status === 'ready_to_prepare'
      ? 'When the buyer has authorized preparation and sharing the required details, repeat buy_font with prepareCart true. Verify the final checkout before payment.'
      : status === 'checkout_ready'
        ? 'Keep actionUrl private. Check the live checkout, terms, owner, renewal and total including tax. This is a provisional selection. Use review_checkout for an assisted order.'
        : status === 'manual_review'
          ? 'Verify the seller, web rights and current terms with an authorized tool. Stop if the seller requires the buyer. Any inquiry is an unsent draft.'
          : undefined;
  return next ? { ...plan, instruction: check + next } : plan;
}
