import { useEffect, useRef, useState } from 'preact/hooks';
import { post } from './common.js';

export type Specimen = { style: string; subset: string };
const scriptSamples: Record<string, string> = {
  latin: 'Morning light',
  'latin-ext': 'Č Ď Ő Ł Ě Ş Ř',
  arabic: 'صباح الخير',
  hebrew: 'בוקר טוב',
  devanagari: 'नमस्ते दुनिया',
  bengali: 'শুভ সকাল',
  greek: 'Καλημέρα',
  cyrillic: 'Доброе утро',
  thai: 'สวัสดีตอนเช้า',
  korean: '좋은 아침',
  japanese: '朝の光',
  'chinese-simplified': '清晨的阳光',
  'chinese-traditional': '清晨的陽光',
  vietnamese: 'Chào buổi sáng',
  malayalam: 'സുപ്രഭാതം',
  tamil: 'காலை வணக்கம்',
  telugu: 'శుభోదయం',
  gujarati: 'સુપ્રભાત',
  georgian: 'დილა მშვიდობისა',
  khmer: 'អរុណសួស្តី',
};
let index = 0;

export function Preview({
  id,
  specimen,
  range,
  storedIndex,
}: {
  id: string;
  specimen: Specimen;
  range?: [number, number];
  storedIndex?: number;
}) {
  const { style, subset } = specimen;
  const field = useRef<HTMLTextAreaElement>(null);
  const [status, setStatus] = useState<'pending' | 'ready' | 'error'>('pending');
  const [size, resize] = useState(48);
  const [weight, adjust] = useState(range ? Math.max(range[0], Math.min(400, range[1])) : 400);
  const [custom, edit] = useState<string>();
  const variable = range && style.startsWith('variable');
  useEffect(() => {
    const abort = new AbortController();
    let face: FontFace | undefined;
    setStatus('pending');
    const change = async () => {
      const response =
        storedIndex === undefined
          ? await post('preview', { id, style, subset }, abort.signal)
          : await post('face', { id, index: storedIndex }, abort.signal);
      const data = await response.arrayBuffer();
      const name = 'BuyfontPreview' + ++index;
      // A static face already contains its slant and weight. Do not synthesize either in the browser.
      face = await new FontFace(name, data, variable ? { weight: range!.join(' ') } : {}).load();
      if (abort.signal.aborted || !field.current) return;
      document.fonts.add(face);
      field.current.style.fontFamily = name;
      setStatus('ready');
    };
    const timer = window.setTimeout(() => {
      void change().catch(() => {
        if (!abort.signal.aborted) setStatus('error');
      });
    }, 180);
    return () => {
      clearTimeout(timer);
      abort.abort();
      if (face) document.fonts.delete(face);
    };
  }, [id, style, subset, storedIndex]);
  return (
    <section class="try-type" aria-label="Type preview">
      <div class="line">
        <label for="sample">Try the font</label>
        <span class="hint">
          {style} · {subset}
        </span>
      </div>
      <div class="sample-box">
        <textarea
          id="sample"
          ref={field}
          maxLength={320}
          spellcheck={false}
          dir="auto"
          rows={2}
          aria-busy={status === 'pending'}
          disabled={status !== 'ready'}
          value={custom ?? scriptSamples[subset] ?? 'Aa 0123'}
          onInput={(e) => edit(e.currentTarget.value)}
          style={{ fontSize: size + 'px', fontWeight: variable ? weight : 400 }}
        />
        {status !== 'ready' ? (
          <span class="hint" role="status">
            {status === 'pending' ? 'Loading specimen…' : 'No preview for this style and subset.'}
          </span>
        ) : null}
      </div>
      <div class="tuning">
        <label>
          Size
          <input
            type="range"
            min="16"
            max="92"
            value={size}
            onInput={(e) => resize(e.currentTarget.valueAsNumber)}
          />
          <span>{size}px</span>
        </label>
        {variable ? (
          <label>
            Weight
            <input
              type="range"
              min={range![0]}
              max={range![1]}
              value={weight}
              onInput={(e) => adjust(e.currentTarget.valueAsNumber)}
            />
            <span>{weight}</span>
          </label>
        ) : null}
      </div>
      <p class="sr-only">
        Preview text stays on your device. Missing characters may use a fallback font.
      </p>
    </section>
  );
}
