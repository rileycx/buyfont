import { writeFile, mkdir } from 'node:fs/promises';
import { z } from 'zod';
import { reviewTermsSchema } from '../dist/checkout/terms.js';
import { storeSchema } from '../dist/checkout/seller.js';
import { importDetails } from '../dist/import.js';
import { purchaseSchema } from '../dist/types.js';
import {
  quoteSchema,
  termsSchema,
  orderSchema,
  orderRequest,
  quoteRequest,
  issuedSchema,
} from '../dist/merchant.js';

// Input validation also includes runtime checks such as product origin and tax <= total.
const inputs = {
  purchase: purchaseSchema,
  terms: termsSchema,
  'review-terms': reviewTermsSchema,
  order: orderSchema,
  'quote-request': quoteRequest,
  quote: quoteSchema,
  'order-request': orderRequest,
  delivery: issuedSchema,
  sellers: z.array(storeSchema),
  import: importDetails,
};
await mkdir('schemas', { recursive: true });
for (const [name, input] of Object.entries(inputs)) {
  const schema = z.toJSONSchema(input, { io: 'input', target: 'draft-2020-12' });
  if (name === 'review-terms')
    schema.oneOf = [{ required: ['paymentLabel'] }, { required: ['paymentChoices'] }];
  await writeFile(
    'schemas/' + name + '.json',
    JSON.stringify({ ...schema, title: 'Buyfont ' + name }, null, 2) + '\n',
  );
}
