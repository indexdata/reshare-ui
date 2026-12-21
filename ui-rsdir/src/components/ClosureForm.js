import React from 'react';
import PropTypes from 'prop-types';
import { FormattedMessage } from 'react-intl';
import { Field } from 'react-final-form';
import {
  Col,
  Datepicker,
  Row,
  TextField,
} from '@folio/stripes/components';
import { required } from '../util/validators';

// Datepicker defaults to datetimes, but the API accepts date-only strings.
const DATE_STANDARD = 'YYYY-MM-DD';

// Today in the browser's time zone, as YYYY-MM-DD, which compares as a string.
const today = () => {
  const now = new Date();
  const pad = n => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

// A date may be in the past only if it is the closure's saved value, as the API
// requires: an ongoing closure can still be edited, but no date can be moved
// into the past. A new closure has no saved values.
const isNewPastDate = (value, savedValue) => !!value && value !== savedValue && value < today();

// The calendar passes each day as a moment.
const excludeNewPastDays = savedValue => day => isNewPastDate(day.format(DATE_STANDARD), savedValue);

const ClosureForm = ({ saved = {} }) => {
  return (
    <>
      <Row>
        <Col xs={12}>
          <Field
            name="reason"
            component={TextField}
            label={<FormattedMessage id="ui-rsdir.closure.reason" />}
            required
            validate={required}
          />
        </Col>
      </Row>
      <Row>
        <Col xs={6}>
          <Field
            name="startDate"
            component={Datepicker}
            backendDateStandard={DATE_STANDARD}
            label={<FormattedMessage id="ui-rsdir.closure.startDate" />}
            required
            validate={required}
            exclude={excludeNewPastDays(saved.startDate)}
            usePortal
          />
        </Col>
        <Col xs={6}>
          <Field
            name="endDate"
            component={Datepicker}
            backendDateStandard={DATE_STANDARD}
            label={<FormattedMessage id="ui-rsdir.closure.endDate" />}
            required
            validate={required}
            exclude={excludeNewPastDays(saved.endDate)}
            usePortal
          />
        </Col>
      </Row>
    </>
  );
};

ClosureForm.propTypes = {
  // The closure being edited; omitted when creating one.
  saved: PropTypes.shape({
    startDate: PropTypes.string,
    endDate: PropTypes.string,
  }),
};

// The API rejects these too; checking here reports them before submitting.
// Dates are YYYY-MM-DD strings, which compare as dates.
export const validateClosure = ({ startDate, endDate }, { saved = {} } = {}) => {
  const errors = {};
  const past = <FormattedMessage id="ui-rsdir.closure.past" />;

  if (isNewPastDate(startDate, saved.startDate)) errors.startDate = past;
  if (isNewPastDate(endDate, saved.endDate)) {
    errors.endDate = past;
  } else if (startDate && endDate && endDate < startDate) {
    errors.endDate = <FormattedMessage id="ui-rsdir.closure.endBeforeStart" />;
  }

  return errors;
};

export default ClosureForm;
