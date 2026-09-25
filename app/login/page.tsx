"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { ThemeToggle } from "@/components/ThemeToggle";
import { supabaseBrowser } from "@/lib/supabase/client";

const field =
  "w-full rounded-xl border border-line bg-card-2 px-4 py-3.5 outline-none transition placeholder:text-muted/70 focus:border-primary";

export default function LoginPage() {
  const router = useRouter();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function sendCode(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);

    // emailRedirectTo is deliberately omitted — without it Supabase sends a
    // 6-digit OTP instead of a magic link.
    const { error } = await supabaseBrowser().auth.signInWithOtp({ email });

    setBusy(false);
    if (error) setError(error.message);
    else setStep("code");
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);

    const { error } = await supabaseBrowser().auth.verifyOtp({
      email,
      token: code.trim(),
      type: "email",
    });

    setBusy(false);
    if (error) setError(error.message);
    else router.push("/home");
  }

  return (
    <main className="relative grid min-h-dvh place-items-center px-5 py-10">
      <div className="absolute right-4 top-4 sm:right-6 sm:top-6">
        <ThemeToggle />
      </div>

      <div className="w-full max-w-sm">
        <div className="a-fade-up mb-6 text-center">
          <div className="a-pop mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-primary shadow-card">
            <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="3"
              strokeLinecap="round" strokeLinejoin="round"
              className="h-7 w-7 text-primary-contrast" aria-hidden="true">
              <path d="M9.5 16.5 14 21.5 22.5 11" />
            </svg>
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-tight">Attenly</h1>
          <p className="mt-1 text-sm text-muted">
            {step === "email"
              ? "Enter your email and we'll send a 6-digit code"
              : `Code sent to ${email}`}
          </p>
        </div>

        <div className="a-fade-up a-d2 rounded-3xl border border-line bg-card p-5 shadow-card">
          {step === "email" ? (
            <form onSubmit={sendCode} className="space-y-3">
              <input
                type="email"
                required
                autoFocus
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@email.com"
                className={field}
              />
              <button
                disabled={busy}
                className="pressable hover-lift w-full rounded-xl bg-primary py-3.5 font-semibold text-primary-contrast hover:bg-primary-hover disabled:opacity-50"
              >
                {busy ? "Sending…" : "Send code"}
              </button>
            </form>
          ) : (
            <form onSubmit={verify} className="space-y-3">
              <input
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                autoFocus
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="123456"
                className={`${field} text-center text-2xl tracking-[0.4em]`}
              />
              <button
                disabled={busy}
                className="pressable hover-lift w-full rounded-xl bg-primary py-3.5 font-semibold text-primary-contrast hover:bg-primary-hover disabled:opacity-50"
              >
                {busy ? "Checking…" : "Log in"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setStep("email");
                  setCode("");
                  setError(null);
                }}
                className="pressable-sm w-full py-2 text-sm text-muted hover:text-foreground"
              >
                Change email
              </button>
            </form>
          )}
        </div>

        {error && (
          <p className="a-fade-up mt-4 rounded-xl bg-rose-500/12 px-4 py-3 text-sm text-rose-700 dark:text-rose-400">
            {error}
          </p>
        )}

        <p className="mt-5 text-center text-xs leading-relaxed text-muted">
          By continuing you agree to how Attenly uses your data, explained in the{" "}
          <Link href="/privacy" className="font-medium text-foreground underline underline-offset-2">
            privacy notice
          </Link>
          . Under 18? Please ask a parent or guardian first.
        </p>
      </div>
    </main>
  );
}
