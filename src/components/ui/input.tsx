import * as React from 'react';
import { cn } from '@/lib/utils';

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type = 'text', ...props }, ref) => (
    <input
      ref={ref}
      type={type}
      className={cn(
        // Con el dedo, 16 px: con menos, el iPhone amplía la página al tocar el campo.
        'flex h-11 w-full rounded-md border border-input bg-transparent px-3 py-1 text-cuerpo shadow-sm transition-colors coarse:text-base md:h-9',
        'placeholder:text-muted-foreground focus-ring disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    />
  ),
);
Input.displayName = 'Input';
