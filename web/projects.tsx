import { useEffect, useState } from 'preact/hooks';
import type { Details } from '../src/types.js';
import { api, Button, ErrorBox, errorMessage, Field, Icon } from './common.js';

type Project = { name: string; details: Details };

export function ProjectPicker({
  onChange,
  disabled,
  id = 'saved-project',
}: {
  id?: string;
  onChange: (details?: Details) => void;
  disabled?: boolean;
}) {
  const [items, set] = useState<Project[]>([]);
  useEffect(() => {
    api<Project[]>('profiles')
      .then(set)
      .catch(() => {});
  }, []);
  if (!items.length) return null;
  return (
    <div class="field">
      <label for={id}>Saved project</label>
      <select
        id={id}
        disabled={disabled}
        onChange={(e) => onChange(items.find((item) => item.name === e.currentTarget.value)?.details)}
      >
        <option value="">Enter details</option>
        {items.map((p) => (
          <option key={p.name} value={p.name}>
            {p.name}
            {p.details.domain ? ' · ' + p.details.domain : ''}
          </option>
        ))}
      </select>
      <p class="hint">Confirm the owner and current usage before continuing.</p>
    </div>
  );
}

function projectDetails(form: FormData): Details {
  const text = (k: string) => String(form.get(k) ?? '').trim();
  const amount = (k: string) => (text(k) ? Number(text(k)) : undefined);
  const role = text('role');
  return {
    domain: text('domain'),
    licensee: text('licensee'),
    role: role === 'self' || role === 'client' ? role : undefined,
    monthlyPageviews: amount('monthlyPageviews'),
    monthlyVisitors: amount('monthlyVisitors'),
    employees: amount('employees'),
    enterprise: text('enterprise') ? text('enterprise') === 'yes' : undefined,
  };
}
export function Projects() {
  const [list, set] = useState<Project[]>([]);
  const [current, choose] = useState<Project>();
  const [deleting, remove] = useState('');
  const [busy, pending] = useState(false);
  const [error, report] = useState('');
  const [message, say] = useState('');
  useEffect(() => {
    api<Project[]>('profiles')
      .then(set)
      .catch((e) => report(errorMessage(e)));
  }, []);
  const edit = (project?: Project) => {
    choose(project);
    remove('');
    report('');
    say('');
  };
  async function save(form: FormData) {
    const name = String(form.get('name')).trim();
    if (!current?.name && list.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
      report('That project already exists. Edit it or choose another name.');
      return;
    }
    pending(true);
    report('');
    try {
      await api('profile', { name, details: projectDetails(form) });
      set(await api('profiles'));
      edit();
      say(
        'Saved ' +
          name +
          '. Select it on a license form or ask your agent to use profile ' +
          name +
          '.',
      );
    } catch (e) {
      report(errorMessage(e));
    } finally {
      pending(false);
    }
  }
  async function forget() {
    pending(true);
    report('');
    try {
      await api('forget', { name: deleting });
      set(await api('profiles'));
      edit();
      say('Removed the saved project. Purchase records remain in your library.');
    } catch (e) {
      report(errorMessage(e));
    } finally {
      pending(false);
    }
  }
  const d = current?.details;
  return (
    <details class="orders projects">
      <summary>Saved projects ({list.length})</summary>
      <p class="hint">
        Save the license owner and usage on this computer. You can check and change these values before
        sharing them with a seller.
      </p>
      {list.map((project) => (
        <div class="line project-line" key={project.name}>
          <div>
            <strong>{project.name}</strong>
            <p class="hint">
              {[project.details.licensee, project.details.domain].filter(Boolean).join(' · ')}
            </p>
          </div>
          <div class="actions">
            <Button onClick={() => edit(project)}>Edit</Button>
            <Button
              onClick={() => {
                edit();
                remove(project.name);
              }}
            >
              Remove
            </Button>
          </div>
        </div>
      ))}
      {deleting ? (
        <div class="notice">
          <p>
            Remove the saved details for <strong>{deleting}</strong>? This keeps all licenses and
            orders.
          </p>
          <div class="actions">
            <Button primary loading={busy} onClick={() => void forget()}>
              Remove project
            </Button>
            <Button onClick={() => remove('')}>Cancel</Button>
          </div>
        </div>
      ) : null}
      {current ? (
        <form
          key={current.name}
          class="form project-form"
          onSubmit={(e) => {
            e.preventDefault();
            void save(new FormData(e.currentTarget));
          }}
        >
          <h2>{current.name ? 'Edit project' : 'New project'}</h2>
          <Field
            name="name"
            prompt="Project name"
            help="Use this short name in agent requests. Letters, numbers, dashes and underscores work."
          >
            <input
              name="name"
              id="name"
              type="text"
              pattern="[A-Za-z0-9_\-]{1,40}"
              maxLength={40}
              required
              defaultValue={current.name}
              readOnly={!!current.name}
              placeholder="studio"
            />
          </Field>
          <div class="pair">
            <Field
              name="licensee"
              prompt="License owner"
              value={d?.licensee}
              placeholder="Company or legal name"
            />
            <Field name="domain" prompt="Website" value={d?.domain} placeholder="example.org" />
          </div>
          <p class="hint">
            The remaining fields are optional. Leave a field blank if you don’t know the answer.
          </p>
          <div class="pair">
            <Field name="role" prompt="Buying for">
              <select id="role" name="role">
                <option value="">Ask when needed</option>
                <option value="self" selected={d?.role === 'self'}>
                  Myself or my company
                </option>
                <option value="client" selected={d?.role === 'client'}>
                  A client
                </option>
              </select>
            </Field>
            <Field
              name="employees"
              prompt="Company size"
              type="number"
              required={false}
              value={d?.employees?.toString()}
              help="Count staff according to each seller’s terms."
            />
          </div>
          <div class="pair">
            <Field
              name="monthlyPageviews"
              prompt="Monthly pageviews"
              type="number"
              required={false}
              value={d?.monthlyPageviews?.toString()}
            />
            <Field
              name="monthlyVisitors"
              prompt="Monthly unique visitors"
              type="number"
              required={false}
              value={d?.monthlyVisitors?.toString()}
            />
          </div>
          <Field
            name="enterprise"
            prompt="Is the group publicly traded, or did revenue exceed €100 million last full calendar year?"
            help="Dinamo uses this to determine enterprise eligibility."
          >
            <select id="enterprise" name="enterprise">
              <option value="">Ask when needed</option>
              <option value="yes" selected={d?.enterprise === true}>
                Yes
              </option>
              <option value="no" selected={d?.enterprise === false}>
                No
              </option>
            </select>
          </Field>
          <div class="actions">
            <Button primary type="submit" loading={busy}>
              Save project
            </Button>
            <Button onClick={() => edit()}>Cancel</Button>
          </div>
        </form>
      ) : null}
      <ErrorBox message={error} />
      {message ? (
        <p class="hint" role="status">
          {message}
        </p>
      ) : null}
      {!current && !deleting ? (
        <Button onClick={() => edit({ name: '', details: {} })}>
          <Icon name="plus" />
          New project
        </Button>
      ) : null}
    </details>
  );
}
