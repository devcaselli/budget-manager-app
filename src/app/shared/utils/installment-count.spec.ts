import { countInstallments } from './installment-count';

describe('countInstallments', () => {
  it.each([
    { when: 'before the start', month: '2026-08', previous: 0, elapsed: 0, remaining: 10 },
    { when: 'the month before the start', month: '2026-09', previous: 0, elapsed: 0, remaining: 10 },
    { when: 'the first month', month: '2026-10', previous: 0, elapsed: 1, remaining: 9 },
    { when: 'across the year boundary', month: '2027-01', previous: 3, elapsed: 4, remaining: 6 },
    { when: 'the middle', month: '2027-03', previous: 5, elapsed: 6, remaining: 4 },
    { when: 'the last month', month: '2027-07', previous: 9, elapsed: 10, remaining: 0 },
    { when: 'the month after the end', month: '2027-08', previous: 10, elapsed: 10, remaining: 0 },
    { when: 'long after the end', month: '2029-01', previous: 10, elapsed: 10, remaining: 0 },
  ])('counts $when ($month)', ({ month, previous, elapsed, remaining }) => {
    expect(countInstallments('2026-10', 10, month)).toEqual({ previous, elapsed, remaining });
  });
});
