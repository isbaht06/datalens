import { Link, useLocation } from "react-router-dom";
import { Aperture, X } from "lucide-react";
import { NAV_ITEMS, isNavItemActive } from "./navItems";
import ApiStatus from "./ApiStatus";
import { classNames } from "../../utils/classNames";

// Left navigation. One element serves both layouts:
// - lg and wider: always visible, fixed on the left
// - smaller screens: a drawer that slides in when `open` is true
// While closed on small screens it is `invisible`, so keyboard focus can't reach it.
export default function Sidebar({ id, open, onClose }) {
  const { pathname } = useLocation();

  return (
    <aside
      id={id}
      aria-label="Sidebar"
      className={classNames(
        "fixed inset-y-0 left-0 z-40 flex w-60 flex-col border-r border-line bg-surface",
        "transition-[transform,visibility] duration-200 lg:visible lg:translate-x-0",
        open ? "visible translate-x-0" : "invisible -translate-x-full",
      )}
    >
      <div className="flex h-14 items-center justify-between px-5">
        <Link
          to="/"
          onClick={onClose}
          className="flex items-center gap-2 rounded-lg text-lg font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-primary text-white">
            <Aperture className="h-5 w-5" aria-hidden="true" />
          </span>
          DataLens
        </Link>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close navigation"
          data-autofocus
          className="rounded-lg p-1.5 text-muted hover:bg-primary-soft focus:outline-none focus-visible:ring-2 focus-visible:ring-primary lg:hidden"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 py-2">
        <ul className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isNavItemActive(item, pathname);
            return (
              <li key={item.to}>
                <Link
                  to={item.to}
                  onClick={onClose}
                  aria-current={active ? "page" : undefined}
                  className={classNames(
                    "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition",
                    "focus:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                    active
                      ? "bg-primary-soft font-medium text-primary"
                      : "text-muted hover:bg-app-bg hover:text-ink",
                  )}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <ApiStatus />
    </aside>
  );
}
