import { parseHint, parseFileHint } from '../src/hints.js';
import { render } from 'preact';
import { useEffect, useLayoutEffect, useState } from 'preact/hooks';
import { Identify } from './identify.js';
import { Home } from './home.js';
import { Library } from './library.js';
import { Agents } from './agents.js';
import { ReviewPage } from './review.js';
import { Website } from './kit.js';
import { FontPage } from './font.js';
import { api, Back, ErrorBox, errorMessage, Icon, type Result, Wait } from './common.js';

const reviewOnly = document.querySelector('meta[name="review-only"]') !== null;
const hash = () => window.location.hash.slice(1);
const go = (route: string) => {
  location.hash = route;
};
function Demo() {
  const [error, setError] = useState('');
  useEffect(() => {
    api<Result>('demo')
      .then((value) => location.replace('#review/' + value.reviewId))
      .catch((e) => setError(errorMessage(e)));
  }, []);
  return error ? (
    <div class="narrow">
      <Back />
      <ErrorBox message={error} />
    </div>
  ) : (
    <Wait text="Preparing a simulation…" />
  );
}
function App() {
  const [path, set] = useState(hash());
  const [expanded, toggle] = useState(false);
  // The first link can be followed before the browser paints the home screen.
  useLayoutEffect(() => {
    const change = () => {
      set(hash());
      toggle(false);
      window.scrollTo(0, 0);
      requestAnimationFrame(() => document.querySelector('main')?.focus({ preventScroll: true }));
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') toggle(false);
    };
    window.addEventListener('hashchange', change);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('hashchange', change);
      window.removeEventListener('keydown', key);
    };
  }, []);
  const library = path === 'library' || path.startsWith('library/');
  const web = path.startsWith('web/');
  const review = path.startsWith('review/');
  const fileHint = path.startsWith('files/') ? parseFileHint(path.slice(6)) : undefined;
  const hint = path.startsWith('pick/') ? parseHint(path.slice(5)) : fileHint;
  const detail = path.startsWith('font/') || !!hint;
  const links = [
    ['', 'Find a font'],
    ['library', 'License library'],
    ['agents', 'Agent setup'],
  ];
  let query = path.slice(library ? 8 : 5);
  try {
    query = decodeURIComponent(query);
  } catch {
    /* Let the server validate incomplete input. */
  }
  return (
    <div class="shell">
      <header class="top frame">
        {reviewOnly ? (
          <span class="brand">Buyfont</span>
        ) : (
          <a class="brand" href="/" aria-label="Buyfont home">
            Buyfont
          </a>
        )}
        {!review && !reviewOnly ? (
          <>
            <button
              class="menu"
              type="button"
              aria-label="Menu"
              aria-controls="nav"
              aria-expanded={expanded}
              onClick={() => toggle(!expanded)}
            >
              <Icon name={expanded ? 'x-mark' : 'bars-3'} />
            </button>
            <nav id="nav" data-open={expanded} aria-label="Primary">
              {links.map(([dest, title]) => (
                <a
                  href={'#' + dest}
                  key={dest}
                  onClick={() => toggle(false)}
                  aria-current={
                    dest === path || (detail && dest === '') || (library && dest === 'library')
                      ? 'page'
                      : undefined
                  }
                >
                  {title}
                </a>
              ))}
              <a class="demo-link" href="#demo">
                Try a demo
              </a>
            </nav>
          </>
        ) : reviewOnly ? (
          <span class="hint">{web ? 'Open web kit' : 'Private order review'}</span>
        ) : (
          <a class="back" href="/">
            Back to search
          </a>
        )}
      </header>
      <main class="frame" tabIndex={-1}>
        {!reviewOnly && (path === 'identify' || !!fileHint) ? <Identify hidden={!!fileHint} /> : null}
        {web ? (
          <Website id={path.slice(4)} key={path} />
        ) : review ? (
          <ReviewPage id={path.slice(7)} key={path} />
        ) : path === 'identify' ? null : library ? (
          <Library key={path} initial={query} />
        ) : path === 'agents' ? (
          <Agents />
        ) : path === 'demo' ? (
          <Demo />
        ) : detail ? (
          <FontPage key={path} go={go} id={hint?.family ?? query} hint={hint} />
        ) : (
          <Home go={go} />
        )}
      </main>
      <footer class="frame foot">
        <span>Buyfont · Open source</span>
        <div>
          <a href="https://github.com/rileycx/buyfont" target="_blank" rel="noopener noreferrer">
            GitHub
            <Icon name="arrow-up-right" />
          </a>
          <a
            href="https://github.com/rileycx/buyfont/blob/main/docs/coverage.md"
            target="_blank"
            rel="noopener noreferrer"
          >
            Coverage
            <Icon name="arrow-up-right" />
          </a>
        </div>
      </footer>
    </div>
  );
}
render(<App />, document.getElementById('app')!);
