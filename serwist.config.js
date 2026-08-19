// @ts-check
import { serwist } from "@serwist/next/config";

/**
 * Configurator mode, not the classic Next plugin.
 *
 * The classic plugin hooks into webpack, and Next 16 builds with Turbopack by
 * default — the two cannot both be in charge, and the build fails outright.
 * This mode builds the worker as a separate step after `next build`, which is
 * bundler-agnostic and has the side benefit of seeing the prerendered routes.
 *
 * No `additionalPrecacheEntries` here, and specifically not one for "/".
 *
 * Adding `{ url: "/", revision: <git sha> }` looked like cheap insurance
 * against a browser holding yesterday's shell. It was not: "/" is a
 * prerendered route, so Serwist already precaches it with a hash of its own
 * content. Two entries for one URL carrying different revisions makes Workbox
 * throw `add-to-cache-list-conflicting-entries` while the worker is being
 * evaluated, so the worker never installs at all — which showed up as the
 * offline banner never clearing and push notifications never activating.
 *
 * Serwist's own revision is a content hash, so it already changes whenever the
 * shell changes. There was nothing to add.
 */
export default serwist({
  swSrc: "app/sw.ts",
  swDest: "public/sw.js",
});
