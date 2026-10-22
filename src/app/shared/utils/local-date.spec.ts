import { todayLocalIsoDate } from './local-date';

describe('todayLocalIsoDate', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('zero-pads month and day', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 0, 5, 10, 0, 0));

    expect(todayLocalIsoDate()).toBe('2026-01-05');
  });

  it('keeps the local date late in the evening, when the UTC date is already tomorrow', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 9, 22, 23, 30, 0));

    expect(todayLocalIsoDate()).toBe('2026-10-22');
  });

  it('keeps the local date just after midnight', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 31, 0, 5, 0));

    expect(todayLocalIsoDate()).toBe('2026-12-31');
  });
});
