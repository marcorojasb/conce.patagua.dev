// Diálogo «Imagen para compartir»: muestra la pieza (src/brand/share-card.ts)
// a tamaño real escalada, deja elegir publicación o historia, copiar el texto
// alternativo y descargar el PNG, o compartirlo con el menú del teléfono si
// el navegador acepta archivos. Se carga aparte, solo al abrirlo, y con él la
// geografía del mapa de las piezas de línea (OpenStreetMap).

import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, Share2 } from 'lucide-react';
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
  const canvasRef = useRef<HTMLCanvasElement>(null);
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

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="top-[4%] max-h-[92dvh] max-w-md overflow-y-auto p-5 max-sm:w-[calc(100%-1rem)]">
        <DialogTitle className="text-lg">Imagen para compartir</DialogTitle>
        <DialogDescription className="mt-1.5 text-[13px] leading-snug">
          Lleva la marca del visor y cita la fuente de cada dato.
        </DialogDescription>

        <SegmentedControl
          label="Formato"
          variant="radio"
          value={format}
          onChange={setFormat}
          className="mt-4 w-full"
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
          <Button type="button" disabled={!ready} onClick={() => void withBlob((blob) => download(blob, filename))}>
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

        <div className="mt-4 border-t pt-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[13px] font-semibold">Texto alternativo</h3>
            <Button type="button" size="sm" variant="ghost" onClick={() => void copyAlt()}>
              {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              {copied ? 'Copiado' : 'Copiar'}
            </Button>
          </div>
          <p className="mt-1 text-[12px] leading-snug text-muted-foreground">
            Pégalo como descripción de la imagen al publicar, para quien usa lector de pantalla.
          </p>
          <p className="mt-2 rounded-md border bg-muted/40 px-3 py-2 text-[13px] leading-relaxed">{alt}</p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
