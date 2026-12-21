import { validateClosure } from './ClosureForm';

jest.mock('react-intl', () => ({
  FormattedMessage: ({ id }) => id,
}));

// Only the validator is tested; the form's components are not rendered.
jest.mock('react-final-form', () => ({ Field: () => null }));
jest.mock('@folio/stripes/components', () => ({}));

// validateClosure returns FormattedMessage elements; compare their ids.
const errorIds = errors => Object.fromEntries(Object.entries(errors).map(([field, el]) => [field, el.props.id]));

const PAST = 'ui-rsdir.closure.past';
const REVERSED = 'ui-rsdir.closure.endBeforeStart';

describe('validateClosure', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    // Local noon, so the browser's date is 2026-12-21 in any test time zone.
    jest.setSystemTime(new Date(2026, 11, 21, 12));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('for a new closure', () => {
    const validate = values => errorIds(validateClosure(values));

    it('accepts today and future dates', () => {
      expect(validate({ startDate: '2026-12-21', endDate: '2026-12-21' })).toEqual({});
      expect(validate({ startDate: '2026-12-22', endDate: '2027-01-05' })).toEqual({});
    });

    it('rejects a past start date', () => {
      expect(validate({ startDate: '2026-12-20', endDate: '2026-12-25' })).toEqual({ startDate: PAST });
    });

    it('rejects past start and end dates', () => {
      expect(validate({ startDate: '2020-01-05', endDate: '2020-01-10' })).toEqual({ startDate: PAST, endDate: PAST });
    });

    it('rejects an end date before the start date', () => {
      expect(validate({ startDate: '2026-12-25', endDate: '2026-12-22' })).toEqual({ endDate: REVERSED });
    });

    it('leaves missing dates to the required validators', () => {
      expect(validate({})).toEqual({});
    });
  });

  describe('for an existing closure', () => {
    const saved = { startDate: '2020-01-05', endDate: '2020-01-10' };
    const validate = values => errorIds(validateClosure(values, { saved }));

    it('accepts its saved past dates, so ongoing and past closures can be edited', () => {
      expect(validate(saved)).toEqual({});
      expect(validate({ ...saved, endDate: '2027-01-10' })).toEqual({});
    });

    it('rejects moving a date into the past', () => {
      expect(validate({ ...saved, startDate: '2020-01-06' })).toEqual({ startDate: PAST });
      expect(validate({ ...saved, endDate: '2026-12-20' })).toEqual({ endDate: PAST });
    });

    it('accepts moving a date to today or later', () => {
      expect(validate({ startDate: '2026-12-21', endDate: '2026-12-31' })).toEqual({});
    });

    it('still rejects an end date before the start date', () => {
      expect(validate({ ...saved, endDate: '2020-01-04' })).toEqual({ endDate: PAST });
      expect(validate({ startDate: '2027-01-10', endDate: '2027-01-05' })).toEqual({ endDate: REVERSED });
    });
  });
});
