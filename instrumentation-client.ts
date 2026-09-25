/**
 * Next.js runs this file in the browser before React hydrates the page.
 *
 * Netlify's edge injects a "This site is hosted on Netlify…" HTML comment, on
 * its own line, into <head> for browser requests. React then finds nodes it did
 * not render (the comment, and the whitespace text node from its line break),
 * reports hydration error #418, and throws the server HTML away to re-render
 * the whole page on the client: a console error on every visit and a wasted
 * render on every phone.
 *
 * The App Router never puts comments or bare whitespace in <head>, so removing
 * both before hydration is safe.
 *
 * An inline <script> in the layout can't do this reliably: it sits after the
 * stylesheet link, so the browser holds it until the CSS has loaded, and
 * React's async chunks can hydrate first.
 */
const head = document.head;
for (let i = head.childNodes.length - 1; i >= 0; i--) {
  const node = head.childNodes[i];
  const stray =
    node.nodeType === Node.COMMENT_NODE ||
    (node.nodeType === Node.TEXT_NODE && !node.textContent?.trim());
  if (stray) head.removeChild(node);
}
