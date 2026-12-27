import type { Locator } from 'playwright-core';

export async function settled(form: Locator) {
  await form.evaluate(
    (el) =>
      new Promise<void>((done, fail) => {
        let changed = performance.now();
        const start = changed;
        const observer = new MutationObserver(() => {
          changed = performance.now();
        });
        const timer = setInterval(() => {
          const now = performance.now();
          if (now - changed < 650 && now - start < 5000) return;
          clearInterval(timer);
          observer.disconnect();
          if (now - changed >= 650) done();
          else fail(new Error('Form is still changing'));
        }, 100);
        observer.observe(el, {
          subtree: true,
          childList: true,
          characterData: true,
          attributes: true,
          attributeFilter: ['disabled', 'checked'],
        });
      }),
  );
}
