/**
 * The start of the current minute — the end of a live chart window.
 *
 * Read once per request by server code. Quantised to the minute so every
 * component in one render agrees on "now", and kept out of component bodies so
 * the render itself stays pure.
 */
export function currentMinute(): Date {
  return new Date(Math.floor(Date.now() / 60_000) * 60_000);
}
