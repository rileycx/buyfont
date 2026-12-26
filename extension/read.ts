export interface PageSample {
  role: 'Selection' | 'Heading' | 'Paragraph' | 'Link' | 'Body';
  stack: string;
  weight: number;
  style: 'normal' | 'italic' | 'oblique';
}
export interface Inspection {
  local?: string;
  samples: PageSample[];
}

// Chrome copies this function to an isolated world for a single user invocation.
// Keep it self-contained. Never read the page's text, form values, stylesheets or font files.
export function inspectPage(): Inspection {
  if (
    location.hostname === '127.0.0.1' &&
    location.protocol === 'http:' &&
    location.port &&
    document.querySelector('meta[name="buyfont-app"]') &&
    !document.querySelector('meta[name="review-only"]')
  )
    return { local: location.origin, samples: [] };
  const samples: PageSample[] = [];
  const read = (element: Element | null, role: PageSample['role']) => {
    if (
      !element ||
      element.closest('input,textarea,select,[contenteditable],[aria-hidden="true"],[hidden]')
    )
      return;
    if (!element.getClientRects().length) return;
    const css = getComputedStyle(element);
    if (css.visibility !== 'visible' || css.display === 'none' || css.opacity === '0') return;
    const stack = css.fontFamily;
    const weight = Number(css.fontWeight);
    if (stack.length > 2048 || !(weight >= 1 && weight <= 1000)) return;
    const style = css.fontStyle.startsWith('oblique')
      ? 'oblique'
      : css.fontStyle === 'italic'
        ? 'italic'
        : 'normal';
    if (samples.some((s) => s.stack === stack && s.weight === weight && s.style === style)) return;
    samples.push({ role, stack, weight, style });
  };
  const selection = getSelection();
  if (selection && !selection.isCollapsed && selection.rangeCount) {
    const { startContainer, startOffset } = selection.getRangeAt(0);
    const node =
      startContainer.nodeType === Node.ELEMENT_NODE
        ? (startContainer.childNodes[startOffset] ?? startContainer)
        : startContainer;
    read(node instanceof Element ? node : node.parentElement, 'Selection');
  }
  if (!samples.length) {
    for (const [query, role] of [
      ['h1,h2,h3', 'Heading'],
      ['p', 'Paragraph'],
      ['a[href]', 'Link'],
    ] as const) {
      let seen = 0;
      for (const element of document.querySelectorAll(query)) {
        if (++seen > 40 || samples.length >= 8) break;
        read(element, role);
      }
    }
    read(document.body, 'Body');
  }
  return { samples };
}
