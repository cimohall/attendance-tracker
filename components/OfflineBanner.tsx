"use client";

import { useEffect, useState } from "react";

/**
 * The app shell is cached, so it opens without a network — which means the
 * page can look completely normal while nothing can actually be saved. This
 * says so, because a mark that silently fails to save is worse than one you
 * knew not to make.
 *
 * navigator.onLine only reports whether an interface is up, not whether the
 * internet is reachable, so this is a hint rather than a guarantee. It costs
 * nothing when wrong: writes still fail loudly on their own.
 */
export function OfflineBanner() {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  if (!offline) return null;

  return (
    <div
      role="status"
      className="a-fade-up fixed inset-x-3 bottom-3 z-50 mx-auto max-w-sm rounded-xl bg-amber-500 px-4 py-2.5 text-center text-sm font-medium text-white shadow-float"
    >
      You&apos;re offline — you can look around, but nothing will save
    </div>
  );
}
