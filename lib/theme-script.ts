/**
 * Runs before first paint so a dark-theme user never sees a white flash.
 *
 * Light is the app default: we only go dark when the person has explicitly
 * chosen it, so the OS setting alone never overrides the app's own default.
 *
 * Inline scripts are allowed by the CSP in next.config.ts ('unsafe-inline'; see
 * the note there for why a hash-only policy does not work with the App Router).
 */
export const THEME_INIT = `(function(){try{var t=localStorage.getItem("theme");if(t==="dark")document.documentElement.setAttribute("data-theme","dark")}catch(e){}})();`;
