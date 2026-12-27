import { writeFile, mkdir } from 'node:fs/promises';
import { lockSchema } from '../dist/project/index.js';
import { z } from 'zod';
import { manifestSchema } from '../dist/discovery.js';
import { registrySchema, indexSchema, lookupSchema, lookupIndexSchema } from '../dist/registry.js';
import { collectionsSchema } from '../dist/catalog/marketplace.js';
import { openSnapshotSchema } from '../dist/catalog/public.js';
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
  'fonts-lock': lockSchema,
  buyfont: manifestSchema,
  'registry-index': indexSchema,
  catalog: registrySchema,
  lookup: lookupSchema,
  'lookup-index': lookupIndexSchema,
  myfonts: collectionsSchema,
  'open-catalog': openSnapshotSchema,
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
  if (name === 'buyfont') {
    schema.if = { properties: { checkout: { const: 'buyfont-v1' } }, required: ['checkout'] };
    schema.then = { properties: { products: { items: { required: ['styles'] } } } };
    schema.properties.products.items.properties.styles.uniqueItems = true;
  }
  if (name === 'review-terms')
    schema.oneOf = [{ required: ['paymentLabel'] }, { required: ['paymentChoices'] }];
  await writeFile(
    'schemas/' + name + '.json',
    JSON.stringify({ ...schema, title: 'Buyfont ' + name }, null, 2) + '\n',
  );
}
