import React, { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { Calendar, Clapperboard, Monitor, Moon, ShieldCheck, Sun } from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';

interface AuthGateProps {
  isDark: boolean;
  onToggleTheme: () => void;
  onOpenTvDisplay: () => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  isDark,
  onToggleTheme,
  onOpenTvDisplay,
}) => {
  const [signingIn, setSigningIn] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setErrorMsg(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to sign in with Google.';
      setErrorMsg(message);
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="flex items-center justify-between gap-8 px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <span className="font-display text-lg font-bold tracking-tight whitespace-nowrap shrink-0">
          FrameDesk
        </span>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onOpenTvDisplay}
            className="inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/80 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition-colors whitespace-nowrap shrink-0"
          >
            <Monitor className="w-4 h-4" />
            <span>Office TV Display</span>
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            <span>{isDark ? 'Light Mode' : 'Dark Mode'}</span>
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="max-w-4xl w-full grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 flex flex-col justify-between gap-8">
            <div className="space-y-4">
              <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
                Internal Studio &amp; Team Operations
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-balance">
                Studio bookings, office wall calendar, and edit deadlines in real time.
              </h1>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
                Reserve video studios, edit suites, and meeting rooms with automatic overlap
                detection, recurring production schedules, and role-based task delegation.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-6 border-t border-slate-200 dark:border-slate-800">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Clapperboard className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <span>Conflict-Free Studio Booking</span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  All authenticated crew and editors can schedule single or recurring room
                  reservations with instant overlap checks.
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Monitor className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <span>Office Lobby TV Display</span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Full-screen dashboard display with live room occupancy, countdowns, and pre-shoot
                  alerts.
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <ShieldCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <span>Role-Based Leadership Controls</span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Director, HR, and Coordinators assign editing deadlines, manage team roles, and
                  configure studio rooms.
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Calendar className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <span>Mentions &amp; Live Alerts</span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Tag teammates with @mentions in shoot briefs or tasks to trigger instant workspace
                  notifications.
                </p>
              </div>
            </div>
          </section>

          <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 flex flex-col justify-center gap-6">
            <div className="space-y-2">
              <h2 className="font-display text-xl font-semibold">Sign in to Workspace</h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Authenticate with your Google workspace account to view live studio availability and
                assigned deadlines.
              </p>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/50 text-xs text-rose-700 dark:text-rose-300">
                {errorMsg}
              </div>
            )}

            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={signingIn}
              className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-3 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              <span>{signingIn ? 'Signing in...' : 'Continue with Google'}</span>
            </button>

            <button
              type="button"
              onClick={onOpenTvDisplay}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-800 dark:text-slate-100 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
            >
              <Monitor className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <span>Open Office TV Display (No Sign-In)</span>
            </button>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 space-y-1">
              <p>Authorized roles: Director / Boss · HR · Coordinator · Video Editor · Crew</p>
              <p>Real-time sync powered by Firestore security rules.</p>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
};
