import { Link } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { classNames } from "../../utils/classNames";

// Shared button for the whole app, styled with the HUD tokens.
// - Pass `to` to render a router link that looks like a button (navigates between pages).
// - Pass `href` for an in-page anchor (e.g. "#features") or an external link.
// - Pass `icon` (a lucide-react component) to show an icon before the label.
// - `loading` shows a spinner. While `loading` or `disabled`, the control is inert:
//   links render as a disabled <button> so they cannot be clicked, focused or followed.

const BASE =
  "inline-flex items-center justify-center gap-2 rounded-lg font-medium transition " +
  "focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 " +
  "disabled:cursor-not-allowed disabled:opacity-50";

const VARIANTS = {
  primary: "bg-primary text-white hover:opacity-90",
  secondary: "border border-line bg-surface text-ink hover:bg-primary-soft",
  danger:
    "border border-line bg-surface text-ink hover:border-red-200 hover:bg-red-50 hover:text-red-600",
  ghost: "text-primary hover:bg-primary-soft",
};

// Fixed heights (not padding-based) so every button of a size is exactly the same
// height, whether it has a border (secondary), an icon or a spinner.
const SIZES = {
  sm: "h-8 px-3 text-sm",
  md: "h-9 px-4 text-sm",
};

export default function Button({
  variant = "primary",
  size = "md",
  icon: Icon,
  loading = false,
  disabled = false,
  to,
  href,
  type = "button",
  className,
  children,
  ...rest
}) {
  const classes = classNames(BASE, VARIANTS[variant], SIZES[size], className);
  const inactive = disabled || loading; // one rule for every kind of button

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

  if (to && !inactive) {
    return (
      <Link to={to} className={classes} {...rest}>
        {content}
      </Link>
    );
  }

  if (href && !inactive) {
    return (
      <a href={href} className={classes} {...rest}>
        {content}
      </a>
    );
  }

  // Normal buttons, and links that are loading or disabled, end up here.
  return (
    <button
      type={type}
      className={classes}
      disabled={inactive}
      aria-busy={loading || undefined}
      {...rest}
    >
      {content}
    </button>
  );
}
