// I, L, O, 0 and 1 are left out on purpose — people misread and mistype them.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/**
 * Join code. 6 chars × 31-letter alphabet ≈ 8.9×10^8 combinations.
 *
 * This code is not a secret credential — admin approval is the real gate.
 * All the code does is say which group the request should go to.
 */
export function generateJoinCode(length = 6): string {
  // Rejection sampling — 256 % 31 != 0, so plain modulo would make some
  // letters more likely and leave codes slightly easier to guess.
  const max = Math.floor(256 / ALPHABET.length) * ALPHABET.length;
  let out = "";
  while (out.length < length) {
    const bytes = crypto.getRandomValues(new Uint8Array(length));
    for (const b of bytes) {
      if (b < max && out.length < length) out += ALPHABET[b % ALPHABET.length];
    }
  }
  return out;
}

export function normalizeJoinCode(input: string): string {
  return input.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}
