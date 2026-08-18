// @ts-check
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";

import { serwist } from "@serwist/next/config";

/**
 * Configurator mode, not the classic Next plugin.
 *
 * The classic plugin hooks into webpack, and Next 16 builds with Turbopack by
 * default — the two cannot both be in charge, and the build fails outright.
 * This mode builds the worker as a separate step after `next build`, which is
 * bundler-agnostic and has the side benefit of seeing the prerendered routes.
 */
const revision =
  spawnSync("git", ["rev-parse", "HEAD"], { encoding: "utf-8" }).stdout?.trim() ||
  randomUUID();

export default serwist({
  swSrc: "app/sw.ts",
  swDest: "public/sw.js",
  // The revision changes every commit, so a deploy never leaves a browser
  // holding yesterday's shell.
  additionalPrecacheEntries: [{ url: "/", revision }],
});
