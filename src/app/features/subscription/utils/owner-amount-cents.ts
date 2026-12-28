/** Absorbs binary floating-point noise when testing for an exact half cent. */
const HALF_CENT_TOLERANCE = 1e-7;

/**
 * Owner's part of a charge, in integer cents, rounded HALF_EVEN like the backend's wallet
 * balance (`amount * ownerRatio`, scale 2). `ownerRatio` is a 0..1 fraction.
 */
export function ownerAmountCents(amountCents: number, ownerRatio: number): number {
  const exact = amountCents * ownerRatio;
  const floor = Math.floor(exact);
  if (Math.abs(exact - floor - 0.5) > HALF_CENT_TOLERANCE) return Math.round(exact);
  return floor % 2 === 0 ? floor : floor + 1;
}
