import { useLocation } from 'react-router-dom';
import { Menu, Upload } from 'lucide-react';
import Button from '../ui/Button';

// Top bar: menu button on small screens, and a working "Upload Dataset" shortcut.
// The empty left slot on desktop is where the dataset search is added on Day 4
// (a search box can't work before the datasets API exists, so none is shown now).
// `menuButtonRef` lets the layout return keyboard focus here when the drawer closes.
export default function Topbar({ sidebarId, menuOpen, onMenuClick, menuButtonRef }) {
  const { pathname } = useLocation();

  return (
    <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-line bg-surface/90 px-4 backdrop-blur sm:px-6 lg:px-8">
      <button
        type="button"
        ref={menuButtonRef}
        onClick={onMenuClick}
        aria-label="Open navigation"
        aria-expanded={menuOpen}
        aria-controls={sidebarId}
        className="-ml-2 rounded-lg p-2 hover:bg-primary-soft focus:outline-none focus-visible:ring-2 focus-visible:ring-primary lg:hidden"
      >
        <Menu className="h-5 w-5" aria-hidden="true" />
      </button>
      <span className="hidden lg:block" />
      {pathname !== '/upload' && (
        <Button to="/upload" icon={Upload} size="sm">
          Upload Dataset
        </Button>
      )}
    </header>
  );
}