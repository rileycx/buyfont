import { useEffect, useState } from 'preact/hooks';
import { api, Back, Copy, ErrorBox, errorMessage } from './common.js';

export function Agents() {
  const [configuration, set] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    api('config')
      .then((r) => set(JSON.stringify(r, null, 2)))
      .catch((e) => setError(errorMessage(e)));
  }, []);
  const prompt =
    'Buy ABC Diatype Regular for our website. Check for an existing license and show me the final total and license owner before paying.';
  return (
    <article class="narrow setup">
      <Back />
      <h1>Connect your agent</h1>
      <p class="sub">
        Buyfont runs locally. Use it with any agent that can start an MCP server over standard input and
        output.
      </p>
      <section>
        <h2>Add Buyfont to your MCP client</h2>
        <p>
          Merge this server entry into your client’s configuration, then restart the client. The paths
          below point to this installation.
        </p>
        {configuration ? (
          <>
            <pre>{configuration}</pre>
            <Copy value={configuration} title="Copy configuration" />
          </>
        ) : null}
        <ErrorBox message={error} />
      </section>
      <section>
        <h2>Ask for a font</h2>
        <p>
          Start with a family or its foundry link. Your agent can collect the remaining details and
          prepare a checkout.
        </p>
        <blockquote>{prompt}</blockquote>
        <div class="actions">
          <Copy value={prompt} title="Copy prompt" />
          <a href="#demo" class="inline-link">
            Try a demo order
          </a>
        </div>
      </section>
      <section>
        <h2>Who completes payment?</h2>
        <p>
          Connected sellers can issue the license when you approve. For other stores, your agent can use
          an authorized checkout tool after your approval. The seller may ask you to finish on its own
          site.
        </p>
        <p>
          Review links open on this computer. Keep card details and credentials in the seller’s checkout
          or your trusted payment tool.
        </p>
      </section>
    </article>
  );
}
