import { useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import type { Plan, Money } from '../src/types.js';
export type Result = Plan & { task?: string };
export type Go = (route: string) => void;
export const fontPath = (id: string) => 'font/' + encodeURIComponent(id);
const headers = { 'Content-Type': 'application/json', 'X-Buyfont': '1' };
export async function post(path: string, data: unknown, signal?: AbortSignal) {
  const r = await fetch('/api/' + path, {
    method: 'POST',
    headers,
    body: JSON.stringify(data),
    signal,
  }).catch(() => {
    throw Error('Buyfont is offline. Restart the local server and try again.');
  });
  if (!r.ok)
    throw Error(
      (await r.json().catch(() => null))?.error ||
        'This page is unavailable. Open the local Buyfont app.',
    );
  return r;
}
export async function api<T>(path: string, data: unknown = {}): Promise<T> {
  return (await post(path, data)).json();
}
export const errorMessage = (e: unknown) =>
  e instanceof Error ? e.message : 'Something went wrong. Try again.';
export const currency = (m: Money) => {
  const f = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: m.currency,
    currencyDisplay: 'code',
  });
  return f.format(m.amount / 10 ** (f.resolvedOptions().maximumFractionDigits ?? 2));
};
export function Icon({ name }: { name: string }) {
  return <i class={`icon icon-${name}`} aria-hidden="true" />;
}
export function Button({
  children,
  onClick,
  primary = false,
  loading = false,
  disabled = false,
  type = 'button',
  className = '',
}: {
  children: ComponentChildren;
  onClick?: () => void;
  primary?: boolean;
  loading?: boolean;
  disabled?: boolean;
  type?: 'submit' | 'button';
  className?: string;
}) {
  return (
    <button
      type={type}
      class={`button ${primary ? 'primary' : ''} ${className}`}
      disabled={loading || disabled}
      aria-busy={loading}
      onClick={onClick}
    >
      {loading ? <i class="spinner" aria-hidden="true" /> : null}
      {children}
    </button>
  );
}
export function External({
  url,
  children,
  primary = false,
}: {
  url: string;
  children: ComponentChildren;
  primary?: boolean;
}) {
  return (
    <a
      class={primary ? 'button primary' : 'inline-link'}
      href={url}
      target="_blank"
      rel="noreferrer noopener"
    >
      {children}
      <Icon name="arrow-up-right" />
    </a>
  );
}
export function Copy({
  value,
  title = 'Copy',
  primary = false,
}: {
  value: string;
  title?: string;
  primary?: boolean;
}) {
  const [state, set] = useState('');
  return (
    <>
      <Button
        primary={primary}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            set('Copied');
            setTimeout(() => set(''), 1800);
          } catch {
            set('Select and copy the text below.');
          }
        }}
      >
        <Icon name={state === 'Copied' ? 'check' : 'clipboard-document'} />
        {state === 'Copied' ? state : title}
      </Button>
      {state && state !== 'Copied' ? (
        <textarea
          name="copy"
          aria-label="Copy manually"
          value={value}
          readOnly
          onFocus={(e) => e.currentTarget.select()}
        />
      ) : null}
    </>
  );
}
export function Download({
  id,
  webOnly = false,
  primary = false,
}: {
  id: string;
  webOnly?: boolean;
  primary?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <>
      <Button
        onClick={async () => {
          setBusy(true);
          setError('');
          try {
            const link = document.createElement('a');
            const data = URL.createObjectURL(await (await post('download', { id, webOnly })).blob());
            link.href = data;
            link.download = 'buyfont-' + id.slice(0, 8) + (webOnly ? '-web' : '') + '.zip';
            link.click();
            setTimeout(() => URL.revokeObjectURL(data), 30000);
          } catch (e) {
            setError(errorMessage(e));
          } finally {
            setBusy(false);
          }
        }}
        loading={busy}
        primary={primary}
      >
        <Icon name="arrow-down-tray" />
        {webOnly ? 'Website files' : 'Download ZIP'}
      </Button>
      <ErrorBox message={error} />
    </>
  );
}
export function ErrorBox({ message }: { message: string }) {
  return message ? (
    <div class="error" role="alert">
      <Icon name="exclamation-circle" />
      {message}
    </div>
  ) : null;
}
export function Wait({ text = 'Finding your font…' }: { text?: string }) {
  return (
    <div class="wait" role="status">
      <i class="spinner" aria-hidden="true" />
      {text}
    </div>
  );
}
export function Back({ href = '#', text = 'Find a font' }: { href?: string; text?: string }) {
  return (
    <a href={href} class="back">
      <Icon name="arrow-left" />
      {text}
    </a>
  );
}
export function Facts({ items }: { items: [string, ComponentChildren][] }) {
  return (
    <dl class="facts">
      {items.map(([key, val]) =>
        val || val === 0 ? (
          <div key={key}>
            <dt>{key}</dt>
            <dd>{val}</dd>
          </div>
        ) : null,
      )}
    </dl>
  );
}
export function Field({
  name,
  prompt,
  placeholder,
  required = true,
  type = 'text',
  min = 1,
  value,
  onValue,
  children,
  help,
}: {
  name: string;
  prompt: string;
  placeholder?: string;
  required?: boolean;
  type?: 'text' | 'number' | 'url';
  min?: number;
  onValue?: (text: string) => void;
  value?: string;
  children?: ComponentChildren;
  help?: string;
}) {
  return (
    <div class="field">
      <label for={name}>{prompt}</label>
      {children || (
        <input
          id={name}
          name={name}
          placeholder={placeholder}
          required={required}
          {...(type === 'number'
            ? { type: 'number' as const, min }
            : type === 'text'
              ? { type: 'text' as const }
              : { type: 'url' as const })}
          defaultValue={value}
          onInput={onValue ? (e) => onValue(e.currentTarget.value) : undefined}
          maxLength={300}
        />
      )}
      {help ? <p class="hint">{help}</p> : null}
    </div>
  );
}

export function base64(file: File): Promise<string> {
  return new Promise((ok, fail) => {
    const reader = new FileReader();
    reader.onload = () => ok(String(reader.result).split(',')[1]!);
    reader.onerror = () => fail(Error('Unable to read file.'));
    reader.readAsDataURL(file);
  });
}
