// Diálogo «Compartir» de las fichas de recorrido y paradero. Primero el
// enlace a la ficha (el menú del teléfono o copiarlo), que es lo que más se
// comparte; después la imagen para redes: la pieza (src/brand/share-card.ts)
// a tamaño real escalada, publicación o historia, el texto alternativo y el
// PNG para descargar o compartir si el navegador acepta archivos. Se carga
// aparte, solo al abrirlo, y con él la geografía del mapa de las piezas de
// línea (OpenStreetMap).

import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, Link2, Share2 } from 'lucide-react';
import {
  loadShareFonts,
  paintShareCard,
  SHARE_FORMATS,
  SHARE_WIDTH,
  shareCardAlt,
  shareCardFileName,
  type ShareCard,
  type ShareFormat,
} from '@/brand/share-card';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { SHARE_GEOGRAPHY } from '@/data/share-geography.generated';

function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}

function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function ShareCardDialog({ card: given, onClose }: { card: ShareCard; onClose: () => void }) {
  const card = useMemo(
    () => (given.kind === 'linea' && !given.geography ? { ...given, geography: SHARE_GEOGRAPHY } : given),
    [given],
  );
  const [format, setFormat] = useState<ShareFormat>('feed');
  const [ready, setReady] = useState(false);
  const [copied, setCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // El enlace limpio a la ficha (sin las líneas, capas ni micros de quien
  // comparte), el mismo del QR: con él las redes muestran la vista previa.
  const url = card.link ? `https://${card.link}` : null;
  const canShareLink = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const alt = shareCardAlt(card);
  const filename = shareCardFileName(card, format);
  const canShareFiles =
    typeof navigator !== 'undefined' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [new File([], filename, { type: 'image/png' })] });

  useEffect(() => {
    let cancelled = false;
    setReady(false);
    void loadShareFonts().then(() => {
      const ctx = canvasRef.current?.getContext('2d');
      if (cancelled || !ctx) return;
      paintShareCard(ctx, card, format);
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [card, format]);

  const withBlob = async (use: (blob: Blob) => Promise<void> | void) => {
    const canvas = canvasRef.current;
    const blob = canvas && (await canvasBlob(canvas));
    if (blob) await use(blob);
  };

  const copyAlt = async () => {
    try {
      await navigator.clipboard.writeText(alt);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const shareLink = async () => {
    if (!url) return;
    try {
      await navigator.share({ title: document.title, url });
    } catch {
      // Cancelado o rechazado: no hay nada que avisar.
    }
  };

  const copyLink = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      setLinkCopied(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="top-[4%] max-h-[92dvh] max-w-md overflow-y-auto p-5 max-sm:w-[calc(100%-1rem)]">
        <DialogTitle className="text-titulo leading-7">Compartir</DialogTitle>
        <DialogDescription className="mt-1.5 text-cuerpo leading-snug">
          {url
            ? 'El enlace abre esta ficha en el visor. La imagen lleva la marca del visor y cita la fuente de cada dato.'
            : 'La imagen lleva la marca del visor y cita la fuente de cada dato.'}
        </DialogDescription>

        {url && (
          <section aria-labelledby="share-link-heading" className="mt-4">
            <h3 id="share-link-heading" className="text-cuerpo font-semibold">
              Enlace
            </h3>
            <p className="mt-1.5 truncate rounded-md border bg-muted/40 px-3 py-2 font-mono text-detalle" data-share-link>
              {card.link}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {canShareLink && (
                <Button type="button" onClick={() => void shareLink()}>
                  <Share2 className="size-4" />
                  Compartir enlace
                </Button>
              )}
              <Button type="button" variant={canShareLink ? 'outline' : 'default'} onClick={() => void copyLink()}>
                {linkCopied ? <Check className="size-4" /> : <Link2 className="size-4" />}
                {linkCopied ? 'Enlace copiado' : 'Copiar enlace'}
              </Button>
            </div>
          </section>
        )}

        <h3 className={url ? 'mt-4 border-t pt-3 text-cuerpo font-semibold' : 'sr-only'}>Imagen para redes</h3>
        <SegmentedControl
          label="Formato"
          variant="radio"
          value={format}
          onChange={setFormat}
          className={url ? 'mt-2 w-full' : 'mt-4 w-full'}
          options={[
            { value: 'feed', label: SHARE_FORMATS.feed.label },
            { value: 'historia', label: SHARE_FORMATS.historia.label },
          ]}
        />

        <div className="mt-3 grid place-items-center rounded-md bg-muted p-3">
          <canvas
            ref={canvasRef}
            width={SHARE_WIDTH}
            height={SHARE_FORMATS[format].height}
            role="img"
            aria-label={alt}
            data-share-card={card.kind}
            className="h-[min(46dvh,26rem)] w-auto rounded-sm bg-white shadow-sm"
          />
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            type="button"
            variant={url ? 'outline' : 'default'}
            disabled={!ready}
            onClick={() => void withBlob((blob) => download(blob, filename))}
          >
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
              Compartir imagen
            </Button>
          )}
        </div>

        <div className="mt-4 border-t pt-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-cuerpo font-semibold">Texto alternativo</h3>
            <Button type="button" size="sm" variant="ghost" onClick={() => void copyAlt()}>
              {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              {copied ? 'Copiado' : 'Copiar'}
            </Button>
          </div>
          <p className="mt-1 text-detalle leading-snug text-muted-foreground">
            Pégalo como descripción de la imagen al publicar, para quien usa lector de pantalla.
          </p>
          <p className="mt-2 rounded-md border bg-muted/40 px-3 py-2 text-cuerpo leading-relaxed">{alt}</p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
