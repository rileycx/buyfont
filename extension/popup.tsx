/// <reference types="chrome" />
import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { familyHints, hintTask, type TypeHint } from '../src/hints.js';
import { inspectPage, type Inspection } from './read.js';

const local = (value: unknown): value is string =>
  typeof value === 'string' && /^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(value);
async function inspect() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) throw Error();
  const [data] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: inspectPage });
  if (!data?.result) throw Error();
  return data.result;
}
function Copy({ text, label }: { text: string; label: string }) {
  const [status, set] = useState<'ready' | 'copied' | 'manual'>('ready');
  useEffect(() => set('ready'), [text]);
  useEffect(() => {
    if (status === 'copied') {
      const timer = setTimeout(() => set('ready'), 2200);
      return () => clearTimeout(timer);
    }
  }, [status]);
  return (
    <>
      <button
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            set('copied');
          } catch {
            set('manual');
          }
        }}
        aria-live="polite"
      >
        {status === 'copied' ? 'Copied' : label}
      </button>
      {status === 'manual' ? (
        <textarea
          aria-label="Copy this text"
          value={text}
          readOnly
          onFocus={(e) => e.currentTarget.select()}
        />
      ) : null}
    </>
  );
}
function Pick({ data, origin }: { data: Inspection; origin?: string }) {
  const [selected, pick] = useState(0);
  const [family, change] = useState(0);
  const choices = data.samples
    .map((s) => ({ ...s, names: familyHints(s.stack) }))
    .filter((s) => s.names.length);
  const item = choices[selected];
  if (!item)
    return (
      <>
        <h1>No named fonts found</h1>
        <p>
          Select some text outside a form and try again. System defaults, images and lettering drawn as
          shapes may have no family name.
        </p>
      </>
    );
  const hint: TypeHint = { family: item.names[family]!, weight: item.weight, style: item.style };
  const selectedText = item.role === 'Selection';
  return (
    <>
      <p class="eyebrow">{selectedText ? 'Selected text' : 'Page styles'}</p>
      <h1>{hint.family}</h1>
      <p class="facts">
        Weight {hint.weight}
        <span>·</span>
        {hint.style === 'normal' ? 'Upright' : hint.style === 'italic' ? 'Italic' : 'Oblique'}
      </p>
      {!selectedText && choices.length > 1 ? (
        <label>
          Choose a style
          <select
            value={selected}
            onChange={(e) => {
              pick(Number(e.currentTarget.value));
              change(0);
            }}
          >
            {choices.map((sample, i) => (
              <option value={i} key={i}>
                {sample.role} · {sample.names[0]} {sample.weight}
                {sample.style !== 'normal' ? ' ' + sample.style : ''}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {item.names.length > 1 ? (
        <label>
          CSS font stack
          <select value={family} onChange={(e) => change(Number(e.currentTarget.value))}>
            {item.names.map((n, i) => (
              <option key={i} value={i}>
                {n}
                {i ? ' · fallback' : ' · first choice'}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <div class="actions">
        {origin ? (
          <button
            onClick={() =>
              void chrome.tabs.create({
                url: origin + '/#pick/' + encodeURIComponent(JSON.stringify(hint)),
              })
            }
          >
            Find in Buyfont <span aria-hidden="true">↗</span>
          </button>
        ) : null}
        <Copy label="Copy for agent" text={hintTask(hint)} />
        <Copy label="Copy name" text={hint.family} />
      </div>
      <p class="note">
        {!selectedText ? 'Select text on the page to narrow this list. ' : ''}CSS can name a fallback or
        an alias. Confirm the exact family with the seller.
      </p>
    </>
  );
}
function Popup() {
  const [data, show] = useState<Inspection>();
  const [origin, connect] = useState<string>();
  const [error, warn] = useState('');
  useEffect(() => {
    const start = async () => {
      const { origin } = await chrome.storage.session.get('origin');
      if (local(origin)) connect(origin);
      show(await inspect());
    };
    void start().catch(() =>
      warn(
        'Open a website, select some text and click Buyfont again. Browser settings and other protected pages can’t be inspected.',
      ),
    );
  }, []);
  const save = async (value?: string) => {
    try {
      if (local(value)) await chrome.storage.session.set({ origin: value });
      else await chrome.storage.session.remove('origin');
      connect(value);
    } catch {
      warn('Could not update the local connection. Reopen the extension and try again.');
    }
  };
  const here = data?.local;
  return (
    <>
      <header>
        <img src="icon32.png" alt="" width="22" height="22" />
        Buyfont
      </header>
      {error ? (
        <p role="alert">{error}</p>
      ) : !data ? (
        <p role="status">Reading type styles…</p>
      ) : local(here) ? (
        <>
          <h1>{origin === here ? 'Connected' : 'Connect Buyfont'}</h1>
          <p>
            {origin === here
              ? 'Select text on a website and click Buyfont to look up its font.'
              : 'Send a font name and style directly to this local app when you choose Find in Buyfont.'}
          </p>
          <p class="note">Only the local address is saved for this browser session.</p>
          {origin !== here ? (
            <button onClick={() => void save(here)}>Connect to port {new URL(here).port}</button>
          ) : null}
        </>
      ) : (
        <Pick data={data} origin={origin} />
      )}
      {origin ? (
        <footer>
          <span>Local port {new URL(origin).port}</span>
          <button class="link" onClick={() => void save()}>
            Disconnect
          </button>
        </footer>
      ) : !here && data ? (
        <footer>
          <details>
            <summary>Connect to the local app</summary>
            <p>
              With the Buyfont app open, click this extension on its tab and select Connect. Reconnect
              when you restart the local server.
            </p>
          </details>
        </footer>
      ) : null}
    </>
  );
}
render(<Popup />, document.getElementById('popup')!);
