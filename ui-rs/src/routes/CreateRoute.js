import React, { useContext, useRef } from 'react';
import omit from 'lodash/omit';
import { Form } from 'react-final-form';
import { useMutation, useQueryClient } from 'react-query';
import { useHistory, useLocation } from 'react-router-dom';
import { CalloutContext } from '@folio/stripes/core';
import { useCloseDirect, useOkapiKy } from '@projectreshare/stripes-reshare';
import PatronRequestForm from '#/components/PatronRequestForm';
import PatronRequestFormPane from '#/components/PatronRequestForm/PatronRequestFormPane';
import submissionError from '#/components/PatronRequestForm/submissionError';
import useOptions from '#/components/PatronRequestForm/useOptions';
import useStaffRequester from '#/components/PatronRequestForm/useStaffRequester';
import { formToBroker } from '#/components/PatronRequestForm/formMapping';

const CreateRoute = ({ match }) => {
  const history = useHistory();
  const routerLocation = useLocation();
  const callout = useContext(CalloutContext);
  const queryClient = useQueryClient();
  const okapiKy = useOkapiKy();
  const close = useCloseDirect();
  const { options, isSuccess: optionsLoaded } = useOptions();
  const staff = useStaffRequester({ enabled: options.staffRequester });

  const creator = useMutation({
    mutationFn: (newRecord) => okapiKy
      .post('broker/patron_requests', { json: newRecord }),
    onSuccess: async (res) => {
      const created = await res.json();
      await queryClient.invalidateQueries('broker/patron_requests');

      if (created?.id) {
        // Creation may start at requests/create or requests/create/:prefillId. Either way,
        // replace it with the new request's route and keep any list/aside query parameters.
        const requestsPath = routerLocation.pathname.replace(/\/create(?:\/[^/]+)?$/, '');
        history.replace(`${requestsPath}/${created.id}${routerLocation.search}`);
      } else {
        // Fall back to the request list if the server did not return an id.
        close();
      }
    },
  });

  const prefillId = match.params?.prefillId;
  const onlyLocation = options.locations?.length === 1 ? options.locations[0].value : undefined;
  // Fix initialValues when the form first opens, waiting for the staff name so
  // it is in them. Never change or unmount afterwards: a reinitialize keeps only
  // dirty registered fields, so it would drop catalog prefill values that have no
  // field (such as seriesTitle or undisplayed identifiers), and an unmount would
  // drop the whole draft. A later Directory refresh (say, one that switches
  // Staff mode or the pickup locations) therefore leaves the open draft alone.
  const initialValues = useRef(null);
  if (!initialValues.current && optionsLoaded && staff.isSettled) {
    const { givenName, surname } = staff;
    initialValues.current = {
      serviceInfo: { serviceType: 'Loan' },
      ...(prefillId && { bibliographicInfo: { supplierUniqueRecordId: prefillId } }),
      ...(onlyLocation && { requesterPickupLocationId: onlyLocation }),
      ...((givenName || surname) && { patronInfo: { givenName, surname } }),
    };
  }
  if (!initialValues.current) return null;

  // Under an NCIP lookup the name and email fields are hidden but keep their
  // values, e.g. a name entered before a directory refresh switched the lookup
  // on; never send what the operator cannot see.
  const visibleValues = values => (!options.patronLookup ? values : {
    ...omit(values, 'patronEmail'),
    ...(values.patronInfo && { patronInfo: omit(values.patronInfo, ['givenName', 'surname']) }),
  });

  const submit = async submittedRecord => {
    const newRecord = formToBroker(visibleValues(submittedRecord), { tiers: options.tiers });
    try {
      await creator.mutateAsync(newRecord);
      return undefined;
    } catch (err) {
      return submissionError(callout, 'ui-rs.create.error', err);
    }
  };

  return (
    <Form onSubmit={submit} initialValues={initialValues.current}>
      {({ pristine }) => (
        <PatronRequestFormPane titleId="ui-rs.createPatronRequest" submitDisabled={pristine} onClose={close}>
          <PatronRequestForm selectOptions={options} prefillId={prefillId} requireTier />
        </PatronRequestFormPane>
      )}
    </Form>
  );
};

export default CreateRoute;
