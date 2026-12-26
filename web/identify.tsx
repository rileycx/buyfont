import { useRef, useState, useEffect } from 'preact/hooks';
import type { Details } from '../src/types.js';
import type { Inventory } from '../src/inventory.js';
import { filePath } from '../src/hints.js';
import { roles, inventoryTask } from '../src/inventory-text.js';
import { api, Back, base64, Copy, ErrorBox, errorMessage, Icon, Wait } from './common.js';
import { ProjectPicker } from './projects.js';

export function Identify({ hidden = false }: { hidden?: boolean }) {
  const [results, set] = useState<Inventory>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fileName, setName] = useState('');
  const [over, setOver] = useState(false);
  const selected = useRef<File[]>([]);
  const project = useRef<Details | undefined>(undefined);
  async function inspect(files: File[]) {
    if (!files.length || busy) return;
    setBusy(true);
    setError('');
    set(undefined);
    selected.current = [];
    setName('');
    try {
      if (files.length > 32 || files.reduce((n, f) => n + f.size, 0) > 28_000_000)
        throw Error(
          'Choose up to 32 files totaling at most 28 MB. Use buyfont inventory for a larger folder.',
        );
      if (files.some((f) => !/\.(?:css|woff2?|ttf|otf)$/i.test(f.name)))
        throw Error('Choose stylesheets and supported font files only.');
      if (files.some((f) => f.size >= (/\.css$/i.test(f.name) ? 2_000_000 : 16_000_000)))
        throw Error('Use stylesheets under 2 MB and fonts under 16 MB.');
      setName(files.length === 1 ? files[0]!.name : files.length + ' files selected');
      selected.current = files;
      const uploads = await Promise.all(
        files.map(async (file) => ({ name: file.name, data: await base64(file) })),
      );
      const { licensee, domain } = project.current ?? {};
      set(await api<Inventory>('inventory', { files: uploads, licensee, domain }));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!hidden && selected.current.length) void inspect(selected.current);
  }, [hidden]);
  return (
    <div class="narrow identify" hidden={hidden}>
      <Back />
      <h1>Identify a font</h1>
      <p class="sub">
        Check stylesheets and font files against saved kits. Choose a project to include its private
        records. Files stay on this computer.
      </p>
      <ProjectPicker
        id="identify-project"
        disabled={busy}
        onChange={(details) => {
          project.current = details;
          void inspect(selected.current);
        }}
      />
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
          void inspect(Array.from(e.dataTransfer?.files ?? []));
        }}
      >
        <input
          type="file"
          multiple
          aria-label="Choose a file or several files"
          accept=".css,.woff2,.woff,.ttf,.otf"
          disabled={busy}
          onChange={(e) => {
            const input = e.currentTarget;
            void inspect(Array.from(input.files ?? []));
            input.value = '';
          }}
        />
        <Icon name="document-arrow-up" />
        <strong>{fileName || 'Drop files here or choose files'}</strong>
        <span class="hint">
          {fileName ? 'Choose different files' : 'CSS under 2 MB · WOFF2, WOFF, TTF or OTF under 16 MB'}
        </span>
        {!fileName ? <span class="hint">Up to 32 files · 28 MB total</span> : null}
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
      {results ? <Report report={results} /> : null}
    </div>
  );
}

function Report({ report }: { report: Inventory }) {
  const { families, skipped, limitReached, includesProjectRecords } = report;
  const copyable = families.some((f) => f.roles.some((r) => r !== 'fallback'));
  return (
    <section class="inventory" aria-live="polite">
      <h2>{families.length ? 'Choose a family' : 'No family names found'}</h2>
      <p class="hint">
        {families.length
          ? `Checked ${includesProjectRecords ? 'open kits and this project’s records' : 'open kits only'}. Select a name to search the catalog. Check the original license before using a font.`
          : 'Try different files or search for a family by name.'}
      </p>
      {limitReached ? (
        <p class="notice">Some names could not be checked. Try smaller groups of files.</p>
      ) : null}
      {skipped.map((s, i) => (
        <p key={i} class="notice">
          {s.name} · {s.reason}
        </p>
      ))}
      <ul role="list" class="choices">
        {families.map((r) => (
          <li key={r.family}>
            <a href={'#' + filePath(r)}>
              <div>
                <strong>{r.family}</strong>
                <p>{r.styles.join(', ') || 'Style unspecified'}</p>
              </div>
              <span>{r.roles.map((role) => roles[role]).join(' · ')}</span>
              <Icon name="arrow-right" />
            </a>
            {r.warnings.map((w) => (
              <p key={w} class="notice">
                {w}
              </p>
            ))}
            {r.roles.length === 1 && r.roles[0] === 'fallback' ? (
              <p class="hint">Only listed as a fallback. Verify what is actually rendered.</p>
            ) : null}
            {r.records.length ? (
              <div class="inventory-records">
                {r.records.map((record) => (
                  <div key={record.id}>
                    <p>
                      <strong>
                        {record.identicalFiles.length ? 'Identical file' : 'Family name only'}
                      </strong>{' '}
                      ·{' '}
                      {record.kind === 'open'
                        ? 'Open kit'
                        : record.kind === 'imported'
                          ? 'Unverified purchase'
                          : 'Seller kit'}{' '}
                      · {record.family} · {record.styles.join(', ')}
                    </p>
                    {record.identicalFiles.length ? <p>{record.identicalFiles.join(', ')}</p> : null}
                    <a
                      class="inline-link"
                      href={
                        record.kind === 'open'
                          ? '#web/' + record.id
                          : '#library/' + encodeURIComponent(record.family)
                      }
                    >
                      {record.kind === 'open' ? 'Try saved files' : 'Check original documents'}
                      <Icon name="arrow-right" />
                    </a>
                  </div>
                ))}
              </div>
            ) : (
              <p class="hint">No matching record in this search.</p>
            )}
            <details>
              <summary>
                Found in {r.sources.length} {r.sources.length === 1 ? 'file' : 'files'}
              </summary>
              {r.sources.map((name) => (
                <p key={name}>{name}</p>
              ))}
            </details>
          </li>
        ))}
      </ul>
      {copyable ? (
        <div class="agent-note">
          <h3>Review these fonts with an agent</h3>
          <p class="hint">
            Share the names, style hints and match counts. This leaves out file paths, client details
            and families listed only as fallbacks.
          </p>
          <div class="actions">
            <Copy title="Copy for agent" value={inventoryTask(report)} primary />
          </div>
          <details>
            <summary>Read the request</summary>
            <pre>{inventoryTask(report)}</pre>
          </details>
        </div>
      ) : null}
    </section>
  );
}
