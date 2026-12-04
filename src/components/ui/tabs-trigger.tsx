import * as React from 'react';
import * as TabsPrimitive from '@radix-ui/react-tabs';
import { cn } from '@/lib/utils';

export const TabsTrigger = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Trigger
    ref={ref}
    className={cn(
      'inline-flex h-10 items-center justify-center gap-1 whitespace-nowrap rounded-md px-3 text-[13px] font-medium transition-[color,background-color,box-shadow] duration-150 motion-reduce:transition-none focus-ring md:h-8',
      // La inactiva va en foreground/70 y no en muted-foreground, que sobre
      // bg-muted queda en 4,4:1 (bajo AA) en claro.
      'text-foreground/70 data-[state=inactive]:hover:text-foreground',
      // La activa, con la receta de la opción elegida de SegmentedControl. Su
      // sombra y su ring-1 van fuera del foco de teclado: con data-[state=active]
      // pesan lo mismo que .focus-ring:focus-visible (index.css) y, por ir
      // después, se comían el anillo de foco.
      'data-[state=active]:bg-control-selected data-[state=active]:font-semibold data-[state=active]:text-foreground data-[state=active]:[&:not(:focus-visible)]:shadow-sm data-[state=active]:[&:not(:focus-visible)]:ring-1 data-[state=active]:ring-black/5 dark:data-[state=active]:ring-white/15',
      'disabled:pointer-events-none disabled:opacity-50',
      className,
    )}
    {...props}
  />
));
TabsTrigger.displayName = TabsPrimitive.Trigger.displayName;
