import { useState } from 'preact/hooks';
import { base64, Field } from './common.js';

export async function readDocuments(data: FormData) {
  const files = ['bundle', 'receipt', 'license', 'fonts'].flatMap((k) =>
    data.getAll(k).flatMap((file) => {
      if (!(file instanceof File) || !file.name) return [];
      if (file.size === 0 || file.size >= 16_000_000)
        throw Error('Choose nonempty files under 16 MB each.');
      if (k === 'bundle' && !/\.zip$/i.test(file.name))
        throw Error('Choose a .zip file from the seller.');
      if (k === 'fonts' && !/\.woff2$/i.test(file.name))
        throw Error('Use WOFF2 files for the web fonts.');
      if (['license', 'receipt'].includes(k) && !/\.(?:txt|pdf)$/i.test(file.name))
        throw Error('Use a PDF or text file for each document.');
      return [
        {
          file,
          name:
            k === 'fonts'
              ? file.name
              : k === 'bundle'
                ? 'delivery.zip'
                : k + '.' + file.name.split('.').at(-1)?.toLowerCase(),
        },
      ];
    }),
  );
  if (files.length > 32) throw Error('Choose up to 32 files or a seller ZIP.');
  if (files.reduce((n, f) => n + f.file.size, 0) > 28_000_000)
    throw Error('Choose up to 28 MB of files.');
  if (new Set(files.map((f) => f.name.toLowerCase())).size !== files.length)
    throw Error('Choose unique file names.');
  const attachments = await Promise.all(
    files.map(async (f) => ({ name: f.name, data: await base64(f.file) })),
  );
  return attachments;
}
export function Documents() {
  const [bundle, setBundle] = useState(false);
  return (
    <>
      <Field
        name="bundle"
        prompt="Seller ZIP (optional)"
        help="Buyfont looks for a license, receipt and WOFF2 files. Add any missing documents below."
      >
        <input
          type="file"
          id="bundle"
          name="bundle"
          accept=".zip"
          onChange={(e) => setBundle(!!e.currentTarget.files?.length)}
        />
      </Field>
      <div class="pair">
        {['license', 'receipt'].map((n) => (
          <Field key={n} name={n} prompt={n === 'license' ? 'License' : 'Receipt'}>
            <input type="file" id={n} name={n} accept=".txt,.pdf" required={!bundle} />
          </Field>
        ))}
      </div>
      <Field
        name="fonts"
        prompt="Web fonts (optional)"
        help="Use PDF or TXT documents and WOFF2 files. Each file must be under 16 MB, up to 28 MB total."
      >
        <input id="fonts" name="fonts" type="file" multiple accept=".woff2" />
      </Field>
    </>
  );
}
