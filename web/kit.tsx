import { useEffect, useState } from 'preact/hooks';
import type { websiteKit } from '../src/vault.js';
import { api, Download, ErrorBox, errorMessage, External, Wait } from './common.js';
import { Install } from './font.js';
import { Preview } from './preview.js';

type WebsiteKit = Awaited<ReturnType<typeof websiteKit>>;
export function Website({ id }: { id: string }) {
  const [kit, setKit] = useState<WebsiteKit>();
  const [choice, choose] = useState(0);
  const [error, setError] = useState('');
  useEffect(() => {
    api<WebsiteKit>('website', { id })
      .then(setKit)
      .catch((e) => setError(errorMessage(e)));
  }, [id]);
  if (!kit)
    return (
      <div class="narrow">
        {error ? <ErrorBox message={error} /> : <Wait text="Opening your web kit…" />}
      </div>
    );
  const entries = kit.styles.flatMap((style) => kit.subsets.map((subset) => ({ style, subset })));
  const specimen = entries[choice]!;
  return (
    <article class="narrow website">
      <p class="eyebrow">Web kit ready</p>
      <h1>{kit.family}</h1>
      <p class="sub">
        {kit.count} WOFF2 {kit.count === 1 ? 'file' : 'files'} · CSS · {kit.license}
      </p>
      <div class="actions">
        <Download id={id} webOnly primary />
        <External url={kit.source}>Font source</External>
      </div>
      <div class="action-pane">
        {entries.length > 1 ? (
          <div class="field">
            <label for="specimen">Preview style and subset</label>
            <select
              id="specimen"
              value={choice}
              onChange={(e) => choose(Number(e.currentTarget.value))}
            >
              {entries.map(({ style, subset }, index) => (
                <option key={index} value={index}>
                  {style} · {subset}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        <Preview id={id} specimen={specimen} storedIndex={choice} range={kit.weightRange} />
        <Install family={kit.family} />
        <p class="hint">
          Keep LICENSE.txt with the fonts. Check the included attribution and license terms before
          publishing.
        </p>
      </div>
    </article>
  );
}
