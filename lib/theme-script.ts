/**
 * Runs before first paint so a dark-theme user never sees a white flash.
 *
 * Light is the app default: we only go dark when the person has explicitly
 * chosen it, so the OS setting alone never overrides the app's own default.
 *
 * This lives in its own module because next.config.ts hashes it to build the
 * Content-Security-Policy. Keeping one copy means the hash can never drift out
 * of sync with the script and silently break the theme.
 */
export const THEME_INIT = `(function(){try{var t=localStorage.getItem("theme");if(t==="dark")document.documentElement.setAttribute("data-theme","dark")}catch(e){}})();`;
