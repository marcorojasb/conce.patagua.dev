// Editor de avisos: el formulario arma la pieza de aviso del manual
// (src/brand/share-card.ts, /wiki/sistema-grafico-piezas) y la dibuja en vivo
// en un lienzo de tamaño real, el mismo que se descarga en PNG. Las líneas
// salen del GTFS, el chunk que ya usa el visor, pedido solo al abrir esta
// página. El borrador vive en la página: nada va a la URL, a localStorage ni a
// un servidor.

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Check, Copy, Download, Share2, X } from 'lucide-react';
import {
  loadShareFonts,
  paintShareCard,
  SHARE_FORMATS,
  SHARE_WIDTH,
  shareCardAlt,
  shareCardFileName,
  type NoticeShareCard,
  type ShareFormat,
} from '@/brand/share-card';
import { RouteBadge } from '@/components/route-badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Notice } from '@/components/ui/notice';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { chileDate } from '@/lib/chile-time';
import {
  noticeCutWarnings,
  noticeDraftCard,
  noticeDraftProblems,
  noticeLineOptions,
  searchNoticeLines,
  type NoticeDraft,
  type NoticeLine,
  type NoticeLineOption,
} from '@/lib/notice-draft';
import { cn } from '@/lib/utils';

const LINK = 'underline underline-offset-2';
const LABEL = 'block text-[13px] font-medium';
const HINT = 'text-[12px] leading-snug text-muted-foreground';
const TEXTAREA =
  'flex min-h-28 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-ring coarse:text-base';

function emptyDraft(today: string): NoticeDraft {
  return { date: today, lines: [], title: '', body: '', from: '', to: '', hours: '', link: '', source: '' };
}

/** Biotrén de entrada; los recorridos del GTFS cuando llega su chunk. Si no llega, igual se escribe el código. */
function useLineOptions(): { options: NoticeLineOption[]; status: 'loading' | 'ready' | 'failed' } {
  const [state, setState] = useState(() => ({ options: noticeLineOptions(), status: 'loading' as 'loading' | 'ready' | 'failed' }));
  useEffect(() => {
    let cancelled = false;
    import('@/data/gtfs-bus-routes.generated')
      .then((mod) => {
        if (!cancelled) setState({ options: noticeLineOptions(mod.GTFS_BUS_ROUTES), status: 'ready' });
      })
      .catch(() => {
        if (!cancelled) setState((s) => ({ ...s, status: 'failed' }));
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return state;
}

function Field({ label, hint, children }: { label: string; hint?: string; children: (ids: { id: string; hintId?: string }) => ReactNode }) {
  const id = useId();
  const hintId = useId();
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      {children({ id, hintId: hint ? hintId : undefined })}
      {hint && (
        <p id={hintId} className={HINT}>
          {hint}
        </p>
      )}
    </div>
  );
}

function LinePicker({ lines, onChange }: { lines: NoticeLine[]; onChange: (lines: NoticeLine[]) => void }) {
  const { options, status } = useLineOptions();
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const hintId = useId();
  const matches = searchNoticeLines(options, query, lines);

  const add = (line: NoticeLine) => {
    onChange([...lines, { code: line.code, color: line.color }]);
    setQuery('');
    inputRef.current?.focus();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      if (matches[0]) add(matches[0]);
    } else if (event.key === 'Escape' && query) {
      event.preventDefault();
      setQuery('');
    }
  };

  return (
    <div className="space-y-1.5">
      <label htmlFor={inputId} className={LABEL}>
        Líneas afectadas
      </label>
      {lines.length > 0 && (
        <ul aria-label="Líneas del aviso" className="flex flex-wrap gap-1">
          {lines.map((line) => (
            <li key={line.code}>
              <button
                type="button"
                onClick={() => onChange(lines.filter((l) => l.code !== line.code))}
                aria-label={`Quitar ${line.code}`}
                className="inline-flex min-h-10 items-center gap-1 rounded-md px-1 hover:bg-accent/50 focus-ring md:min-h-8"
              >
                <RouteBadge code={line.code} color={line.color} />
                <X className="size-3.5 text-muted-foreground" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <Input
        ref={inputRef}
        id={inputId}
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={onKeyDown}
        placeholder="10A, 30Z, L2, Penco…"
        autoComplete="off"
        spellCheck={false}
        aria-describedby={hintId}
      />
      {matches.length > 0 && (
        <ul aria-label="Líneas encontradas" className="divide-y rounded-md border">
          {matches.map((match) => (
            <li key={match.code}>
              <button
                type="button"
                onClick={() => add(match)}
                className="flex min-h-10 w-full items-center gap-2.5 px-2.5 py-1.5 text-left text-[13px] hover:bg-accent/50 focus-ring"
              >
                <RouteBadge code={match.code} color={match.color} />
                <span className={cn('min-w-0 truncate', match.unlisted && 'text-muted-foreground')}>{match.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p id={hintId} className={HINT}>
        {status === 'loading'
          ? 'Cargando las líneas del GTFS…'
          : status === 'failed'
            ? 'No se pudo cargar la lista de líneas: escribe el código y va en gris.'
            : 'Por código o destino. Un código que no está en el GTFS va en gris.'}
      </p>
    </div>
  );
}

function NoticeForm({ draft, onChange }: { draft: NoticeDraft; onChange: (draft: NoticeDraft) => void }) {
  const set = <K extends keyof NoticeDraft>(key: K, value: NoticeDraft[K]) => onChange({ ...draft, [key]: value });
  return (
    <form className="space-y-4" onSubmit={(event) => event.preventDefault()} aria-label="Datos del aviso">
      <Field label="Fecha del aviso">
        {({ id }) => (
          <Input id={id} type="date" required value={draft.date} onChange={(e) => set('date', e.target.value)} className="w-auto" />
        )}
      </Field>
      <LinePicker lines={draft.lines} onChange={(lines) => set('lines', lines)} />
      <Field label="Título" hint="Qué pasa, en una frase.">
        {({ id, hintId }) => (
          <Input id={id} required value={draft.title} onChange={(e) => set('title', e.target.value)} aria-describedby={hintId} />
        )}
      </Field>
      <Field label="Detalle" hint="Qué cambia para quien viaja, en párrafos cortos: uno por renglón.">
        {({ id, hintId }) => (
          <textarea
            id={id}
            value={draft.body}
            onChange={(e) => set('body', e.target.value)}
            aria-describedby={hintId}
            className={TEXTAREA}
          />
        )}
      </Field>
      <fieldset className="space-y-2">
        <legend className={LABEL}>Vigencia</legend>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Desde">
            {({ id }) => <Input id={id} type="date" value={draft.from} onChange={(e) => set('from', e.target.value)} />}
          </Field>
          <Field label="Hasta">
            {({ id }) => <Input id={id} type="date" value={draft.to} min={draft.from || undefined} onChange={(e) => set('to', e.target.value)} />}
          </Field>
        </div>
        <Field label="Horario">
          {({ id }) => (
            <Input id={id} value={draft.hours} onChange={(e) => set('hours', e.target.value)} placeholder="de 8:00 a 14:00" />
          )}
        </Field>
      </fieldset>
      <Field label="Enlace" hint="Dónde está el detalle: un artículo del wiki o el anuncio original.">
        {({ id, hintId }) => (
          <Input
            id={id}
            value={draft.link}
            onChange={(e) => set('link', e.target.value)}
            placeholder="conce.patagua.dev/wiki/…"
            inputMode="url"
            autoCapitalize="none"
            spellCheck={false}
            aria-describedby={hintId}
          />
        )}
      </Field>
      <Field label="Fuente" hint="Quién lo anunció y cuándo, por ejemplo «DTPR, 6 dic 2026». Sin fuente no hay pieza.">
        {({ id, hintId }) => (
          <Input id={id} required value={draft.source} onChange={(e) => set('source', e.target.value)} aria-describedby={hintId} />
        )}
      </Field>
    </form>
  );
}

/** Pasa todo al lienzo de verdad y anota cada texto que dibuja, para saber qué se cortó. */
function recordingContext(ctx: CanvasRenderingContext2D, drawn: string[]): CanvasRenderingContext2D {
  return new Proxy(ctx, {
    get(target, prop) {
      if (prop === 'fillText') {
        return (...args: Parameters<CanvasRenderingContext2D['fillText']>) => {
          drawn.push(args[0]);
          target.fillText(...args);
        };
      }
      const value: unknown = Reflect.get(target, prop, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
    set(target, prop, value) {
      return Reflect.set(target, prop, value, target);
    },
  });
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function NoticePreview({ card, problems }: { card: NoticeShareCard; problems: string[] }) {
  const [format, setFormat] = useState<ShareFormat>('feed');
  const [fontsReady, setFontsReady] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const filename = shareCardFileName(card, format);
  const ready = fontsReady && problems.length === 0;
  const canShareFiles =
    typeof navigator !== 'undefined' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [new File([], filename, { type: 'image/png' })] });

  useEffect(() => {
    let cancelled = false;
    void loadShareFonts().then(() => {
      if (!cancelled) setFontsReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!fontsReady || !ctx) return;
    const drawn: string[] = [];
    paintShareCard(recordingContext(ctx, drawn), card, format);
    setWarnings(noticeCutWarnings(card, drawn));
  }, [card, format, fontsReady]);

  const withBlob = async (use: (blob: Blob) => Promise<void> | void) => {
    const canvas = canvasRef.current;
    const blob = canvas && (await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png')));
    if (blob) await use(blob);
  };

  return (
    <div className="space-y-3">
      <SegmentedControl
        label="Formato"
        variant="radio"
        value={format}
        onChange={setFormat}
        className="w-full"
        options={[
          { value: 'feed', label: SHARE_FORMATS.feed.label },
          { value: 'historia', label: SHARE_FORMATS.historia.label },
        ]}
      />
      <div className="grid place-items-center rounded-md bg-muted p-3">
        <canvas
          ref={canvasRef}
          width={SHARE_WIDTH}
          height={SHARE_FORMATS[format].height}
          role="img"
          aria-label={`Vista previa: ${shareCardAlt(card)}`}
          data-share-card="aviso"
          className="block h-auto max-h-[70dvh] w-auto max-w-full rounded-sm bg-white shadow-sm"
        />
      </div>
      {warnings.length > 0 && (
        <Notice tone="warning">
          <ul className="space-y-0.5">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </Notice>
      )}
      {problems.length > 0 && (
        <Notice>
          <p>Para descargar:</p>
          <ul className="ml-4 list-disc">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </Notice>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={!ready} onClick={() => void withBlob((blob) => downloadBlob(blob, filename))}>
          <Download className="size-4" />
          Descargar PNG
        </Button>
        {canShareFiles && (
          <Button
            type="button"
            variant="outline"
            disabled={!ready}
            onClick={() =>
              void withBlob(async (blob) => {
                try {
                  await navigator.share({ files: [new File([blob], filename, { type: 'image/png' })] });
                } catch {
                  // Cancelado o rechazado: no hay nada que avisar.
                }
              })
            }
          >
            <Share2 className="size-4" />
            Compartir
          </Button>
        )}
      </div>
    </div>
  );
}

function AltText({ card }: { card: NoticeShareCard }) {
  const [copied, setCopied] = useState(false);
  const alt = shareCardAlt(card);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(alt);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };
  return (
    <section className="space-y-1.5 border-t pt-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[13px] font-semibold">Texto alternativo</h2>
        <Button type="button" size="sm" variant="ghost" onClick={() => void copy()}>
          {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
          {copied ? 'Copiado' : 'Copiar'}
        </Button>
      </div>
      <p className={HINT}>Pégalo como descripción de la imagen al publicar, para quien usa lector de pantalla.</p>
      <p className="rounded-md border bg-muted/40 px-3 py-2 text-[13px] leading-relaxed">{alt}</p>
    </section>
  );
}

export default function EditorDeAvisos() {
  const [today] = useState(() => chileDate(new Date()));
  const [draft, setDraft] = useState(() => emptyDraft(today));
  const card = useMemo(() => noticeDraftCard(draft, today), [draft, today]);
  const problems = noticeDraftProblems(draft);
  return (
    <div className="space-y-5 text-[14px] leading-relaxed">
      <p>
        La pieza se arma con las reglas del{' '}
        <a href="/wiki/sistema-grafico-piezas" className={LINK}>
          manual de piezas para compartir
        </a>
        : lleva siempre el logotipo, «Visor ciudadano» y la fuente, y lo que no cabe se corta con «…». Publica solo lo
        que ya anunció una fuente primaria (la DTPR, la Seremitt, el operador o EFE). Lo que escribes queda en esta
        página: no se guarda ni se envía.
      </p>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
        <NoticeForm draft={draft} onChange={setDraft} />
        <div className="space-y-4 lg:sticky lg:top-4">
          <NoticePreview card={card} problems={problems} />
          <AltText card={card} />
        </div>
      </div>
    </div>
  );
}
