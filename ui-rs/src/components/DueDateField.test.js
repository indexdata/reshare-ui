import { validateDueDate } from './DueDateField';

describe('validateDueDate', () => {
  // local noon, so the browser's today is 2026-06-15 in any time zone
  beforeAll(() => jest.useFakeTimers({ now: new Date(2026, 5, 15, 12) }));
  afterAll(() => jest.useRealTimers());

  it.each([undefined, '', '2026-06-15', '2026-10-18', '2028-02-29'])('accepts %p', value => {
    expect(validateDueDate(value)).toBeUndefined();
  });

  it.each([
    'next week', '10/18/2026', '2026-10-1', '2026-02-30', '2027-02-29',
    '2026-13-18', '2026-01-32', '2026-00-10', '0000-00-00',
  ])('rejects malformed %p', value => {
    expect(validateDueDate(value).props.id).toBe('ui-rs.actions.dueDate.invalid');
  });

  it.each(['2026-06-14', '2025-12-31'])('rejects past %p', value => {
    expect(validateDueDate(value).props.id).toBe('ui-rs.actions.dueDate.past');
  });
});
