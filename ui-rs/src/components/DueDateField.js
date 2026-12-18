import React from 'react';
import { Field } from 'react-final-form';
import { FormattedMessage } from 'react-intl';
import { AppValidatedDatepicker } from '@folio/stripes/components';

// Today in the browser's time zone, as YYYY-MM-DD, which compares as a string.
const today = () => {
  const now = new Date();
  const pad = n => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

export const validateDueDate = value => {
  if (!value) return undefined;
  // Round-trip through Date so JS-normalized dates (February 30) fail too.
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00Z`) : null;
  const valid = date && !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  if (!valid) return <FormattedMessage id="ui-rs.actions.dueDate.invalid" />;
  if (value < today()) return <FormattedMessage id="ui-rs.actions.dueDate.past" />;
  return undefined;
};

// The calendar passes each day as a moment.
const isPastDay = day => day.format('YYYY-MM-DD') < today();

// YYYY-MM-DD is interpreted as the end of the supplier's day by the broker.
// The default Datepicker turns invalid input into '', which compactParams would
// drop, so a typo would submit as an omitted date. AppValidatedDatepicker passes
// the text through to Final Form instead, where validateDueDate reports it.
const DueDateField = ({ label, help }) => (
  <>
    <Field
      name="dueDate"
      label={label}
      component={AppValidatedDatepicker}
      backendDateStandard="YYYY-MM-DD"
      validate={validateDueDate}
      exclude={isPastDay}
      usePortal
    />
    {help}
  </>
);

export default DueDateField;
