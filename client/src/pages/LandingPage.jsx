import { Sparkles, Upload } from "lucide-react";
import Button from "../components/ui/Button";
import Card from "../components/ui/Card";
import LandingNav from "../components/landing/LandingNav";
import HeroIllustration from "../components/landing/HeroIllustration";
import { FEATURES, STEPS } from "../components/landing/landingContent";

// Route: / . The landing page sits OUTSIDE the dashboard shell (no sidebar, no API status).
export default function LandingPage() {
  return (
    <div className="min-h-screen bg-app-bg">
      <LandingNav />

      <main>
        {/* Hero */}
        <section
          aria-labelledby="hero-heading"
          className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-12 sm:px-6 lg:grid-cols-2 lg:py-20"
        >
          <div>
            <p className="mb-4 inline-flex items-center gap-2 rounded-full bg-primary-soft px-3 py-1 text-xs font-medium text-primary">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              AI-Powered Data Intelligence
            </p>
            <h1
              id="hero-heading"
              className="text-4xl font-bold tracking-tight sm:text-5xl"
            >
              Turn Raw Data Into{" "}
              <span className="text-primary">Clear Insights.</span>
            </h1>
            <p className="mt-4 max-w-lg text-base text-muted">
              Upload a CSV or Excel file and DataLens analyses it, charts it and
              answers your questions about it. No formulas or code required.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button to="/upload" icon={Upload}>
                Upload Dataset
              </Button>
              <Button href="#features" variant="secondary">
                Explore Features
              </Button>
            </div>
          </div>
          <HeroIllustration />
        </section>

        {/* Features */}
        <section
          id="features"
          aria-labelledby="features-heading"
          className="scroll-mt-20 border-t border-line bg-surface/60"
        >
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:py-16">
            <h2
              id="features-heading"
              className="text-center text-2xl font-semibold"
            >
              Powerful Features for Smarter Analysis
            </h2>
            <p className="mt-2 text-center text-sm text-muted">
              Everything you need to explore, understand and report on your
              data.
            </p>
            <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {FEATURES.map(({ icon: Icon, title, description }) => (
                <li key={title}>
                  <Card as="div" className="h-full">
                    <div className="mb-4 grid h-10 w-10 place-items-center rounded-lg bg-primary-soft text-primary">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <h3 className="font-semibold">{title}</h3>
                    <p className="mt-1 text-sm text-muted">{description}</p>
                  </Card>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* How it works */}
        <section
          id="how-it-works"
          aria-labelledby="how-heading"
          className="scroll-mt-20"
        >
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:py-16">
            <div className="grid items-center gap-8 rounded-card bg-primary-soft p-6 sm:p-8 lg:grid-cols-[1fr_2fr]">
              <div>
                <h2 id="how-heading" className="text-2xl font-semibold">
                  How It Works
                </h2>
                <p className="mt-2 text-sm text-ink/70">
                  Go from data to insights in three simple steps.
                </p>
                <Button to="/upload" className="mt-5">
                  Get Started
                </Button>
              </div>
              <ol className="grid gap-6 sm:grid-cols-3">
                {STEPS.map(({ icon: Icon, title, description }, index) => (
                  <li
                    key={title}
                    className="flex flex-col items-center text-center"
                  >
                    <span className="mb-3 grid h-7 w-7 place-items-center rounded-full bg-primary text-xs font-semibold text-white">
                      {index + 1}
                    </span>
                    <Icon
                      className="mb-2 h-6 w-6 text-primary"
                      aria-hidden="true"
                    />
                    <h3 className="text-sm font-semibold">{title}</h3>
                    <p className="mt-1 text-sm text-ink/70">{description}</p>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line py-6 text-center text-sm text-muted">
        DataLens – AI-Powered Data Intelligence Platform
      </footer>
    </div>
  );
}
