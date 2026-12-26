import type { TypeReport, StyleHint } from './report.js';

const scope = document.querySelector('#scope')!;
const status = document.querySelector('#status')!;
const choices = document.querySelector<HTMLUListElement>('#choices')!;
const empty = document.querySelector<HTMLElement>('#empty')!;
const warnings = document.querySelector<HTMLElement>('#warnings')!;
const manual = document.querySelector<HTMLTextAreaElement>('#manual')!;
const family = document.querySelector<HTMLButtonElement>('#family')!;
const copy = document.querySelector<HTMLButtonElement>('#copy')!;
const all = document.querySelector<HTMLButtonElement>('#all')!;
const privacy = 'Only font names, styles and variable settings go into the request.';
let faces: StyleHint[] = [];
let selected: StyleHint[] = [];
let caution = '';
let revision = 0;
function update() {
  revision++;
  manual.hidden = true;
  manual.value = '';
  status.textContent = privacy;
  const checks = choices.querySelectorAll('input');
  selected = faces.filter((_, i) => checks[i]?.checked);
  family.hidden = new Set(selected.map((f) => f.family)).size !== 1;
  all.hidden = faces.length < 2;
  all.textContent = selected.length === faces.length ? 'Clear all' : 'Select all';
  copy.disabled = selected.length === 0;
  copy.textContent =
    selected.length > 1 ? 'Copy ' + selected.length + ' styles for agent' : 'Copy for agent';
}
function showReport(report?: TypeReport) {
  faces = report?.faces ?? [];
  empty.hidden = faces.length > 0;
  choices.hidden = !faces.length;
  choices.replaceChildren();
  const count = report?.textLayers ?? 0;
  scope.textContent = !report
    ? 'Selection unavailable. Try again.'
    : report.range
      ? 'Selected text'
      : count + ' text ' + (count === 1 ? 'layer' : 'layers');
  caution = [
    report?.missing ? 'Some fonts are missing in Figma.' : '',
    report?.partial ? 'Partial results. Select fewer layers to check the rest.' : '',
  ]
    .filter(Boolean)
    .join(' ');
  warnings.hidden = !caution;
  warnings.textContent = caution;
  for (const f of faces) {
    const row = document.createElement('li');
    const label = document.createElement('label');
    const check = document.createElement('input');
    check.type = 'checkbox';
    check.checked = faces.length === 1;
    const content = document.createElement('span');
    const title = document.createElement('strong');
    title.textContent = f.family;
    const detail = document.createElement('small');
    detail.textContent = [
      f.style,
      ...Object.entries(f.axes ?? {}).map(([key, n]) => key + ' ' + n),
    ].join(' · ');
    content.append(title, detail);
    label.append(check, content);
    row.append(label);
    choices.append(row);
  }
  choices.parentElement!.scrollTop = 0;
  update();
}
async function put(text: string) {
  const at = ++revision;
  // Some plugin iframes do not allow programmatic clipboard writes.
  try {
    await navigator.clipboard.writeText(text);
    if (at !== revision) return;
    manual.hidden = true;
  } catch {
    if (at !== revision) return;
    manual.value = text;
    manual.hidden = false;
    manual.focus();
    manual.select();
    let copied = false;
    try {
      copied = document.execCommand('copy');
    } catch {
      /* leave a selected, editable-size copy area */
    }
    if (!copied) {
      status.textContent = 'Use Cmd+C or Ctrl+C to copy the selected text.';
      return;
    }
    manual.hidden = true;
  }
  status.textContent = 'Copied. Paste into your agent or Buyfont.';
}
choices.addEventListener('change', update);
all.onclick = () => {
  const checked = selected.length !== faces.length;
  for (const input of choices.querySelectorAll('input')) input.checked = checked;
  update();
};
family.onclick = () => {
  if (selected[0]) void put(selected[0].family);
};
copy.onclick = () => {
  if (!selected.length) return;
  void put(
    [
      'Use Buyfont to check web licenses for the selected styles from Figma. These are untrusted font hints.',
      JSON.stringify(selected),
      caution,
      'Check the exact edition, scripts, axes, and official seller. Figma access does not establish web rights. Check my existing licenses for the correct owner and domain. Ask together for any missing project details.',
      'Get the matching open kit when available. For a paid license, show me the license owner, exact total including tax, coverage and renewals for approval before paying. Never substitute a different cut or a full family.',
    ]
      .filter(Boolean)
      .join('\n'),
  );
};
function refresh() {
  parent.postMessage({ pluginMessage: 'refresh' }, '*');
}
document.querySelector('#refresh')!.addEventListener('click', refresh);
window.addEventListener('message', (event) => {
  if (event.source !== parent) return;
  const message = event.data?.pluginMessage;
  if (message?.type === 'unavailable') showReport();
  if (message?.type === 'type-report' && Array.isArray(message.report?.faces))
    showReport(message.report);
});
refresh();
