import { useState } from 'preact/hooks';
import type { FamilyRef } from '../src/identify.js';
import { api, Back, base64, ErrorBox, errorMessage, fontPath, Icon, Wait } from './common.js';

export function Identify() {
  const [results, set] = useState<FamilyRef[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fileName, setName] = useState('');
  const [over, setOver] = useState(false);
  async function inspect(file?: File) {
    if (!file || busy) return;
    setBusy(true);
    setError('');
    set(undefined);
    setName(file.name);
    try {
      if (!/\.(?:css|woff2?|ttf|otf)$/i.test(file.name))
        throw Error('Choose a stylesheet or a single supported font file.');
      if (file.size >= (/\.css$/i.test(file.name) ? 2_000_000 : 16_000_000))
        throw Error('Use a stylesheet under 2 MB or a font under 16 MB.');
      const r = await api<{ families: FamilyRef[] }>('identify', {
        name: file.name,
        data: await base64(file),
      });
      set(r.families);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div class="narrow identify">
      <Back />
      <h1>Identify a font</h1>
      <p class="sub">
        Read the family names in a stylesheet or font file. Your file stays on this computer. Choosing a
        name starts a catalog search.
      </p>
      <label
        class="drop"
        data-over={over}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void inspect(e.dataTransfer?.files[0]);
        }}
      >
        <input
          type="file"
          aria-label="Choose a file"
          accept=".css,.woff2,.woff,.ttf,.otf"
          disabled={busy}
          onChange={(e) => {
            const input = e.currentTarget;
            void inspect(input.files?.[0]);
            input.value = '';
          }}
        />
        <Icon name="document-arrow-up" />
        <strong>{fileName || 'Drop a file here or choose a file'}</strong>
        <span class="hint">
          {fileName ? 'Choose another file' : 'CSS under 2 MB · WOFF2, WOFF, TTF or OTF under 16 MB'}
        </span>
      </label>
      <details class="picker-help">
        <summary>Identify text on a website</summary>
        <p>
          With the optional Chrome extension, select text and click Buyfont. Copy the request for your
          agent or search in this app.
        </p>
        <ol>
          <li>
            <a href="/buyfont-chrome.zip" download>
              Download the extension
            </a>{' '}
            and unzip it.
          </li>
          <li>
            Open <code>chrome://extensions</code>. Enable Developer mode and select{' '}
            <strong>Load unpacked</strong>. Choose the folder that contains <code>manifest.json</code>.
          </li>
          <li>
            Click the extension on this tab and connect it. On a website, select the text, click
            Buyfont, then choose <strong>Find in Buyfont</strong>.
          </li>
        </ol>
        <p>
          The extension reads font hints when you click it. It keeps the local app address only for this
          browser session.
        </p>
      </details>
      <ErrorBox message={error} />
      {busy ? <Wait text="Reading font names…" /> : null}
      {results ? (
        <div aria-live="polite">
          <h2>{results.length ? 'Choose a family' : 'No family names found'}</h2>
          <p class="hint">
            {results.length
              ? 'Check the name with the seller. The file alone does not establish licensing rights.'
              : 'Try a different file or search for the family by name.'}
          </p>
          <ul role="list" class="choices">
            {results.map((r) => (
              <li key={r.family}>
                <a href={'#' + fontPath(r.family)}>
                  <div>
                    <strong>{r.family}</strong>
                    <p>{r.styles.join(', ') || 'Style unspecified'}</p>
                  </div>
                  <span>{r.source}</span>
                  <Icon name="arrow-right" />
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
