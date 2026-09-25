import type { Metadata } from "next";
import Link from "next/link";

import { ThemeToggle } from "@/components/ThemeToggle";

export const metadata: Metadata = {
  title: { absolute: "Attenly · Class attendance your whole class keeps together" },
  description:
    "A free attendance tracker for school and college classes. Mark your own attendance and your friends', see your percentage against the 75% rule, and fix mistakes safely.",
};

/**
 * Public landing page. Server-rendered and static, so it is fast and readable
 * by search engines. Anyone already signed in is sent straight to /home by the
 * tiny inline script below (the Supabase session lives in localStorage, so the
 * server cannot see it).
 */
const SIGNED_IN_REDIRECT = `(function(){try{for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);if(k&&/^sb-.+-auth-token$/.test(k)){location.replace("/home");return}}}catch(e){}})();`;

const STEPS = [
  {
    title: "Create a group for your class",
    body: "Give it a name like “12th C” or “Physics batch”. You become its owner.",
  },
  {
    title: "Share the join code",
    body: "Classmates ask to join with the code. Nobody gets in until you approve them.",
  },
  {
    title: "Mark attendance together",
    body: "Anyone in the group can mark or fix anyone’s day, so a friend can fill in when you forget. Every change is saved in History.",
  },
];

const FEATURES = [
  {
    title: "Your percentage, always current",
    body: "See where you stand against your class’s target (75% by default), and how many classes you can still miss.",
  },
  {
    title: "Mistakes are easy to undo",
    body: "Every change is recorded with who made it. The owner can undo it with one tap.",
  },
  {
    title: "Your class’s own calendar",
    body: "The owner sets the weekly off and marks holidays and exams, so those days never count against anyone.",
  },
  {
    title: "Private to your group",
    body: "Only approved members can see a group. Students can lock their own attendance so only they can change it.",
  },
  {
    title: "Works like an app",
    body: "Add it to your home screen. It opens even without internet and tells you when changes can’t be saved.",
  },
  {
    title: "Free",
    body: "No ads, no tracking, and nothing to pay.",
  },
];

// A static preview of the calendar, drawn with the app's own status colours.
const PREVIEW: ("p" | "a" | "l" | "o")[] = [
  "p", "p", "a", "p", "p", "o", "o",
  "p", "p", "p", "l", "p", "o", "o",
  "p", "a", "p", "p", "p", "o", "o",
  "p", "p", "p", "p", "a", "o", "o",
];
const CELL: Record<(typeof PREVIEW)[number], string> = {
  p: "bg-emerald-500 text-white",
  a: "bg-rose-500 text-white",
  l: "bg-amber-400 text-amber-950",
  o: "border border-dashed border-line-strong bg-card-2 text-muted",
};
const CELL_LABEL = { p: "P", a: "A", l: "L", o: "" };

export default function LandingPage() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: SIGNED_IN_REDIRECT }} />

      <header className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-5 py-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5 font-bold tracking-tight">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary shadow-soft">
            <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"
              strokeLinejoin="round" className="h-5 w-5 text-primary-contrast" aria-hidden="true">
              <path d="M9.5 16.5 14 21.5 22.5 11" />
            </svg>
          </span>
          Attenly
        </Link>
        <nav aria-label="Main" className="flex items-center gap-2">
          <ThemeToggle />
          <Link
            href="/login"
            className="pressable hover-lift grid h-10 place-items-center rounded-xl border border-line bg-card px-4 text-sm font-semibold shadow-soft hover:border-line-strong"
          >
            Sign in
          </Link>
        </nav>
      </header>

      <main>
        <section className="mx-auto grid w-full max-w-5xl items-center gap-10 px-5 pb-16 pt-8 sm:px-6 md:grid-cols-[1.1fr_1fr] md:pt-16">
          <div>
            <h1 className="text-4xl font-bold leading-[1.1] tracking-tight sm:text-5xl">
              Class attendance your whole class keeps together
            </h1>
            <p className="mt-5 max-w-xl text-lg text-muted">
              Mark your own attendance and your friends’, see your percentage against the
              75% rule, and fix mistakes safely. Free, and it works on any phone.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href="/login"
                className="pressable hover-lift inline-flex min-h-12 items-center rounded-xl bg-primary px-6 font-semibold text-primary-contrast shadow-card hover:bg-primary-hover"
              >
                Get started free
              </Link>
              <a
                href="#how"
                className="pressable hover-lift inline-flex min-h-12 items-center rounded-xl border border-line bg-card px-6 font-semibold shadow-soft hover:border-line-strong"
              >
                How it works
              </a>
            </div>
          </div>

          <figure className="rounded-3xl border border-line bg-card p-5 shadow-card" aria-label="Example: one student's month">
            <figcaption className="flex items-baseline justify-between gap-3">
              <span className="font-semibold">Your month</span>
              <span className="rounded-full bg-emerald-500/12 px-2.5 py-0.5 text-sm font-semibold text-emerald-800 dark:text-emerald-300">
                84% · above 75%
              </span>
            </figcaption>
            <div className="mt-4 grid grid-cols-7 gap-1.5 text-center text-[11px] font-medium text-muted" aria-hidden="true">
              {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
                <span key={i}>{d}</span>
              ))}
              {PREVIEW.map((c, i) => (
                <span key={i} className={`grid aspect-square place-items-center rounded-lg text-xs font-bold ${CELL[c]}`}>
                  {CELL_LABEL[c]}
                </span>
              ))}
            </div>
            <p className="mt-4 text-sm text-muted">
              P present · A absent · L leave. Weekends here are the group’s weekly off.
            </p>
          </figure>
        </section>

        <section id="how" className="border-y border-line bg-card/60">
          <div className="mx-auto w-full max-w-5xl px-5 py-16 sm:px-6">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">How it works</h2>
            <ol className="mt-8 grid gap-4 md:grid-cols-3">
              {STEPS.map((s, i) => (
                <li key={s.title} className="rounded-2xl border border-line bg-card p-5 shadow-soft">
                  <span className="grid h-8 w-8 place-items-center rounded-lg bg-primary-soft text-sm font-bold text-primary">
                    {i + 1}
                  </span>
                  <h3 className="mt-4 font-semibold">{s.title}</h3>
                  <p className="mt-1.5 text-sm text-muted">{s.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="mx-auto w-full max-w-5xl px-5 py-16 sm:px-6">
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">What you get</h2>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <li key={f.title} className="rounded-2xl border border-line bg-card p-5 shadow-soft">
                <h3 className="font-semibold">{f.title}</h3>
                <p className="mt-1.5 text-sm text-muted">{f.body}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="mx-auto w-full max-w-5xl px-5 pb-20 sm:px-6">
          <div className="rounded-3xl bg-primary p-8 text-primary-contrast shadow-card sm:p-10">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Start your class’s group</h2>
            <p className="mt-2 max-w-xl opacity-90">
              Sign in with your email. You’ll get a 6-digit code, no password needed. Under 18?
              Ask a parent or guardian before you sign up.
            </p>
            <Link
              href="/login"
              className="pressable hover-lift mt-6 inline-flex min-h-12 items-center rounded-xl bg-card px-6 font-semibold text-foreground shadow-soft"
            >
              Get started free
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-sm text-muted sm:px-6">
          <p>
            Made by{" "}
            <a href="https://heysahil.xyz" className="font-medium text-foreground underline underline-offset-2">
              Sahil
            </a>
          </p>
          <Link href="/privacy" className="font-medium text-foreground underline underline-offset-2">
            Privacy
          </Link>
        </div>
      </footer>
    </>
  );
}
