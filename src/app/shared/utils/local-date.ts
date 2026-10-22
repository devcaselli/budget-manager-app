const PAD_WIDTH = 2;

function pad(value: number): string {
  return String(value).padStart(PAD_WIDTH, '0');
}

/**
 * Today's calendar date in the user's LOCAL timezone as `YYYY-MM-DD`.
 * `new Date().toISOString().slice(0, 10)` yields the UTC date instead, which is
 * already "tomorrow" for Brazilian users between 21:00 and 23:59.
 */
export function todayLocalIsoDate(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
