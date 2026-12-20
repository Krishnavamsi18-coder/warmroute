import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router-dom';
import { Loader2 } from 'lucide-react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
const CLASS: Record<Variant, string> = { primary: 'btn-primary', secondary: 'btn-secondary', ghost: 'btn-ghost', danger: 'btn-danger' };

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  loading?: boolean;
  /** Shown next to the spinner while loading; defaults to the button's own label. */
  loadingLabel?: ReactNode;
  icon?: ReactNode;
  pill?: boolean;
}

/** The one button. Loading keeps the width steady and announces itself to screen readers. */
export const Button = forwardRef<HTMLButtonElement, Props>(function Button(
  { variant = 'primary', loading = false, loadingLabel, icon, pill, className = '', children, disabled, type = 'button', ...rest }, ref,
) {
  return (
    <button ref={ref} type={type} className={`${CLASS[variant]} ${pill ? '!rounded-full' : ''} ${className}`}
      disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {loading ? <Loader2 className="h-5 w-5 animate-spin" strokeWidth={1.75} aria-hidden /> : icon}
      <span>{loading && loadingLabel ? loadingLabel : children}</span>
    </button>
  );
});

export function ButtonLink({ variant = 'primary', pill, icon, className = '', children, ...rest }: LinkProps & { variant?: Variant; pill?: boolean; icon?: ReactNode }) {
  return (
    <Link className={`${CLASS[variant]} ${pill ? '!rounded-full' : ''} ${className}`} {...rest}>
      {icon}
      <span>{children}</span>
    </Link>
  );
}
