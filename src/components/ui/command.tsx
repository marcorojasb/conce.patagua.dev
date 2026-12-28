import * as React from 'react';
import { Command as CommandPrimitive } from 'cmdk';
import { Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';

export const Command = React.forwardRef<
  React.ElementRef<typeof CommandPrimitive>,
  React.ComponentPropsWithoutRef<typeof CommandPrimitive>
>(({ className, ...props }, ref) => (
  <CommandPrimitive
    ref={ref}
    className={cn(
      'flex h-full w-full flex-col overflow-hidden rounded-md bg-popover text-popover-foreground',
      className,
    )}
    {...props}
  />
));
Command.displayName = CommandPrimitive.displayName;

interface CommandDialogProps extends React.ComponentProps<typeof Dialog> {
  title?: string;
  description?: string;
  /** false cuando quien llama ya filtró los ítems (cmdk no vuelve a filtrar ni ordenar). */
  shouldFilter?: boolean;
  /** Clases extra del DialogContent (la paleta lo lleva a pantalla completa en el teléfono). */
  contentClassName?: string;
  onOpenAutoFocus?: React.ComponentProps<typeof DialogContent>['onOpenAutoFocus'];
  /** Sin DialogTrigger, Radix deja el foco en BODY al cerrar: quien llama dice adónde vuelve. */
  onCloseAutoFocus?: React.ComponentProps<typeof DialogContent>['onCloseAutoFocus'];
}

export function CommandDialog({
  children,
  title = 'Buscar',
  description = 'Buscar recorridos y paraderos',
  shouldFilter,
  contentClassName,
  onOpenAutoFocus,
  onCloseAutoFocus,
  ...props
}: CommandDialogProps) {
  return (
    <Dialog {...props}>
      <DialogContent
        className={cn('overflow-hidden p-0', contentClassName)}
        onOpenAutoFocus={onOpenAutoFocus}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <DialogTitle className="sr-only">{title}</DialogTitle>
        <DialogDescription className="sr-only">{description}</DialogDescription>
        <Command shouldFilter={shouldFilter} className="bg-transparent [&_[cmdk-item]_svg]:size-4">
          {children}
        </Command>
      </DialogContent>
    </Dialog>
  );
}

export const CommandInput = React.forwardRef<
  React.ElementRef<typeof CommandPrimitive.Input>,
  React.ComponentPropsWithoutRef<typeof CommandPrimitive.Input>
>(({ className, ...props }, ref) => (
  <div className="flex items-center border-b px-3">
    <Search className="mr-2 size-4 shrink-0 opacity-50" />
    <CommandPrimitive.Input
      ref={ref}
      className={cn(
        // 16 px con el dedo, como Input: con menos, el iPhone amplía la página.
        'flex h-11 w-full rounded-md bg-transparent py-2 text-cuerpo outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50 coarse:text-base',
        className,
      )}
      {...props}
    />
  </div>
));
CommandInput.displayName = CommandPrimitive.Input.displayName;

/**
 * El tamaño de una búsqueda que recorre todo el visor (el buscador y el del
 * origen o destino): desde 640 px, hasta 40 rem de alto o lo que dé la
 * pantalla, unas quince filas a la vista. En un teléfono tapa la pantalla
 * entera para que la lista use el alto que deja el teclado. El flex en
 * columna le pasa ese alto a la lista (`SEARCH_LIST`).
 */
export const SEARCH_DIALOG =
  'flex max-h-[min(40rem,calc(90dvh-0.5rem))] flex-col sm:top-[10%] [&>[cmdk-root]]:min-h-0 max-sm:inset-0 max-sm:h-dvh max-sm:max-h-none max-sm:max-w-none max-sm:translate-x-0 max-sm:rounded-none max-sm:border-0 max-sm:[&>[cmdk-root]]:flex-1';
export const SEARCH_LIST = 'max-h-none min-h-0 max-sm:flex-1';

export const CommandList = React.forwardRef<
  React.ElementRef<typeof CommandPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof CommandPrimitive.List>
>(({ className, ...props }, ref) => (
  <CommandPrimitive.List
    ref={ref}
    className={cn('max-h-[320px] overflow-y-auto overflow-x-hidden thin-scroll p-1', className)}
    {...props}
  />
));
CommandList.displayName = CommandPrimitive.List.displayName;

export const CommandEmpty = React.forwardRef<
  React.ElementRef<typeof CommandPrimitive.Empty>,
  React.ComponentPropsWithoutRef<typeof CommandPrimitive.Empty>
>((props, ref) => (
  <CommandPrimitive.Empty
    ref={ref}
    className="py-6 text-center text-cuerpo leading-5 text-muted-foreground"
    {...props}
  />
));
CommandEmpty.displayName = CommandPrimitive.Empty.displayName;

export const CommandGroup = React.forwardRef<
  React.ElementRef<typeof CommandPrimitive.Group>,
  React.ComponentPropsWithoutRef<typeof CommandPrimitive.Group>
>(({ className, ...props }, ref) => (
  <CommandPrimitive.Group
    ref={ref}
    className={cn(
      'overflow-hidden p-1 text-foreground',
      // Encabezado de grupo en 12 px y gris, menos destacado que los resultados: no es la receta de SectionLabel (14 px).
      '[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-detalle [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-muted-foreground',
      className,
    )}
    {...props}
  />
));
CommandGroup.displayName = CommandPrimitive.Group.displayName;

export const CommandItem = React.forwardRef<
  React.ElementRef<typeof CommandPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof CommandPrimitive.Item>
>(({ className, ...props }, ref) => (
  <CommandPrimitive.Item
    ref={ref}
    className={cn(
      'relative flex min-h-10 cursor-default select-none items-center gap-2 rounded-md px-2 py-1.5 text-cuerpo leading-5 outline-none md:min-h-8 md:coarse:min-h-10',
      'data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground',
      // El gris de los detalles no llega a 4,5:1 sobre el fondo de la opción elegida.
      '[&_.text-muted-foreground]:data-[selected=true]:text-accent-foreground/70',
      'data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50',
      className,
    )}
    {...props}
  />
));
CommandItem.displayName = CommandPrimitive.Item.displayName;

export function CommandShortcut({ className, ...props }: React.HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      className={cn('ml-auto text-detalle leading-4 text-muted-foreground', className)}
      {...props}
    />
  );
}
CommandShortcut.displayName = 'CommandShortcut';
