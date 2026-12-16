import React from 'react';
import { Route } from 'react-router-dom';
import { createMemoryHistory } from 'history';
import { fireEvent, screen, waitFor } from '@folio/jest-config-stripes/testing-library/react';

import { renderWithRs, settleQueries } from '@projectreshare/stripes-reshare/testing/renderWithRs';
import { makeOkapiKyMock } from '@projectreshare/stripes-reshare/testing/okapiKyMock';
import { quietQueryLog } from '@projectreshare/stripes-reshare/testing/quietQueryLog';
import CreateRoute from './CreateRoute';

const mockOkapi = makeOkapiKyMock();

jest.mock('@folio/stripes-components/lib/Icon', () => require('@projectreshare/stripes-reshare/testing/iconMock').default);
jest.mock('@folio/stripes-components/lib/TextArea', () => require('#/test/textAreaMock').default);

jest.mock('@folio/stripes/core', () => require('#/test/stripesCore').makeStripesCoreMock(() => mockOkapi));

// CalloutContext is consumed by the route + stripes-reshare hooks; on the happy
// path sendCallout is never called, but provide it so an unexpected error path
// surfaces via a spy rather than crashing on `callout.sendCallout` of null.
const { CalloutContext } = require('@folio/stripes/core');

const sendCallout = jest.fn();

// The institution is not offered unless explicitly flagged as a pickup location.
const copyrightTypes = [
  { code: 'AU-GenBus', defaultDesc: 'General Business (Australia)' },
  { code: 'US-CCG', defaultDesc: 'CCG (US)' },
];
const institution = {
  id: 'inst-1', name: 'Our Library', type: 'Institution', illConfig: { availableCopyrightTypes: copyrightTypes },
};
const westBranch = { id: 'branch-w', name: 'West Branch', type: 'Branch', parent: 'inst-1', illConfig: { isPickupLocation: true } };
const eastBranch = { id: 'branch-e', name: 'East Branch', type: 'Branch', parent: 'inst-1', illConfig: { isPickupLocation: true } };
const ownedEntries = { items: [institution, westBranch, eastBranch] };
// An LMS address is what turns on the broker's NCIP patron lookup.
const lookupEntries = { items: [{ ...institution, lmsConfig: { address: 'https://lms.example/ncip' } }, westBranch, eastBranch] };

// Not in cost order, so we can assert that behaviour.
const tiers = [
  { id: 't-exp-loan', name: 'Express loan', type: 'loan', level: 'express', cost: 15 },
  { id: 't-std-loan', name: 'Standard loan', type: 'loan', level: 'standard', cost: 0 },
  { id: 't-std-copy', name: 'Standard copy', type: 'copy', level: 'standard', cost: 5 },
];
const tieredEntries = { items: [{ ...institution, tiers }, westBranch, eastBranch] };
const tierMessages = { 'ui-rs.information.tierOption': '{name} ({cost})' };

// Stands in for the directory's OpenAPI spec, the source of default copyright types.
const directorySpec = { components: { schemas: { IllConfig: { properties: { availableCopyrightTypes: {
  'x-default-data': { 'UK-FairDealing': 'Fair Dealing (UK)', 'US-CCL': 'CCL (US code)' },
} } } } } };

const catalog = {
  '101': {
    bibliographicInfo: {
      supplierUniqueRecordId: 'cat-101',
      title: 'First Record',
      subtitle: 'A Subtitle',
      author: 'First Author',
      bibliographicItemId: [{ bibliographicItemIdentifier: '9780000000101', bibliographicItemIdentifierCode: { '#text': 'ISBN' } }],
    },
    publicationInfo: { publicationType: { '#text': 'book' }, publisher: 'First Press' },
  },
  // Values the form has no field for, which only the draft's own state carries.
  '303': {
    bibliographicInfo: {
      title: 'Third Record',
      seriesTitle: 'Third Series',
      bibliographicItemId: [{ bibliographicItemIdentifier: '2001012345', bibliographicItemIdentifierCode: { '#text': 'LCCN' } }],
    },
  },
  '202': { bibliographicInfo: { title: 'Second Record', author: 'Second Author' } },
};
const prefillFromCatalog = url => {
  const record = catalog[new URL(url, 'http://okapi').searchParams.get('identifier')];
  if (!record) throw new Error('catalog record not found');
  return record;
};

// The logged-in staff member as mod-users returns them, found by the session username.
const staffUsers = { users: [{ id: 'staff-user-1', username: 'staff.member', personal: { firstName: 'Grace', lastName: 'Hopper' } }] };
const staffEntries = (lmsConfig) => ({ items: [
  { ...institution, illConfig: { ...institution.illConfig, requesterSource: 'Staff' }, ...(lmsConfig && { lmsConfig }) },
  westBranch,
  eastBranch,
] });

const renderCreate = ({ owned = ownedEntries, spec = directorySpec, users = staffUsers, ...options } = {}) => {
  mockOkapi.setResponses({
    'directory/entries/owned': owned,
    'directory/openapi.json': spec,
    'broker/patron_requests/prefill': prefillFromCatalog,
    users,
  });
  return renderWithRs(
    <CalloutContext.Provider value={{ sendCallout }}>
      <Route path="/requests/create/:prefillId?" component={CreateRoute} />
    </CalloutContext.Provider>,
    { initialEntries: ['/requests/create'], ...options }
  );
};

// Fields are addressed by their Final Form names because the submitted payload
// shape is what this test protects. A single fireEvent.change drives final-form's
// onChange in one act()-wrapped update; userEvent.type fires per-keystroke and
// floods the run with final-form's post-event subscription notifications.
const fieldByName = (name) => Array.from(document.querySelectorAll('[name]'))
  .find(el => el.getAttribute('name') === name);

const setField = (name, value) => fireEvent.change(
  fieldByName(name), { target: { value } }
);

// The route renders nothing until its select options have settled.
const formRendered = () => waitFor(() => expect(fieldByName('bibliographicInfo.title')).toBeTruthy());

const optionLabels = (name) => Array.from(fieldByName(name).querySelectorAll('option'))
  .map(option => option.textContent)
  .filter(label => label.trim());

const chooseServiceType = (value) => fireEvent.click(
  document.querySelector(`input[name="serviceInfo.serviceType"][value="${value}"]`)
);

// Fills every field validation requires, except the pickup location a loan needs
// (serviceType defaults to Loan).
const fillRequiredFields = () => {
  setField('patronInfo.givenName', 'Ada');
  setField('patronInfo.surname', 'Lovelace');
  setField('bibliographicInfo.title', 'Test Title');
  setField('bibliographicInfo.author', 'Some Author');
};

describe('CreateRoute', () => {
  quietQueryLog(/^(Boom|Forbidden|catalog record not found)$/);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('transforms the filled form into the broker create payload and POSTs it', async () => {
    const history = createMemoryHistory({ initialEntries: ['/requests/create?foo=bar'] });
    renderCreate({ history });
    await formRendered();

    // Submit is disabled while pristine; fill the required fields plus an ISBN
    // to exercise the identifier transform.
    fillRequiredFields();
    setField('patronEmail', 'ada@example.org');
    setField('identifiers.ISBN', '9781234567890');
    setField('internalNote', 'Staff only note');
    setField('requesterPickupLocationId', 'branch-e');

    fireEvent.click(document.querySelector('button[type="submit"]'));

    await waitFor(() => expect(mockOkapi.post).toHaveBeenCalledTimes(1));
    // On success the route navigates to the new request and preserves the query
    // string; wait for the form to unmount so async post-submit updates settle.
    await waitFor(() => expect(document.querySelector('button[type="submit"]')).toBeNull());
    expect(history.location).toMatchObject({
      pathname: '/requests/new-1',
      search: '?foo=bar',
    });

    const [path, opts] = mockOkapi.post.mock.calls[0];
    expect(path).toBe('broker/patron_requests');

    const { illRequest } = opts.json;
    // Typed title flows through verbatim; serviceType keeps its Loan default.
    expect(illRequest.bibliographicInfo.title).toBe('Test Title');
    expect(illRequest.serviceInfo.serviceType).toBe('Loan');
    // Without tiers there is no field for a level or cost, and none is invented.
    expect(fieldByName('tier')).toBeUndefined();
    expect(illRequest.serviceInfo).not.toHaveProperty('serviceLevel');
    expect(illRequest).not.toHaveProperty('billingInfo');
    // The flat ISBN field maps into the ISO-18626 identifier array (our transform).
    expect(illRequest.bibliographicInfo.bibliographicItemId[0].bibliographicItemIdentifier)
      .toBe('9781234567890');
    expect(illRequest.bibliographicInfo.bibliographicItemId[0].bibliographicItemIdentifierCode)
      .toEqual({ '#text': 'ISBN' });

    // internalNote is hoisted to the top level, not buried in illRequest.
    expect(opts.json.internalNote).toBe('Staff only note');
    expect(illRequest.internalNote).toBeUndefined();

    // The email field becomes the patron's Email-typed ISO address.
    expect(illRequest.patronInfo.address).toEqual([{
      electronicAddress: { electronicAddressType: { '#text': 'Email' }, electronicAddressData: 'ada@example.org' },
    }]);

    // So is the pickup location, as the directory entry id.
    expect(opts.json.requesterPickupLocationId).toBe('branch-e');
    expect(illRequest.requesterPickupLocationId).toBeUndefined();

    // No error callout on the happy path.
    expect(sendCallout).not.toHaveBeenCalled();
  });

  it('asks for the patron by name by default, with the id and email optional', async () => {
    renderCreate();
    await formRendered();

    expect(fieldByName('patronInfo.givenName')).toBeRequired();
    expect(fieldByName('patronInfo.surname')).toBeRequired();
    expect(fieldByName('patronEmail')).not.toBeRequired();
    expect(fieldByName('patronInfo.patronId')).not.toBeRequired();

    fillRequiredFields();
    setField('requesterPickupLocationId', 'branch-e');
    fireEvent.click(document.querySelector('button[type="submit"]'));
    await waitFor(() => expect(mockOkapi.post).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(document.querySelector('button[type="submit"]')).toBeNull());
    expect(mockOkapi.post.mock.calls[0][1].json.illRequest.patronInfo).toEqual({ givenName: 'Ada', surname: 'Lovelace' });
  });

  it('asks only for a required patron id under an NCIP lookup', async () => {
    renderCreate({ owned: lookupEntries });
    await formRendered();

    expect(fieldByName('patronInfo.givenName')).toBeUndefined();
    expect(fieldByName('patronInfo.surname')).toBeUndefined();
    expect(fieldByName('patronEmail')).toBeUndefined();

    setField('bibliographicInfo.title', 'Test Title');
    setField('bibliographicInfo.author', 'Some Author');
    setField('requesterPickupLocationId', 'branch-e');
    fireEvent.click(document.querySelector('button[type="submit"]'));
    await waitFor(() => expect(fieldByName('patronInfo.patronId')).toHaveAttribute('aria-invalid', 'true'));
    expect(mockOkapi.post).not.toHaveBeenCalled();

    setField('patronInfo.patronId', 'p1');
    fireEvent.click(document.querySelector('button[type="submit"]'));
    await waitFor(() => expect(mockOkapi.post).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(document.querySelector('button[type="submit"]')).toBeNull());
    expect(mockOkapi.post.mock.calls[0][1].json.illRequest.patronInfo).toEqual({ patronId: 'p1' });
  });

  it('asks for the patron by name when the LMS has user lookup switched off', async () => {
    const lookupOff = { ...institution, lmsConfig: { address: 'https://lms.example/ncip', lookupUserEnabled: false } };
    renderCreate({ owned: { items: [lookupOff, westBranch] } });
    await formRendered();

    expect(fieldByName('patronInfo.givenName')).toBeDefined();
  });

  describe('staff requester', () => {
    const submitLoan = async () => {
      setField('bibliographicInfo.title', 'Test Title');
      setField('bibliographicInfo.author', 'Some Author');
      setField('requesterPickupLocationId', 'branch-e');
      fireEvent.click(document.querySelector('button[type="submit"]'));
      await waitFor(() => expect(mockOkapi.post).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(document.querySelector('button[type="submit"]')).toBeNull());
      return mockOkapi.post.mock.calls[0][1].json.illRequest;
    };

    it('fills the name from mod-users by login name and needs no patron id', async () => {
      renderCreate({ owned: staffEntries() });
      await formRendered();

      expect(mockOkapi.calledUrls()).toContain(`users?${new URLSearchParams({ query: 'username=="staff.member"', limit: '1' })}`);
      expect(fieldByName('patronInfo.givenName')).toHaveValue('Grace');
      expect(fieldByName('patronInfo.surname')).toHaveValue('Hopper');
      expect(fieldByName('patronInfo.patronId')).not.toBeRequired();

      expect((await submitLoan()).patronInfo).toEqual({ givenName: 'Grace', surname: 'Hopper' });
    });

    // Staff mode is for requesters without an NCIP patron lookup; under one the
    // broker cannot validate a request without a patron.
    it('still requires a patron id under an NCIP lookup, without looking the user up', async () => {
      renderCreate({ owned: staffEntries({ address: 'https://lms.example/ncip' }) });
      await formRendered();

      expect(fieldByName('patronInfo.patronId')).toBeRequired();
      expect(fieldByName('patronInfo.givenName')).toBeUndefined();
      expect(mockOkapi.calledUrls().filter(url => url.startsWith('users'))).toEqual([]);
    });

    it.each([
      ['the user is not found', { users: [] }],
      ['the lookup fails', () => { throw new Error('Forbidden'); }],
    ])('leaves the name for staff to type when %s', async (_description, users) => {
      renderCreate({ owned: staffEntries(), users });
      await formRendered();

      expect(fieldByName('patronInfo.givenName')).toHaveValue('');
      expect(fieldByName('patronInfo.givenName')).toBeRequired();
    });

    // A lookup that unsettles again after the form opened must not unmount it.
    it('keeps a draft typed after a failed lookup when the lookup runs again', async () => {
      const { queryClient } = renderCreate({ owned: staffEntries(), users: () => { throw new Error('Forbidden'); } });
      await formRendered();
      setField('patronInfo.givenName', 'Typed');
      setField('bibliographicInfo.title', 'Draft Title');

      // Hold the refetch open so the form renders while the lookup is loading again.
      let answer;
      const pending = new Promise(resolve => { answer = resolve; });
      mockOkapi.setResponses({ 'directory/entries/owned': staffEntries(), 'directory/openapi.json': directorySpec, users: () => pending });
      const refetched = queryClient.refetchQueries(['users']);
      await waitFor(() => expect(queryClient.isFetching()).toBeGreaterThan(0));
      expect(fieldByName('bibliographicInfo.title')).toHaveValue('Draft Title');
      answer(staffUsers);
      await refetched;
      await settleQueries(queryClient);

      expect(fieldByName('patronInfo.givenName')).toHaveValue('Typed');
      expect(fieldByName('bibliographicInfo.title')).toHaveValue('Draft Title');
    });

    it('keeps a draft when a directory refresh switches on Staff mode', async () => {
      const { queryClient } = renderCreate();
      await formRendered();
      setField('patronInfo.givenName', 'Ada');
      setField('bibliographicInfo.title', 'Draft Title');

      mockOkapi.setResponses({ 'directory/entries/owned': staffEntries(), 'directory/openapi.json': directorySpec, users: staffUsers });
      await queryClient.refetchQueries(['directory/entries/owned']);
      await waitFor(() => expect(mockOkapi.calledUrls().some(url => url.startsWith('users'))).toBe(true));
      await settleQueries(queryClient);

      expect(fieldByName('patronInfo.givenName')).toHaveValue('Ada');
      expect(fieldByName('bibliographicInfo.title')).toHaveValue('Draft Title');
    });

    // The Directory switches the institution back to Patron while a draft is open.
    const switchToPatron = async (queryClient, owned) => {
      mockOkapi.setResponses({ 'directory/entries/owned': owned, 'directory/openapi.json': directorySpec, users: staffUsers });
      await queryClient.refetchQueries(['directory/entries/owned']);
      await settleQueries(queryClient);
    };

    it.each([
      ['untouched', () => {}],
      ['edited by staff', () => {
        setField('patronInfo.givenName', 'Edited');
        setField('patronEmail', 'staff@example.org');
      }],
    ])('sends no hidden %s staff name after a switch to Patron under an NCIP lookup', async (_description, edit) => {
      const { queryClient } = renderCreate({ owned: staffEntries() });
      await formRendered();
      expect(fieldByName('patronInfo.givenName')).toHaveValue('Grace');
      edit();

      await switchToPatron(queryClient, lookupEntries);
      await waitFor(() => expect(fieldByName('patronInfo.givenName')).toBeUndefined());
      expect(fieldByName('patronInfo.patronId')).toBeRequired();

      setField('patronInfo.patronId', 'p1');
      expect((await submitLoan()).patronInfo).toEqual({ patronId: 'p1' });
    });

    // Nothing reinitializes the form here, so only the submit keeps the hidden name out.
    it('sends no hidden patron name typed before an NCIP lookup was switched on', async () => {
      const { queryClient } = renderCreate();
      await formRendered();
      setField('patronInfo.givenName', 'Ada');
      setField('patronInfo.surname', 'Lovelace');
      setField('patronEmail', 'ada@example.org');

      await switchToPatron(queryClient, lookupEntries);
      await waitFor(() => expect(fieldByName('patronInfo.givenName')).toBeUndefined());

      setField('patronInfo.patronId', 'p1');
      expect((await submitLoan()).patronInfo).toEqual({ patronId: 'p1' });
    });

    // An open draft keeps its starting values; the name stays visible to correct.
    it('keeps the staff name visible and editable after a switch to Patron without a lookup', async () => {
      const { queryClient } = renderCreate({ owned: staffEntries() });
      await formRendered();
      setField('patronInfo.surname', 'Typed');

      await switchToPatron(queryClient, ownedEntries);
      expect(fieldByName('patronInfo.givenName')).toHaveValue('Grace');
      expect(fieldByName('patronInfo.surname')).toHaveValue('Typed');
    });

    it('does not look the user up for a patron requester', async () => {
      renderCreate();
      await formRendered();
      expect(mockOkapi.calledUrls().filter(url => url.startsWith('users'))).toEqual([]);
    });
  });

  it('surfaces an HTTP failure as an error callout and keeps the form mounted', async () => {
    // The POST rejects (e.g. broker validation / 5xx). The rejection must be
    // caught in submit so it becomes a callout rather than an unhandled
    // rejection that unmounts the form into the error boundary.
    mockOkapi.post.mockRejectedValueOnce(new Error('Boom'));

    renderCreate();
    await formRendered();

    fillRequiredFields();
    setField('requesterPickupLocationId', 'branch-e');
    fireEvent.click(document.querySelector('button[type="submit"]'));

    await waitFor(() => expect(mockOkapi.post).toHaveBeenCalledTimes(1));

    // The failure is reported via an error callout...
    await waitFor(() => expect(sendCallout).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'error' })
    ));
    // ...and the form stays mounted (close() never ran, boundary not tripped).
    expect(document.querySelector('button[type="submit"]')).not.toBeNull();
  });

  it('offers flagged owned entries as pickup locations, by name', async () => {
    renderCreate();
    await formRendered();

    expect(mockOkapi.calledUrls()).toContain('directory/entries/owned?limit=1000');
    expect(optionLabels('requesterPickupLocationId')).toEqual(['East Branch', 'West Branch']);
    expect(fieldByName('requesterPickupLocationId').value).toBe('');
  });

  it('offers flagged institutions and branches without LMS codes, excluding unflagged entries', async () => {
    renderCreate({ owned: { items: [
      { ...institution, illConfig: { isPickupLocation: true } },
      eastBranch,
      { ...westBranch, illConfig: { isPickupLocation: false } },
      { id: 'unflagged', name: 'Unflagged Branch', type: 'Branch', lmsConfig: { requesterPickupLocation: 'code' } },
    ] } });
    await formRendered();

    expect(optionLabels('requesterPickupLocationId')).toEqual(['East Branch', 'Our Library']);
    fillRequiredFields();
    setField('requesterPickupLocationId', institution.id);
    fireEvent.click(document.querySelector('button[type="submit"]'));
    await waitFor(() => expect(mockOkapi.post).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(document.querySelector('button[type="submit"]')).toBeNull());
    expect(mockOkapi.post.mock.calls[0][1].json.requesterPickupLocationId).toBe(institution.id);
  });

  it('preselects the only pickup location', async () => {
    renderCreate({ owned: { items: [institution, westBranch] } });
    await formRendered();
    expect(fieldByName('requesterPickupLocationId').value).toBe('branch-w');
  });

  it('requires a pickup location for a loan but not a copy, and omits an unchosen one', async () => {
    renderCreate();
    await formRendered();

    fillRequiredFields();
    fireEvent.click(document.querySelector('button[type="submit"]'));
    await waitFor(() => expect(fieldByName('requesterPickupLocationId')).toHaveAttribute('aria-invalid', 'true'));

    chooseServiceType('Copy');
    setField("serviceInfo.copyrightCompliance['#text']", 'AU-GenBus');
    fireEvent.click(document.querySelector('button[type="submit"]'));

    await waitFor(() => expect(mockOkapi.post).toHaveBeenCalledTimes(1));
    const { json } = mockOkapi.post.mock.calls[0][1];
    expect(json.illRequest.serviceInfo.serviceType).toBe('Copy');
    expect(json).not.toHaveProperty('requesterPickupLocationId');
  });

  it.each([
    ['the owned lookup fails', () => { throw new Error('Forbidden'); }],
    ['the owned list is empty', { items: [] }],
    ['only the institution is returned', { items: [institution] }],
  ])('submits a loan without a pickup location when %s', async (_description, owned) => {
    renderCreate({ owned });
    await formRendered();

    expect(optionLabels('requesterPickupLocationId')).toEqual([]);
    expect(fieldByName('requesterPickupLocationId')).not.toBeRequired();

    fillRequiredFields();
    fireEvent.click(document.querySelector('button[type="submit"]'));

    await waitFor(() => expect(mockOkapi.post).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(document.querySelector('button[type="submit"]')).toBeNull());
    const { json } = mockOkapi.post.mock.calls[0][1];
    expect(json.illRequest.serviceInfo.serviceType).toBe('Loan');
    expect(json).not.toHaveProperty('requesterPickupLocationId');
  });

  describe('copyright', () => {
    const fieldName = "serviceInfo.copyrightCompliance['#text']";
    const copyrightField = () => fieldByName(fieldName);
    const ownedWith = illConfig => ({ items: [{ ...institution, illConfig }, westBranch, eastBranch] });

    it('uses only institution codes and descriptions, deduplicates codes, and submits the default code', async () => {
      const available = [
        { code: 'CustomPolicy', defaultDesc: 'Institution copyright policy' },
        { code: 'CustomPolicy', defaultDesc: 'Duplicate description' },
        { code: 'CodeOnly', defaultDesc: '' },
        { code: '', defaultDesc: 'Unusable' },
        null,
      ];
      renderCreate({ owned: { items: [
        { ...westBranch,
          illConfig: { ...westBranch.illConfig,
            availableCopyrightTypes: [{ code: 'BranchOnly', defaultDesc: 'Branch policy' }],
            defaultCopyrightType: { code: 'BranchOnly' } } },
        { ...institution,
          illConfig: { availableCopyrightTypes: available,
            defaultCopyrightType: { code: 'CustomPolicy', defaultDesc: 'Different default description' } } },
      ] } });
      await formRendered();
      expect(copyrightField()).toBeUndefined();
      chooseServiceType('Copy');
      expect(optionLabels(fieldName)).toEqual(['Institution copyright policy', 'CodeOnly']);
      expect(copyrightField()).toHaveValue('CustomPolicy');
      expect(mockOkapi.calledUrls().filter(url => url.startsWith('directory/entries/owned'))).toHaveLength(1);
      fillRequiredFields();
      fireEvent.click(document.querySelector('button[type="submit"]'));
      await waitFor(() => expect(mockOkapi.post).toHaveBeenCalledTimes(1));
      expect(mockOkapi.post.mock.calls[0][1].json.illRequest.serviceInfo.copyrightCompliance).toEqual({ '#text': 'CustomPolicy' });
    });

    it.each([undefined, null, { code: 'Missing' }, { code: 'us-ccg' }])(
      'leaves the field empty and required when the default is %p', async defaultCopyrightType => {
        renderCreate({ owned: ownedWith({ availableCopyrightTypes: copyrightTypes, defaultCopyrightType }) });
        await formRendered();
        chooseServiceType('Copy');
        expect(copyrightField()).toHaveValue('');
        fillRequiredFields();
        fireEvent.click(document.querySelector('button[type="submit"]'));
        await waitFor(() => expect(copyrightField()).toHaveAttribute('aria-invalid', 'true'));
        expect(mockOkapi.post).not.toHaveBeenCalled();
      }
    );

    it.each([
      ['no illConfig', ownedWith(undefined)],
      ['an empty list', ownedWith({ availableCopyrightTypes: [] })],
      ['only a branch with types', { items: [{ ...westBranch, illConfig: { availableCopyrightTypes: copyrightTypes } }] }],
    ])('offers the directory default types when the institution has none configured (%s)', async (_description, owned) => {
      renderCreate({ owned });
      await formRendered();
      fillRequiredFields();
      chooseServiceType('Copy');
      expect(copyrightField()).toBeEnabled();
      expect(optionLabels(fieldName)).toEqual(['Fair Dealing (UK)', 'CCL (US code)']);
      setField(fieldName, 'US-CCL');
      fireEvent.click(document.querySelector('button[type="submit"]'));
      await waitFor(() => expect(mockOkapi.post).toHaveBeenCalledTimes(1));
      expect(mockOkapi.post.mock.calls[0][1].json.illRequest.serviceInfo.copyrightCompliance).toEqual({ '#text': 'US-CCL' });
    });

    it('reports a load error and blocks Copy submission when the directory defaults cannot be loaded', async () => {
      renderCreate({
        owned: ownedWith({ availableCopyrightTypes: [] }),
        spec: () => { throw new Error('Forbidden'); },
        messages: { 'ui-rs.requestform.copyright.loadError': 'Translated directory failure' },
      });
      await formRendered();
      chooseServiceType('Copy');
      expect(copyrightField()).toBeDisabled();
      expect(optionLabels(fieldName)).toEqual([]);
      expect(screen.getByText('Translated directory failure')).toBeInTheDocument();
      fillRequiredFields();
      fireEvent.click(document.querySelector('button[type="submit"]'));
      await waitFor(() => expect(copyrightField()).toHaveAttribute('aria-invalid', 'true'));
      expect(mockOkapi.post).not.toHaveBeenCalled();
    });

    it('distinguishes a failed directory lookup from empty configuration', async () => {
      renderCreate({
        owned: () => { throw new Error('Forbidden'); },
        messages: { 'ui-rs.requestform.copyright.loadError': 'Translated directory failure' },
      });
      await formRendered();
      chooseServiceType('Copy');
      expect(copyrightField()).toBeDisabled();
      expect(screen.getByText('Translated directory failure')).toBeInTheDocument();
      fillRequiredFields();
      fireEvent.click(document.querySelector('button[type="submit"]'));
      await waitFor(() => expect(copyrightField()).toHaveAttribute('aria-invalid', 'true'));
      expect(mockOkapi.post).not.toHaveBeenCalled();
    });

    it('keeps staff choices and deliberate clears across service switches', async () => {
      renderCreate({ owned: ownedWith({
        availableCopyrightTypes: copyrightTypes, defaultCopyrightType: copyrightTypes[0],
      }) });
      await formRendered();
      chooseServiceType('Copy');
      expect(copyrightField()).toHaveValue('AU-GenBus');
      setField(fieldName, 'US-CCG');
      chooseServiceType('Loan');
      chooseServiceType('Copy');
      expect(copyrightField()).toHaveValue('US-CCG');
      setField(fieldName, '');
      chooseServiceType('Loan');
      chooseServiceType('Copy');
      expect(copyrightField()).toHaveValue('');
    });
  });

  describe('catalog lookup', () => {
    const lookUp = id => {
      setField('bibliographicInfo.supplierUniqueRecordId', id);
      fireEvent.click(screen.getByRole('button', { name: 'ui-rs.requestform.populateById' }));
    };

    it('fills catalog fields and clears values missing from the next record', async () => {
      renderCreate();
      await formRendered();

      lookUp('101');
      await waitFor(() => expect(fieldByName('bibliographicInfo.title')).toHaveValue('First Record'));
      expect(mockOkapi.calledUrls()).toContain('broker/patron_requests/prefill?identifier=101');
      expect(fieldByName('bibliographicInfo.author')).toHaveValue('First Author');
      expect(fieldByName('identifiers.ISBN')).toHaveValue('9780000000101');
      expect(fieldByName("publicationInfo.publicationType['#text']")).toHaveValue('Book');
      expect(fieldByName('bibliographicInfo.supplierUniqueRecordId')).toHaveValue('cat-101');

      lookUp('202');
      await waitFor(() => expect(fieldByName('bibliographicInfo.title')).toHaveValue('Second Record'));
      expect(fieldByName('bibliographicInfo.subtitle')).toHaveValue('');
      expect(fieldByName('identifiers.ISBN')).toHaveValue('');
      expect(fieldByName("publicationInfo.publicationType['#text']")).toHaveValue('');
      expect(fieldByName('bibliographicInfo.supplierUniqueRecordId')).toHaveValue('202');
      expect(sendCallout).not.toHaveBeenCalled();
    });

    it('shows the broker error without changing form values', async () => {
      renderCreate();
      await formRendered();
      setField('bibliographicInfo.title', 'Typed Title');

      lookUp('999');
      await waitFor(() => expect(sendCallout).toHaveBeenCalledWith(expect.objectContaining({
        type: 'error',
        message: expect.objectContaining({ props: expect.objectContaining({
          id: 'ui-rs.requestform.prefill.error',
          values: expect.objectContaining({ message: 'catalog record not found' }),
        }) }),
      })));
      expect(fieldByName('bibliographicInfo.title')).toHaveValue('Typed Title');
      expect(fieldByName('bibliographicInfo.supplierUniqueRecordId')).toHaveValue('999');
    });

    // A Directory refresh mid-draft must not reinitialize the form, which would
    // drop catalog values that have no field.
    it.each([
      ['switches on Staff mode', staffEntries(), true],
      ['leaves a single pickup location', { items: [institution, westBranch] }, false],
    ])('keeps catalog values without a field when a directory refresh %s', async (_description, owned, staffLookup) => {
      const { queryClient } = renderCreate();
      await formRendered();
      lookUp('303');
      await waitFor(() => expect(fieldByName('bibliographicInfo.title')).toHaveValue('Third Record'));

      mockOkapi.setResponses({ 'directory/entries/owned': owned, 'directory/openapi.json': directorySpec, users: staffUsers });
      await queryClient.refetchQueries(['directory/entries/owned']);
      // Staff mode starts the user lookup only once the refreshed entries render.
      if (staffLookup) await waitFor(() => expect(mockOkapi.calledUrls().some(url => url.startsWith('users'))).toBe(true));
      await settleQueries(queryClient);

      fillRequiredFields();
      setField('requesterPickupLocationId', 'branch-w');
      fireEvent.click(document.querySelector('button[type="submit"]'));
      await waitFor(() => expect(mockOkapi.post).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(document.querySelector('button[type="submit"]')).toBeNull());
      const { bibliographicInfo } = mockOkapi.post.mock.calls[0][1].json.illRequest;
      expect(bibliographicInfo.seriesTitle).toBe('Third Series');
      expect(bibliographicInfo.bibliographicItemId).toContainEqual(
        { bibliographicItemIdentifier: '2001012345', bibliographicItemIdentifierCode: { '#text': 'LCCN' } }
      );
    });

    it('populates the form from the route id on load', async () => {
      renderCreate({ initialEntries: ['/requests/create/101'] });
      await waitFor(() => expect(fieldByName('bibliographicInfo.title')).toHaveValue('First Record'));
      expect(fieldByName('bibliographicInfo.supplierUniqueRecordId')).toHaveValue('cat-101');
    });
  });

  describe('tiers', () => {
    it('offers the tiers of the chosen service type and drops a choice the other type made', async () => {
      renderCreate({ owned: tieredEntries, messages: tierMessages });
      await formRendered();

      expect(optionLabels('tier')).toEqual(['Standard loan ($0.00)', 'Express loan ($15.00)']);
      setField('tier', 't-exp-loan');
      expect(fieldByName('tier').value).toBe('t-exp-loan');

      chooseServiceType('Copy');
      expect(optionLabels('tier')).toEqual(['Standard copy ($5.00)']);
      await waitFor(() => expect(fieldByName('tier').value).toBe(''));
    });

    it('requires a tier and sends it as the level and maximum cost, never as itself', async () => {
      renderCreate({ owned: tieredEntries });
      await formRendered();

      fillRequiredFields();
      setField('requesterPickupLocationId', 'branch-e');
      fireEvent.click(document.querySelector('button[type="submit"]'));
      await waitFor(() => expect(fieldByName('tier')).toHaveAttribute('aria-invalid', 'true'));
      expect(mockOkapi.post).not.toHaveBeenCalled();

      setField('tier', 't-exp-loan');
      fireEvent.click(document.querySelector('button[type="submit"]'));
      await waitFor(() => expect(mockOkapi.post).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(document.querySelector('button[type="submit"]')).toBeNull());

      const { json } = mockOkapi.post.mock.calls[0][1];
      expect(json).not.toHaveProperty('tier');
      expect(json.illRequest).not.toHaveProperty('tier');
      expect(json.illRequest.serviceInfo.serviceLevel).toEqual({ '#text': 'Express' });
      expect(json.illRequest.billingInfo.maximumCosts).toEqual({
        monetaryValue: '15.00',
        currencyCode: { '#text': 'USD' },
      });
    });

    it('sends no billing info for a free tier', async () => {
      renderCreate({ owned: tieredEntries });
      await formRendered();

      fillRequiredFields();
      setField('requesterPickupLocationId', 'branch-e');
      setField('tier', 't-std-loan');
      fireEvent.click(document.querySelector('button[type="submit"]'));
      await waitFor(() => expect(mockOkapi.post).toHaveBeenCalledTimes(1));

      const { json } = mockOkapi.post.mock.calls[0][1];
      expect(json.illRequest.serviceInfo.serviceLevel).toEqual({ '#text': 'Standard' });
      expect(json.illRequest).not.toHaveProperty('billingInfo');
    });

    it('hides the field when no tier fits the service type, and sends no level', async () => {
      const loanOnly = { items: [{ ...institution, tiers: tiers.filter(t => t.type === 'loan') }] };
      renderCreate({ owned: loanOnly });
      await formRendered();
      expect(fieldByName('tier')).toBeTruthy();

      chooseServiceType('Copy');
      await waitFor(() => expect(fieldByName('tier')).toBeUndefined());
      fillRequiredFields();
      setField("serviceInfo.copyrightCompliance['#text']", 'AU-GenBus');
      fireEvent.click(document.querySelector('button[type="submit"]'));
      await waitFor(() => expect(mockOkapi.post).toHaveBeenCalledTimes(1));

      const { json } = mockOkapi.post.mock.calls[0][1];
      expect(json.illRequest.serviceInfo).toEqual({ serviceType: 'Copy', copyrightCompliance: { '#text': 'AU-GenBus' } });
    });
  });
});
