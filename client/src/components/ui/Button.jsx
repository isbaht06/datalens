import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { classNames } from '../../utils/classNames';

// Shared button for the whole app, styled with the HUD tokens.
// - Pass `to` to render a navigation link that looks like a button.
// - Pass `icon` (a lucide-react component) to show an icon before the label.
// - `loading` shows a spinner and disables the button.

const BASE =
  'inline-flex items-center justify-center gap-2 rounded-lg font-medium transition ' +
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ' +
  'disabled:cursor-not-allowed disabled:opacity-50';

const VARIANTS = {
  primary: 'bg-primary text-white hover:opacity-90',
  secondary: 'border border-line bg-surface text-ink hover:bg-primary-soft',
  danger: 'bg-danger text-white hover:opacity-90',
  ghost: 'text-primary hover:bg-primary-soft',
};

const SIZES = {
  sm: 'px-3 py-1.5 text-sm',
  md: 'px-4 py-2 text-sm',
};

export default function Button({
  variant = 'primary',
  size = 'md',
  icon: Icon,
  loading = false,
  disabled = false,
  to,
  type = 'button',
  className,
  children,
  ...rest
}) {
  const classes = classNames(BASE, VARIANTS[variant], SIZES[size], className);

  const content = (
    <>
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      ) : (
        Icon && <Icon className="h-4 w-4" aria-hidden="true" />
      )}
      {children}
    </>
  );

  if (to && !disabled) {
    return (
      <Link to={to} className={classes} {...rest}>
        {content}
      </Link>
    );
  }

  return (
    <button
      type={type}
      className={classes}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {content}
    </button>
  );
}