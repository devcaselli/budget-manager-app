import { ownerAmountCents } from './owner-amount-cents';

describe('ownerAmountCents', () => {
  it.each([
    { cents: 6000, ratio: 0.5, expected: 3000 },
    { cents: 6000, ratio: 0, expected: 0 },
    { cents: 6000, ratio: 1, expected: 6000 },
    { cents: 1000, ratio: 0.3333333333, expected: 333 },
    { cents: 5, ratio: 0.5, expected: 2 },
    { cents: 7, ratio: 0.5, expected: 4 },
  ])('$cents cents at $ratio is $expected', ({ cents, ratio, expected }) => {
    expect(ownerAmountCents(cents, ratio)).toBe(expected);
  });
});
