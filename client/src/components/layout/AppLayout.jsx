import { useCallback, useEffect, useRef, useState } from 'react';
import { Outlet } from 'react-router-dom';
import Sidebar from './Sidebar';
import Topbar from './Topbar';

const SIDEBAR_ID = 'app-sidebar';
const DESKTOP_QUERY = '(min-width: 1024px)'; // same as Tailwind's `lg` breakpoint
const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

// The app shell: sidebar + topbar + the current page (<Outlet />).
// Every screen except the landing page renders inside this layout.
export default function AppLayout() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const menuButtonRef = useRef(null);
  const wasOpenRef = useRef(false);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  // Focus management: move focus into the drawer when it opens,
  // and give it back to the menu button when it closes.
  useEffect(() => {
    if (drawerOpen) {
      document.getElementById(SIDEBAR_ID)?.querySelector('[data-autofocus]')?.focus();
    } else if (wasOpenRef.current) {
      menuButtonRef.current?.focus();
    }
    wasOpenRef.current = drawerOpen;
  }, [drawerOpen]);

  // While the drawer is open: Escape closes it, and Tab / Shift+Tab stay inside it.
  useEffect(() => {
    if (!drawerOpen) return undefined;

    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        setDrawerOpen(false);
        return;
      }
      if (event.key !== 'Tab') return;

      const drawer = document.getElementById(SIDEBAR_ID);
      if (!drawer) return;
      const items = [...drawer.querySelectorAll(FOCUSABLE)]; // re-read each time: items can change
      if (items.length === 0) return;

      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;

      if (!drawer.contains(active)) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  // If the window grows to desktop width, the sidebar is permanent: close the drawer
  // so the focus trap can't capture Tab on a screen that no longer has a drawer.
  useEffect(() => {
    const query = window.matchMedia(DESKTOP_QUERY);
    const onChange = (event) => {
      if (event.matches) setDrawerOpen(false);
    };
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  return (
    <div className="min-h-screen lg:pl-60">
      {/* First Tab stop: lets keyboard users jump past the navigation. */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:text-white"
      >
        Skip to main content
      </a>

      <Sidebar id={SIDEBAR_ID} open={drawerOpen} onClose={closeDrawer} />

      {drawerOpen && (
        <div className="fixed inset-0 z-30 bg-ink/40 lg:hidden" onClick={closeDrawer} aria-hidden="true" />
      )}

      <Topbar
        sidebarId={SIDEBAR_ID}
        menuOpen={drawerOpen}
        onMenuClick={() => setDrawerOpen(true)}
        menuButtonRef={menuButtonRef}
      />

      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-7xl px-4 py-6 focus:outline-none sm:px-6 lg:px-8">
        <Outlet />
      </main>
    </div>
  );
}