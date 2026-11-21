import { Link } from "react-router-dom";
import { Aperture } from "lucide-react";
import Button from "../ui/Button";

const TEXT_LINK =
  "rounded-lg px-3 py-2 text-sm text-muted hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-primary";

// Landing page header. Text links are hidden on small screens (the page is one short
// scroll there) so the logo and the Get Started button always fit.
export default function LandingNav() {
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-surface/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link
          to="/"
          className="flex items-center gap-2 rounded-lg text-lg font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-primary text-white">
            <Aperture className="h-5 w-5" aria-hidden="true" />
          </span>
          DataLens
        </Link>

        <nav aria-label="Primary" className="flex items-center gap-1 sm:gap-2">
          <a href="#features" className={`hidden md:inline-block ${TEXT_LINK}`}>
            Features
          </a>
          <a
            href="#how-it-works"
            className={`hidden md:inline-block ${TEXT_LINK}`}
          >
            How it works
          </a>
          <Link
            to="/dashboard"
            className={`hidden sm:inline-block ${TEXT_LINK}`}
          >
            Dashboard
          </Link>
          <Button to="/upload" size="sm">
            Get Started
          </Button>
        </nav>
      </div>
    </header>
  );
}
