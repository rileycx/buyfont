import { useState, useRef } from 'preact/hooks';
import { ErrorBox, Icon, fontPath, type Go } from './common.js';

export function Search({ go, initial = '' }: { go: Go; initial?: string }) {
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  return (
    <form
      role="search"
      class="search"
      onSubmit={(e) => {
        e.preventDefault();
        const value = input.current?.value
          .trim()
          .replace(/^(?:please )?(?:buy|license|get)\s+(?:the font\s+)?["“]?(.+?)["”]?$/i, '$1');
        if (!value) {
          input.current?.focus();
          return;
        }
        if (value.length > 180 && !value.startsWith('https://')) {
          setError('Enter one family name or its public product link.');
          return;
        }
        setError('');
        go(fontPath(value));
      }}
    >
      <div class="searchbox">
        <Icon name="magnifying-glass" />
        <input
          type="search"
          name="font"
          autoComplete="off"
          spellcheck={false}
          ref={input}
          aria-label="Font name or foundry link"
          placeholder="Font name or foundry link"
          defaultValue={initial}
          maxLength={2048}
          required
        />
        <button type="submit" aria-label="Find font">
          Find font <Icon name="arrow-right" />
        </button>
      </div>
      <ErrorBox message={error} />
    </form>
  );
}
const samples = [
  { name: 'Fraunces', slug: 'fraunces', letters: 'Aa', type: 'Serif', style: 'fraunces' },
  { name: 'Space Grotesk', slug: 'space-grotesk', letters: 'Gg', type: 'Sans serif', style: 'space' },
  {
    name: 'Instrument Serif',
    slug: 'instrument-serif',
    letters: 'Rr',
    type: 'Serif',
    style: 'instrument',
  },
];
function Specimen() {
  const [pick, select] = useState(0);
  return (
    <div class="specimen">
      <div class="deck">
        {[2, 1, 0].map((i) => {
          const font = samples[(pick + i) % samples.length]!;
          return (
            <a
              class={`ticket pos-${i} ${font.style}`}
              href={'#' + fontPath('open:' + font.slug)}
              aria-hidden={i !== 0}
              tabIndex={i === 0 ? 0 : -1}
              key={font.slug}
            >
              <span class="sr-only">Get </span>
              <div class="edge">
                <span>{font.name}</span>
                <span>{font.type}</span>
              </div>
              <div class="letters" aria-hidden="true">
                {font.letters}
              </div>
              <div class="tear">
                <span>OFL 1.1</span>
                <span>WOFF2</span>
                <span class="barcode" aria-hidden="true" />
              </div>
            </a>
          );
        })}
      </div>
      <button
        type="button"
        aria-label="Next font specimen"
        title="Next font specimen"
        class="turn"
        onClick={() => select((pick + 1) % samples.length)}
      >
        <Icon name="arrow-path" />
      </button>
    </div>
  );
}
const commercial = [
  ['ABC Diatype', 'Dinamo', 'dinamo:diatype'],
  ['Söhne', 'Klim Type Foundry', 'foundry:klim:soehne'],
  ['Neue Helvetica Pro 55 Roman', 'MyFonts', 'Neue Helvetica Pro 55 Roman'],
  ['GT America', 'Grilli Type', 'foundry:grilli:gt-america'],
  ['PP Neue Montreal', 'Pangram Pangram', 'foundry:pangram:neue-montreal'],
] as const;
const open = [
  ['Instrument Serif', 'Serif', 'open:instrument-serif', 'instrument'],
  ['Inter', 'Sans serif', 'open:inter', 'inter'],
  ['Fraunces', 'Serif', 'open:fraunces', 'fraunces'],
  ['Space Grotesk', 'Sans serif', 'open:space-grotesk', 'space'],
  ['Newsreader', 'Serif', 'open:newsreader', 'newsreader'],
] as const;

export function Home({ go }: { go: Go }) {
  return (
    <div class="home">
      <section class="intro">
        <div class="lead">
          <h1>
            License a <em>web font</em>
          </h1>
          <p>Find the right license for your website and keep the files and receipt together.</p>
          <Search go={go} />
          <div class="assist">
            <a href="#identify">
              <Icon name="document-arrow-up" />
              Identify from a file
            </a>
            <a href="#agents">
              <Icon name="command-line" />
              Connect an agent
            </a>
          </div>
        </div>
        <Specimen />
      </section>
      <div class="lists">
        <section>
          <div class="list-head">
            <h2>Commercial fonts</h2>
            <span>Seller</span>
          </div>
          <ul role="list" class="families">
            {commercial.map(([name, seller, id]) => (
              <li key={id}>
                <a href={'#' + fontPath(id)}>
                  <span>{name}</span>
                  <span class="secondary">{seller}</span>
                  <Icon name="arrow-right" />
                </a>
              </li>
            ))}
          </ul>
        </section>
        <section>
          <div class="list-head">
            <h2>Open fonts</h2>
            <span>Self-host for free</span>
          </div>
          <ul role="list" class="families">
            {open.map(([name, category, id, style]) => (
              <li key={id}>
                <a href={'#' + fontPath(id)}>
                  <span class={style}>{name}</span>
                  <span class="secondary">{category}</span>
                  <Icon name="arrow-right" />
                </a>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
