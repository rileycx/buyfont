import { useEffect, useState } from 'preact/hooks';
import {
  api,
  Back,
  Button,
  Copy,
  currency,
  Download,
  ErrorBox,
  errorMessage,
  External,
  Facts,
  Field,
  fontPath,
  Icon,
  type Go,
  type Result,
  Wait,
} from './common.js';
import { composeInquiry, type Inquiry } from '../src/inquiry.js';
import { cartProvider, selectionProvider } from '../src/capabilities.js';
import { Preview, type Specimen } from './preview.js';
import { ProjectPicker } from './projects.js';
import { Search } from './home.js';
import { OpenStyles, SellerStyles } from './styles.js';
import { selectHint, selectionText, hintStyles, type Selection } from '../src/hints.js';
import type { Font, Request, Details as Project } from '../src/types.js';

function matchesLabel(f: Font) {
  if (f.source === 'open') return f.license ?? 'Open license';
  if (f.source === 'direct') return 'Connected seller';
  if (cartProvider(f)) return 'Prepare cart';
  if (selectionProvider(f)) return 'Check selection';
  return f.webOffer ? 'Web option listed' : 'Review at seller';
}
function Matches({ plan, go }: { plan: Result; go: Go }) {
  return (
    <div class="narrow">
      <Back />
      <h1>{plan.candidates?.length ? 'Choose a listing' : 'Find the seller'}</h1>
      <p class="sub">{plan.message}</p>
      <Search go={go} initial={plan.request.font} />
      {plan.candidates?.length ? (
        <ul class="choices" role="list">
          {plan.candidates.map((f) => (
            <li key={f.id}>
              <a href={'#' + fontPath(f.id)}>
                <div>
                  <strong>{f.family}</strong>
                  <p>{f.seller}</p>
                </div>
                <span>{matchesLabel(f)}</span>
                <Icon name="chevron-right" />
              </a>
            </li>
          ))}
        </ul>
      ) : null}
      <Notes items={plan.notes} />
      {plan.fallback ? (
        <div class="inline-help">
          <p>
            Can’t find the right font? Search for its official page and paste the product link above.
          </p>
          <External url={plan.fallback.url}>Search the web</External>
        </div>
      ) : null}
    </div>
  );
}

function Notes({ items }: { items?: string[] }) {
  return items?.length ? (
    <ul class="notes" role="list">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  ) : null;
}
function fromForm(data: FormData, original: Request): Request {
  const text = (key: string) => String(data.get(key) ?? '').trim();
  const params: Request = { ...original };
  if (data.has('styles'))
    params.styles = text('styles')
      ? text('styles')
          .split(',')
          .map((s) => s.trim())
      : undefined;
  if (data.has('subsets'))
    params.subsets = text('subsets')
      ? text('subsets')
          .split(',')
          .map((s) => s.trim().toLowerCase())
      : undefined;
  if (data.has('licensee')) params.licensee = text('licensee') || undefined;
  if (data.has('domain')) params.domain = text('domain') || undefined;
  if (data.has('employees')) params.employees = Number(text('employees'));
  if (data.has('monthlyVisitors')) params.monthlyVisitors = Number(text('monthlyVisitors'));
  if (data.has('monthlyViews')) params.monthlyViews = Number(text('monthlyViews'));
  if (data.has('desktopComputers')) params.desktopComputers = Number(text('desktopComputers'));
  if (data.has('licenseTerm')) params.licenseTerm = text('licenseTerm');
  if (data.has('monthlyPageviews')) params.monthlyPageviews = Number(text('monthlyPageviews'));
  if (data.has('enterprise')) params.enterprise = text('enterprise') === 'yes';
  if (data.has('role')) params.role = text('role') === 'client' ? 'client' : 'self';
  return params;
}

function LicenseOwner({ font, values }: { font: Font; values: Project }) {
  const [licensee, owner] = useState(values.licensee ?? '');
  const [domain, site] = useState(values.domain ?? '');
  const [records, setRecords] = useState<Result['previous']>();
  useEffect(() => {
    setRecords(undefined);
    if (!licensee.trim() || !domain.includes('.')) return;
    let active = true;
    const timer = setTimeout(() => {
      void api<Result['previous']>('previous', { family: font.family, licensee, domain })
        .then((r) => {
          if (active) setRecords(r);
        })
        .catch(() => {});
    }, 350);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [font.family, licensee, domain]);
  return (
    <>
      <div class="pair">
        <Field
          name="licensee"
          prompt="License owner"
          value={values.licensee}
          onValue={owner}
          placeholder="Company or legal name"
        />
        <Field
          name="domain"
          prompt="Website"
          value={values.domain}
          onValue={site}
          placeholder="example.com"
        />
      </div>
      {records?.length ? (
        <div class="notice" role="status">
          <strong>Check your existing license first</strong>
          <p>
            This owner and website have saved records for {font.family}. Check each original license
            before buying again.
          </p>
          {records.map((record, i) => (
            <p key={i}>
              {record.orderId} · {record.styles.join(', ')}
            </p>
          ))}
          <a
            class="inline-link"
            href={'#library/' + encodeURIComponent(font.family)}
            target="_blank"
            rel="noopener noreferrer"
          >
            View in library <Icon name="arrow-up-right" />
          </a>
        </div>
      ) : null}
    </>
  );
}

function Details({
  plan,
  run,
  busy,
  preview,
}: {
  plan: Result;
  preview: (sample?: Specimen) => void;
  run: (r: Request, buy?: boolean) => void;
  busy: boolean;
}) {
  const [project, pick] = useState<Project>();
  const font = plan.font!,
    r = project ?? plan.request;
  const open = font.source === 'open';
  const dinamo = font.source === 'dinamo';
  const fontdue = cartProvider(font) === 'fontdue';
  const cart = !!cartProvider(font);
  const direct = font.source === 'direct';
  const shop = font.source === 'shop';
  const selection = selectionProvider(font);
  const showStyles = !shop;
  const [validation, warn] = useState('');
  const change = (data: FormData) => {
    const next = fromForm(data, { ...plan.request, font: font.id, prepareCart: cart || direct });
    if (open && (!next.styles || !next.subsets)) {
      warn('Choose a style and a character subset.');
      return;
    }
    warn('');
    run(next, open || cart || direct);
  };
  return (
    <form
      class="form"
      onSubmit={(e) => {
        e.preventDefault();
        change(new FormData(e.currentTarget));
      }}
    >
      {open ? (
        <OpenStyles plan={plan} preview={preview} />
      ) : showStyles ? (
        <SellerStyles plan={plan} />
      ) : null}
      {!open ? <ProjectPicker onChange={pick} /> : null}
      <div class="project-values" key={JSON.stringify(project ?? {})}>
        {!open ? <LicenseOwner font={font} values={r} /> : null}
        {dinamo || fontdue ? (
          <fieldset>
            <legend>Who are you buying for?</legend>
            <div class="radio">
              <label>
                <input
                  name="role"
                  type="radio"
                  value="self"
                  required
                  defaultChecked={r.role === 'self'}
                />
                Myself or my company
              </label>
              <label>
                <input
                  name="role"
                  type="radio"
                  value="client"
                  required
                  defaultChecked={r.role === 'client'}
                />
                A client
              </label>
            </div>
          </fieldset>
        ) : null}
        {font.metric === 'employees' ? (
          <Field
            name="employees"
            prompt="Company size"
            placeholder="Number of people"
            type="number"
            value={r.employees?.toString()}
            help={
              dinamo
                ? 'Count staff across the owner’s group, including subsidiaries, parents and affiliates.'
                : undefined
            }
          />
        ) : null}
        {dinamo ? (
          <fieldset>
            <legend>
              Is the group publicly traded, or did its revenue exceed €100 million last full calendar
              year?
            </legend>
            <div class="radio">
              <label>
                <input
                  type="radio"
                  name="enterprise"
                  value="no"
                  required
                  defaultChecked={r.enterprise === false}
                />
                No
              </label>
              <label>
                <input
                  type="radio"
                  name="enterprise"
                  value="yes"
                  required
                  defaultChecked={r.enterprise === true}
                />
                Yes
              </label>
            </div>
          </fieldset>
        ) : null}
        {font.metric === 'monthlyVisitors' ? (
          <Field
            name="monthlyVisitors"
            prompt="Monthly unique visitors"
            value={r.monthlyVisitors?.toString()}
            placeholder="Across covered sites"
            type="number"
          />
        ) : null}
        {font.metric === 'monthlyPageviews' ? (
          <Field
            name="monthlyPageviews"
            prompt="Monthly pageviews"
            value={r.monthlyPageviews?.toString()}
            placeholder="Expected pageviews"
            type="number"
            help={
              selection === 'lineto'
                ? 'Use the average monthly pageviews for this domain.'
                : 'Use the expected number of page loads per month.'
            }
          />
        ) : null}
      </div>
      {font.metric === 'monthlyViews' ? (
        <Field
          name="monthlyViews"
          type="number"
          prompt="Monthly views"
          value={plan.request.monthlyViews?.toString()}
          help="Use the seller’s definition of monthly views for the site."
        />
      ) : null}
      {font.hasDesktopTier ? (
        <Field
          name="desktopComputers"
          type="number"
          min={0}
          prompt="Desktop computers"
          value={plan.request.desktopComputers?.toString()}
          help="This license bundles desktop and web. Enter 0 if you won’t install desktop fonts."
        />
      ) : null}
      {font.durationChoices ? (
        <Field name="licenseTerm" prompt="License duration">
          <select
            id="licenseTerm"
            name="licenseTerm"
            required
            defaultValue={plan.request.licenseTerm ?? ''}
          >
            <option value="">Choose a term</option>
            {font.durationChoices.map((d) => (
              <option value={d} key={d}>
                {d}
              </option>
            ))}
          </select>
        </Field>
      ) : null}
      {fontdue ? (
        <p class="hint">
          Anyone with the cart link can see the selected fonts and license options. Confirm the owner
          and final total at checkout.
        </p>
      ) : null}
      {dinamo ? (
        <p class="hint">
          Dinamo receives the company tier and the client name for client orders. Anyone with the bag
          link can view it.
        </p>
      ) : null}
      {direct ? (
        <p class="hint">
          The connected seller receives the license details to calculate your final quote.
        </p>
      ) : null}
      <ErrorBox message={validation} />
      <div class="actions">
        <Button type="submit" loading={busy} primary>
          {busy
            ? 'Checking…'
            : open
              ? 'Get web kit'
              : shop
                ? 'Find web license'
                : direct
                  ? 'Request final quote'
                  : selection
                    ? 'Check selection'
                    : 'Prepare cart'}
          <Icon name={open ? 'arrow-down-tray' : 'arrow-right'} />
        </Button>
        {!open ? <span class="hint">No charge at this step.</span> : null}
      </div>
    </form>
  );
}
function Handoff({ plan, task, hint }: { plan: Result; task: string; hint?: Selection }) {
  const [privateLink, include] = useState(false);
  const [project, pick] = useState<Project>();
  const [extra, write] = useState('');
  const [toSeller, switchToSeller] = useState(false);
  const [edits, editQuote] = useState<Inquiry>();
  const hasCart = plan.status === 'checkout_ready' && plan.offer && plan.actionUrl;
  const canAdd = !plan.request.licensee && !plan.request.domain;
  const inquiry =
    plan.inquiry &&
    plan.font &&
    (edits ??
      composeInquiry(
        plan.font,
        { ...plan.request, ...(canAdd ? project : {}) },
        hint && !('fallback' in hint && hint.fallback) ? hintStyles(hint) : [],
      ));
  const text = [
    task,
    hint ? 'Unverified style hint from the buyer — ' + JSON.stringify(selectionText(hint)) : null,
    canAdd && project?.licensee ? 'License owner — ' + project.licensee : null,
    canAdd && project?.domain ? 'Website — ' + project.domain : null,
    extra.trim() ? 'Additional project details — ' + extra.trim() : null,
    privateLink && hasCart
      ? 'Private seller cart — ' +
        plan.actionUrl +
        '\nKeep this link private. Check every line before using it.'
      : null,
  ]
    .filter(Boolean)
    .join('\n');
  return (
    <div class="agent-note">
      {inquiry ? (
        <div class="switch" role="group" aria-label="Write a request">
          <button type="button" aria-pressed={!toSeller} onClick={() => switchToSeller(false)}>
            For your agent
          </button>
          <button type="button" aria-pressed={toSeller} onClick={() => switchToSeller(true)}>
            Ask for a quote
          </button>
        </div>
      ) : null}
      <h3>{toSeller ? 'Draft a request for the seller' : 'Hand off to your agent'}</h3>
      <p class="hint">
        {toSeller
          ? 'Check the seller, styles and project details. Copy the draft into your own email or the seller’s contact form. Nothing is sent here.'
          : 'The request includes the product link and the details you supply. Check the text before sharing.'}
      </p>
      {canAdd ? <ProjectPicker onChange={pick} disabled={!!edits} /> : null}
      {inquiry && toSeller ? (
        <>
          <Field name="quote-subject" prompt="Subject">
            <input
              id="quote-subject"
              value={inquiry.subject}
              onInput={(e) => editQuote({ ...inquiry, subject: e.currentTarget.value })}
            />
          </Field>
          <Field name="quote-message" prompt="Message">
            <textarea
              id="quote-message"
              rows={12}
              value={inquiry.body}
              onInput={(e) => editQuote({ ...inquiry, body: e.currentTarget.value })}
            />
          </Field>
          <div class="actions">
            <Copy value={inquiry.body} title="Copy message" primary />
            <Copy value={inquiry.subject} title="Copy subject" />
          </div>
        </>
      ) : (
        <>
          {!hasCart ? (
            <div class="field">
              <label for="extra">Details for your agent (optional)</label>
              <textarea
                id="extra"
                rows={2}
                placeholder="Family, styles, website or license owner"
                maxLength={500}
                value={extra}
                onInput={(e) => write(e.currentTarget.value)}
              />
            </div>
          ) : null}
          {hasCart ? (
            <label class="share-link">
              <input
                type="checkbox"
                checked={privateLink}
                onChange={(e) => include(e.currentTarget.checked)}
              />
              Include the private cart link. Anyone with this link may see the cart.
            </label>
          ) : null}
          <div class="actions">
            <Copy value={text} title="Copy request" />
            <a href="#agents" class="inline-link">
              Set up an agent
            </a>
          </div>
          <details>
            <summary>Read the request</summary>
            <pre>{text}</pre>
          </details>
        </>
      )}
      {edits && canAdd ? (
        <p class="hint">
          To change project,{' '}
          <button class="inline-link" type="button" onClick={() => editQuote(undefined)}>
            reset the edited draft
          </button>
          .
        </p>
      ) : null}
    </div>
  );
}
export function Install({ family }: { family: string }) {
  const snippet = `<link rel="stylesheet" href="/fonts/fonts.css">`;
  const css = 'font-family: ' + JSON.stringify(family) + ', sans-serif;';
  return (
    <div class="agent-note">
      <h3>Use on your site</h3>
      <p class="hint">
        Extract the website files to <code>/fonts/</code>. Add the link in the page head and the
        declaration to a CSS rule.
      </p>
      <div class="snippet">
        <code>{snippet}</code>
        <Copy value={snippet} title="Copy link" />
      </div>
      <div class="snippet">
        <code>{css}</code>
        <Copy value={css} title="Copy CSS" />
      </div>
    </div>
  );
}
export function FontPage({ id, go, hint }: { id: string; go: Go; hint?: Selection }) {
  const [plan, setPlan] = useState<Result>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState(false);
  const [sample, preview] = useState<Specimen>();
  async function run(request: Request, buy = false) {
    setBusy(true);
    setError('');
    try {
      const value = await api<Result>(buy ? 'buy' : 'plan', request);
      if (value.reviewId) {
        go('review/' + value.reviewId);
        return;
      }
      if (!buy && hint && value.status === 'open_license') {
        value.request.styles = selectHint(hint, value.options);
      }
      setPlan(value);
      setEdit(false);
      window.scrollTo({ top: 0, behavior: 'instant' });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void run({ font: id });
  }, [id]);
  if (!plan)
    return (
      <div class="narrow">
        <Back />
        {error ? (
          <>
            <ErrorBox message={error} />
            <Search go={go} />
          </>
        ) : (
          <Wait />
        )}
      </div>
    );
  if (!plan.font) return <Matches plan={plan} go={go} />;
  const { font, request, offer, kit, task } = plan;
  const open = font.source === 'open';
  const ask = edit || ['open_license', 'needs_info', 'ready_to_prepare'].includes(plan.status);
  const canEdit =
    !!selectionProvider(font) || !!cartProvider(font) || ['shop', 'direct'].includes(font.source);
  return (
    <div class="detail">
      {hint && 'styles' in hint ? <Back href="#identify" text="Back to files" /> : <Back />}
      <div class="detail-layout">
        <div class="context">
          <p class="eyebrow">
            {font.seller} · {open ? font.license : 'Web license'}
          </p>
          <h1>{font.family}</h1>
          {hint && !kit ? <p class="notice">{selectionText(hint)}</p> : null}
          <p class="sub" role="status">
            {busy ? 'Checking the seller’s current options…' : plan.message}
          </p>
          <div class="sources">
            <External url={font.url}>Product page</External>
            {font.termsUrl ? (
              <External url={open && ask ? font.url + '/license' : font.termsUrl}>
                {open ? 'Read license' : 'Licensing guidance'}
              </External>
            ) : null}
          </div>
          {open && ask && sample ? (
            <Preview id={font.id} specimen={sample} range={plan.options?.weightRange} />
          ) : null}
          <Notes
            items={open && ask && plan.status === 'open_license' ? plan.notes?.slice(1) : plan.notes}
          />
          {ask && plan.options?.families?.length ? (
            <details class="related">
              <summary>Other families in this collection</summary>
              {plan.options.families.map((f) => (
                <a href={'#' + fontPath(f.id)} key={f.id}>
                  {f.family}
                  <Icon name="arrow-right" />
                </a>
              ))}
            </details>
          ) : null}
        </div>
        <div class="action-pane">
          {ask ? (
            <>
              <h2>{open ? 'Build a web kit' : 'License details'}</h2>
              <Details plan={plan} run={run} busy={busy} preview={preview} />
            </>
          ) : kit ? (
            <>
              <h2>Web kit ready</h2>
              <Facts
                items={[
                  ['Styles', kit.styles.join(', ')],
                  ['License', kit.license],
                  ['Contents', kit.files.map((f) => f.name).join(', ')],
                ]}
              />
              <div class="actions">
                <Download id={kit.id} webOnly />
                <Download id={kit.id} />
                <a class="inline-link" href="#library">
                  License library
                </a>
              </div>
              <p class="hint">
                Website files include WOFF2, CSS and the license. The full ZIP also includes source and
                verification records.
              </p>
              <Install family={kit.family} />
            </>
          ) : offer ? (
            <>
              <h2>Review the cart</h2>
              <Facts
                items={[
                  ['Styles', offer.lines.join(', ')],
                  ['Licensee', request.licensee],
                  ['Domain', request.domain],
                  ['Coverage', offer.coverage],
                  ['Subtotal', offer.subtotal ? currency(offer.subtotal) : offer.displaySubtotal],
                  ['Final tax', 'Calculated by the seller'],
                ]}
              />
              <div class="actions">
                <External primary url={plan.actionUrl!}>
                  Continue to {font.seller}
                </External>
                {canEdit ? <Button onClick={() => setEdit(true)}>Edit details</Button> : null}
              </div>
              <p class="hint">This is a cart. No order has been placed.</p>
            </>
          ) : (
            <>
              <h2>{plan.selection ? 'Check your selection' : 'Continue with the seller'}</h2>
              {plan.selection ? (
                <Facts
                  items={[
                    ['Listed options', plan.selection.lines.join(' / ')],
                    ['License owner', request.licensee],
                    ['Website', request.domain],
                    ['Tier', plan.selection.tier],
                    ['Coverage', plan.selection.coverage],
                    ['Final total', 'Confirm at checkout'],
                  ]}
                />
              ) : null}
              <p>
                Confirm the web license, domain, term, and final price with {font.seller}. Your agent
                can bring the completed checkout here for approval.
              </p>
              <div class="actions">
                <External primary url={plan.actionUrl ?? font.url}>
                  Open seller
                </External>
                {canEdit ? <Button onClick={() => setEdit(true)}>Edit details</Button> : null}
              </div>
            </>
          )}
          <ErrorBox message={error} />
          {!ask && !kit && task ? <Handoff plan={plan} task={task} hint={hint} /> : null}
        </div>
      </div>
    </div>
  );
}
