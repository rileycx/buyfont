import { useEffect, useRef, useState } from 'preact/hooks';
import { api, Button, Copy, ErrorBox, Field, Icon, type Result } from './common.js';
import { composeInquiry, type Inquiry } from '../src/inquiry.js';
import { cartProvider, selectionProvider } from '../src/capabilities.js';
import { type Specimen } from './preview.js';
import { ProjectPicker } from './projects.js';
import { OpenStyles, SellerStyles } from './styles.js';
import { hintStyles, type Selection } from '../src/hints.js';
import type { Font, Request, Details as Project } from '../src/types.js';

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
  if (data.has('swissPlan')) {
    const plan = text('swissPlan');
    params.swissPlan = plan === 'personal' || plan === 'company' || plan === 'group' ? plan : undefined;
    params.companyEmployees =
      plan === 'company' && text('companyEmployees') ? Number(text('companyEmployees')) : undefined;
    params.sharingExtension =
      plan === 'company' && data.has('sharingExtension')
        ? text('sharingExtension') === 'yes'
        : undefined;
  }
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

export function QuoteEditor({
  inquiry,
  editQuote,
}: {
  inquiry: Inquiry;
  editQuote: (q: Inquiry) => void;
}) {
  return (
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
  );
}
export function LicenseDetails({
  plan,
  hint,
  run,
  busy,
  preview,
}: {
  plan: Result;
  hint?: Selection;
  preview: (sample?: Specimen) => void;
  run: (r: Request, buy?: boolean) => void;
  busy: boolean;
}) {
  const [project, pick] = useState<Project>();
  const font = plan.font!,
    r = project ?? plan.request;
  const open = font.source === 'open';
  const dinamo = font.source === 'dinamo';
  const form = useRef<HTMLFormElement>(null);
  const provider = cartProvider(font);
  const [draft, editDraft] = useState<Inquiry>();
  const [licensePlan, choosePlan] = useState(plan.request.swissPlan ?? '');
  const swiss = provider === 'swiss';
  const group = swiss && licensePlan === 'group';
  const askQuote = () => {
    if (!form.current) return;
    const data = new FormData(form.current);
    // A draft needs no live cart. Preserve any unfilled fields as unknown.
    for (const [key, value] of [...data.entries()]) if (value === '') data.delete(key);
    const request = fromForm(data, { font: font.id, use: plan.request.use });
    editDraft(
      composeInquiry(
        font,
        { ...request, use: request.use ?? 'web' },
        hint && !('fallback' in hint && hint.fallback) ? hintStyles(hint) : [],
      ),
    );
    requestAnimationFrame(() => document.getElementById('quote-subject')?.focus());
  };
  const fontdue = provider === 'fontdue';
  const cart = !!provider;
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
    <>
      <form
        ref={form}
        hidden={!!draft}
        class="form"
        onSubmit={(e) => {
          e.preventDefault();
          if (draft || busy) return;
          if (group) askQuote();
          else change(new FormData(e.currentTarget));
        }}
      >
        {open ? (
          <OpenStyles plan={plan} preview={preview} />
        ) : showStyles ? (
          <SellerStyles plan={plan} />
        ) : null}
        {!open ? (
          <ProjectPicker
            onChange={(next) => {
              pick(next);
              choosePlan('');
            }}
          />
        ) : null}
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
          {swiss ? (
            <>
              <Field name="swissPlan" prompt="License plan">
                <select
                  id="swissPlan"
                  name="swissPlan"
                  required
                  value={licensePlan}
                  onChange={(e) => choosePlan(e.currentTarget.value)}
                >
                  <option value="">Choose a plan</option>
                  <option value="personal">Personal · one individual</option>
                  <option value="company">Company · one legal entity</option>
                  <option value="group">Group · includes affiliates</option>
                </select>
              </Field>
              {licensePlan === 'company' ? (
                <>
                  <Field
                    name="companyEmployees"
                    type="number"
                    min={0}
                    prompt="Employees at the licensed company"
                    value={project ? undefined : plan.request.companyEmployees?.toString()}
                    help="Include employees who won’t use the font."
                  />
                  <fieldset>
                    <legend>Include the Sharing Extension?</legend>
                    <div class="radio">
                      <label>
                        <input
                          type="radio"
                          name="sharingExtension"
                          value="yes"
                          required
                          defaultChecked={!project && plan.request.sharingExtension === true}
                        />
                        Yes
                      </label>
                      <label>
                        <input
                          type="radio"
                          name="sharingExtension"
                          value="no"
                          required
                          defaultChecked={!project && plan.request.sharingExtension === false}
                        />
                        No
                      </label>
                    </div>
                    <p class="hint">
                      Choose Yes to cover outside contractors. Otherwise, they need a separate license.
                    </p>
                  </fieldset>
                </>
              ) : licensePlan === 'personal' ? (
                <p class="hint">
                  Personal covers one individual. It doesn’t allow sharing with contractors.
                </p>
              ) : group ? (
                <p class="hint">
                  Swiss Typefaces quotes group coverage individually. You can draft a request here.
                </p>
              ) : null}
            </>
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
                  : selection === 'pangram'
                    ? 'Combine pageviews for the covered domains, microsites and subdomains.'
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
        {fontdue || (swiss && !group) ? (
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
          {group ? (
            <Button primary onClick={askQuote}>
              Draft group request <Icon name="arrow-right" />
            </Button>
          ) : (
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
          )}
          {!open && !direct && !group ? (
            <Button disabled={busy} onClick={askQuote}>
              Ask for a quote
            </Button>
          ) : null}
        </div>
        {!open ? (
          <span class="hint">{group ? 'Nothing will be sent.' : 'No charge at this step.'}</span>
        ) : null}
      </form>
      {draft ? (
        <section class="agent-note">
          <h3>Draft a request for the seller</h3>
          <p class="hint">
            Review the details before copying. No cart was created and nothing was sent.
          </p>
          <QuoteEditor inquiry={draft} editQuote={editDraft} />
          <button
            type="button"
            class="inline-link"
            onClick={() => {
              editDraft(undefined);
              requestAnimationFrame(() => form.current?.querySelector('input')?.focus());
            }}
          >
            Discard draft and return to details
          </button>
        </section>
      ) : null}
    </>
  );
}
