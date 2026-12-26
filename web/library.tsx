import { useEffect, useState } from 'preact/hooks';
import { Projects } from './projects.js';
import { Documents, readDocuments } from './documents.js';
import type { RecentReview } from '../src/checkout/ledger.js';
import type { Kit } from '../src/types.js';
import {
  api,
  Back,
  currency,
  Button,
  Download,
  ErrorBox,
  errorMessage,
  External,
  Facts,
  Field,
  Icon,
  Wait,
} from './common.js';

async function importKit(data: FormData) {
  const text = (key: string) => String(data.get(key)).trim();
  const info = {
    family: text('family'),
    styles: text('styles')
      .split(',')
      .map((s) => s.trim()),
    licensee: text('licensee'),
    domain: text('domain'),
    source: text('source'),
    orderId: text('orderId'),
  };
  const attachments = await readDocuments(data);
  return api<Kit>('import', { info, attachments });
}
function searchable(value: string) {
  return value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
}
export function Library({ initial = '' }: { initial?: string }) {
  const [query, filter] = useState(initial);
  const [kits, set] = useState<Kit[]>();
  const [reviews, orders] = useState<RecentReview[]>([]);
  const [error, setError] = useState('');
  const [add, setAdd] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<{ kits: Kit[]; reviews: RecentReview[] }>('kits')
      .then((r) => {
        set(r.kits);
        orders(r.reviews);
      })
      .catch((e) => setError(errorMessage(e)));
  }, []);
  const tokens = searchable(query).split(/\s+/).filter(Boolean);
  const matches = (...values: (string | undefined)[]) => {
    const text = searchable(values.join(' '));
    return tokens.every((t) => text.includes(t));
  };
  const visibleKits = kits?.filter((k) =>
    matches(
      k.family,
      ...k.styles,
      k.licensee,
      k.domain,
      k.orderId,
      k.licenseId,
      k.license,
      k.kind,
      k.source,
    ),
  );
  const visibleOrders = reviews.filter((r) =>
    matches(
      r.scope.family,
      ...r.scope.styles,
      r.scope.licensee,
      r.scope.domain,
      r.order?.orderId,
      r.order?.licenseId,
      r.seller,
      r.phase,
    ),
  );
  return (
    <div class="narrow library">
      <Back />
      <div class="line">
        <h1>License library</h1>
        <Button
          onClick={() => {
            setAdd(!add);
            setError('');
          }}
        >
          <Icon name={add ? 'x-mark' : 'plus'} />
          {add ? 'Cancel' : 'Import license'}
        </Button>
      </div>
      <p class="sub">
        Files stay on this computer. Keep private receipts and licensee details out of public projects.
      </p>
      {add ? (
        <form
          class="form import"
          onSubmit={async (e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            setBusy(true);
            setError('');
            try {
              const kit = await importKit(data);
              set([kit, ...(kits ?? [])]);
              filter('');
              setAdd(false);
            } catch (e) {
              setError(errorMessage(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          <h2>Import an existing purchase</h2>
          <div class="pair">
            <Field name="family" prompt="Font family" />
            <Field name="styles" prompt="Styles" placeholder="Regular, Italic" />
          </div>
          <div class="pair">
            <Field name="licensee" prompt="License owner" />
            <Field name="domain" prompt="Website" placeholder="example.com" />
          </div>
          <Field
            name="source"
            prompt="Public seller page"
            type="url"
            placeholder="https://…"
            help="Use the product URL without a private download or order link."
          />
          <Field name="orderId" prompt="Seller order number" />
          <Documents />
          <div>
            <Button primary type="submit" loading={busy}>
              Import records
            </Button>
          </div>
        </form>
      ) : null}
      <ErrorBox message={error} />
      {!kits && !error ? <Wait text="Opening the library…" /> : null}
      {!add ? <Projects /> : null}
      {kits && (kits.length || reviews.length) ? (
        <div class="field library-search">
          <label for="filter">Search your library</label>
          <input
            id="filter"
            type="search"
            value={query}
            onInput={(e) => filter(e.currentTarget.value)}
            placeholder="Family, client, domain or order"
            spellcheck={false}
            autoComplete="off"
          />
          {tokens.length ? (
            <p role="status" class="hint">
              {!visibleKits?.length && !visibleOrders.length
                ? 'No matching records.'
                : `${visibleKits?.length ?? 0} kits · ${visibleOrders.length} orders or approvals`}
            </p>
          ) : null}
        </div>
      ) : null}
      {visibleOrders.length ? (
        <details
          class="orders"
          open={
            !!tokens.length ||
            visibleOrders.some((r) =>
              ['pending', 'approved', 'claimed', 'unknown', 'processing', 'reported'].includes(r.phase),
            )
          }
        >
          <summary>Orders and approvals ({visibleOrders.length})</summary>
          <ul role="list" class="choices">
            {visibleOrders.map((r) => (
              <li key={r.id}>
                <a href={'#review/' + r.id}>
                  <div>
                    <strong>{r.scope.family}</strong>
                    <p>
                      {r.scope.licensee} · {new Date(r.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <span>
                    {currency(r.total)} · {r.phase.replace('unknown', 'check payment')}
                  </span>
                  <Icon name="chevron-right" />
                </a>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {kits?.length === 0 && !reviews.length && !add ? (
        <div class="empty">
          <Icon name="folder-open" />
          <h2>Your library is empty</h2>
          <p>Get an open font or import your first purchase.</p>
          <a href="#" class="button primary">
            Find a font
            <Icon name="arrow-right" />
          </a>
        </div>
      ) : null}
      {visibleKits?.map((k) => (
        <details class="record" key={k.id}>
          <summary>
            <div>
              <strong>{k.family}</strong>
              <p>
                {k.styles.join(', ')} · {new Date(k.createdAt).toLocaleDateString()}
              </p>
            </div>
            <span class="flag">
              {
                {
                  open: 'Open license',
                  direct: 'Seller issued',
                  demo: 'Simulation',
                  imported: 'Imported',
                }[k.kind]
              }
            </span>
            <Icon name="chevron-down" />
          </summary>
          <Facts
            items={[
              ['License', k.license],
              ['Owner', k.licensee],
              ['Website', k.domain],
              ['Order', k.orderId],
              ['License ID', k.licenseId],
              ['Files', k.files.map((f) => f.name).join(', ')],
              ['Local folder', <code>{k.location}</code>],
            ]}
          />
          <div class="actions">
            {k.kind === 'open' ? (
              <>
                <Download id={k.id} webOnly />
                <a class="inline-link" href={'#web/' + k.id}>
                  Try saved files
                </a>
              </>
            ) : null}
            <Download id={k.id} />
            {k.kind !== 'demo' ? <External url={k.source}>Seller</External> : null}
          </div>
        </details>
      ))}
    </div>
  );
}
