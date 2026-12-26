import { base64, Field } from './common.js';

export async function readDocuments(data: FormData) {
  const files = ['receipt', 'license', 'fonts'].flatMap((k) =>
    data.getAll(k).flatMap((file) => {
      if (!(file instanceof File) || !file.name) return [];
      return [
        {
          file,
          name: k === 'fonts' ? file.name : k + '.' + file.name.split('.').at(-1)?.toLowerCase(),
        },
      ];
    }),
  );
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
  return (
    <>
      <div class="pair">
        {['license', 'receipt'].map((n) => (
          <Field key={n} name={n} prompt={n === 'license' ? 'License' : 'Receipt'}>
            <input type="file" id={n} name={n} accept=".txt,.pdf" required />
          </Field>
        ))}
      </div>
      <Field
        name="fonts"
        prompt="Web fonts (optional)"
        help="Use PDF or TXT documents and WOFF2 files, up to 28 MB total."
      >
        <input id="fonts" name="fonts" type="file" multiple accept=".woff2" />
      </Field>
    </>
  );
}
