import * as React from 'react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', type = 'button', ...props }, ref) => {
    const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
      primary:
        'bg-brand-primary text-white hover:bg-brand-hover shadow-sm focus-visible:ring-2 focus-visible:ring-brand-primary',
      secondary:
        'bg-slate-900 text-white hover:bg-slate-800 shadow-sm',
      outline:
        'border border-brand-border bg-white text-brand-ink hover:bg-brand-subtle',
      ghost:
        'bg-transparent text-brand-ink hover:bg-brand-subtle',
      danger:
        'bg-red-600 text-white hover:bg-red-700',
    };
    const sizes: Record<NonNullable<ButtonProps['size']>, string> = {
      sm: 'h-9 px-3 text-xs font-medium rounded-lg',
      md: 'h-11 px-4 text-sm font-semibold rounded-lg',
      lg: 'h-12 px-6 text-base font-semibold rounded-xl',
    };

    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          'inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50 disabled:pointer-events-none',
          variants[variant],
          sizes[size],
          className,
        )}
        {...props}
      />
    );
  },
);
Button.displayName = 'Button';
