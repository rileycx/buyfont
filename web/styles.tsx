import { cartProvider, selectionProvider } from '../src/capabilities.js';
import type { Specimen } from './preview.js';
import { useEffect, useState } from 'preact/hooks';
import { api, Button, ErrorBox, errorMessage, Icon, type Result } from './common.js';

const toggle = (items: string[], key: string) =>
  items.includes(key) ? items.filter((v) => v !== key) : [...items, key];
const weightNames: Record<string, string> = {
  100: 'Thin',
  200: 'Extra light',
  300: 'Light',
  400: 'Regular',
  500: 'Medium',
  600: 'Semibold',
  700: 'Bold',
  800: 'Extra bold',
  900: 'Black',
};
function Choice({
  text,
  value,
  active,
  change,
  desc,
}: {
  text: string;
  value: string;
  active: boolean;
  change: () => void;
  desc?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={change}
      class="choice"
      title={desc}
      aria-label={desc || value}
    >
      {text}
    </button>
  );
}
export function OpenStyles({ plan, preview }: { plan: Result; preview: (sample?: Specimen) => void }) {
  const { options, request } = plan;
  const [weightMode, mode] = useState(
    !!(options?.weightRange && request.styles?.some((s) => s.startsWith('variable'))),
  );
  const [selected, set] = useState((request.styles ?? []).filter((s) => options?.styles.includes(s)));
  const [subsets, choose] = useState(
    (request.subsets ?? []).filter((s) => options?.subsets?.includes(s)),
  );
  useEffect(() => {
    const style = selected.at(-1);
    const subset = subsets.at(-1);
    preview(style && subset ? { style, subset } : undefined);
  }, [selected, subsets]);
  const all = options?.styles ?? [];
  const range = options?.weightRange;
  function change(next: boolean) {
    if (weightMode === next) return;
    mode(next);
    const slants = new Set(selected.map((s) => s.endsWith(' italic')));
    const list = all.filter((s) => s.startsWith('variable') === next);
    const defaultStyles = Array.from(slants)
      .map(
        (italic) =>
          list.find((s) => s === (next ? 'variable' : '400') + (italic ? ' italic' : '')) ??
          list.find((s) => s.endsWith(' italic') === italic),
      )
      .filter((s): s is string => !!s);
    set(defaultStyles.length ? defaultStyles : list.slice(0, 1));
  }
  return (
    <>
      <input type="hidden" name="styles" value={selected.join(',')} />
      <input type="hidden" name="subsets" value={subsets.join(',')} />
      {range ? (
        <fieldset>
          <legend>Font format</legend>
          <div class="switch">
            <button type="button" aria-pressed={!weightMode} onClick={() => change(false)}>
              Static
            </button>
            <button type="button" aria-pressed={weightMode} onClick={() => change(true)}>
              Variable {range.join('–')}
            </button>
          </div>
        </fieldset>
      ) : null}
      <fieldset class="picker">
        <legend>{weightMode ? 'Styles' : 'Weights and styles'}</legend>
        {[false, true].map((italic) => {
          const options = all.filter(
            (s) => s.startsWith('variable') === weightMode && s.endsWith(' italic') === italic,
          );
          if (!options.length) return null;
          const title = italic ? 'Italic' : 'Upright';
          return (
            <div key={title} class={weightMode ? 'variable-row' : 'style-row'}>
              {!weightMode ? <p class="hint">{title}</p> : null}
              <div class="picks">
                {options.map((item) => {
                  const name = item.split(' ')[0]!;
                  const desc = weightMode
                    ? title
                    : name + ' ' + (weightNames[name] || '') + (italic ? ' italic' : '');
                  return (
                    <Choice
                      key={item}
                      text={weightMode ? title : name}
                      desc={desc}
                      value={item}
                      active={selected.includes(item)}
                      change={() => set(toggle(selected, item))}
                    />
                  );
                })}
              </div>
            </div>
          );
        })}
      </fieldset>
      <fieldset class="picker">
        <legend>Character subsets</legend>
        <div class="picks">
          {options?.subsets?.map((s) => (
            <Choice
              key={s}
              value={s}
              text={s}
              active={subsets.includes(s)}
              change={() => choose(toggle(subsets, s))}
            />
          ))}
        </div>
      </fieldset>
      <p class="hint" role="status">
        {!selected.length
          ? 'Choose a weight or style.'
          : !subsets.length
            ? 'Choose a character subset.'
            : `${selected.length * subsets.length} WOFF2 ${selected.length * subsets.length === 1 ? 'file' : 'files'} · CSS · license`}
      </p>
    </>
  );
}

export function SellerStyles({ plan }: { plan: Result }) {
  const font = plan.font!;
  const available =
    plan.questions?.find((q) => q.field === 'styles')?.choices ?? plan.options?.styles ?? [];
  const [choices, fill] = useState(available);
  const [search, filter] = useState('');
  const [expanded, expand] = useState(available.length > 0);
  const [busy, loading] = useState(false);
  const [error, warn] = useState('');
  const [value, set] = useState(plan.request.styles?.join(', ') ?? '');
  const selected = value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const show = choices.filter((s) => s.toLowerCase().includes(search.toLowerCase()));
  const canRead = !!selectionProvider(font) || !!cartProvider(font) || available.length > 0;
  const placeholder = font.id.startsWith('foundry:grilli:')
    ? 'Standard Regular'
    : font.id.startsWith('foundry:klim:')
      ? 'Buch, Fett'
      : 'Regular, Bold';
  const load = async () => {
    if (choices.length) {
      expand(!expanded);
      return;
    }
    loading(true);
    warn('');
    try {
      const response = await api<Result>('options', { font: font.id });
      const items = response.options?.styles;
      if (!items?.length) throw new Error(response.message);
      fill(items);
      expand(true);
    } catch (e) {
      warn(errorMessage(e));
    } finally {
      loading(false);
    }
  };
  return (
    <div class="field">
      <div class="line">
        <label for="styles">Styles or package</label>
        {canRead ? (
          <Button className="lookup" onClick={load} loading={busy}>
            {busy ? 'Reading styles…' : expanded ? 'Hide styles' : 'Choose styles'}
            {!busy ? <Icon name="chevron-down" /> : null}
          </Button>
        ) : null}
      </div>
      <input
        type="text"
        id="styles"
        name="styles"
        placeholder={placeholder}
        value={value}
        required
        onInput={(e) => set(e.currentTarget.value)}
        aria-describedby="style-hint"
      />
      <p id="style-hint" class="hint">
        Use the seller’s names, separated by commas.
      </p>
      <ErrorBox message={error} />
      {expanded ? (
        <div class="selection">
          {choices.length > 9 ? (
            <input
              type="search"
              aria-label="Filter styles"
              placeholder="Filter styles"
              value={search}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.preventDefault();
              }}
              onInput={(e) => filter(e.currentTarget.value)}
            />
          ) : null}
          <div class="style-list" role="group" aria-label="Available styles">
            {show.map((item) => (
              <label key={item}>
                <input
                  type="checkbox"
                  checked={selected.includes(item)}
                  onChange={() => set(toggle(selected, item).join(', '))}
                />
                {item}
              </label>
            ))}
            {!show.length ? <p class="hint">No matching styles.</p> : null}
          </div>
          <div class="line">
            <span class="hint">{selected.length} selected</span>
            <Button onClick={() => expand(false)}>Done</Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
