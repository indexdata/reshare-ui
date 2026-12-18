import React from 'react';
import {
  fireEvent,
  screen,
  waitFor,
  within,
} from '@folio/jest-config-stripes/testing-library/react';

import { createMemoryHistory } from 'history';
import { renderWithRs } from '@projectreshare/stripes-reshare/testing/renderWithRs';
import { makeOkapiKyMock } from '@projectreshare/stripes-reshare/testing/okapiKyMock';
import { useNotificationList } from '#/components/chat/useNotifications';
import { useTiers } from '@projectreshare/stripes-reshare';
import FlowRoute from './FlowRoute';

const mockPerformAction = jest.fn(() => Promise.resolve());
const mockIsActionPending = jest.fn(() => false);

jest.mock('#/components/chat/useNotifications', () => ({
  useNotificationList: jest.fn(),
}));

jest.mock('@folio/stripes-components/lib/Icon', () => require('@projectreshare/stripes-reshare/testing/iconMock').default);
jest.mock('@folio/stripes-components/lib/TextArea', () => require('#/test/textAreaMock').default);

jest.mock('@projectreshare/stripes-reshare', () => ({
  ...jest.requireActual('@projectreshare/stripes-reshare'),
  usePerformAction: () => mockPerformAction,
  useIsActionPending: (...args) => mockIsActionPending(...args),
  useTiers: jest.fn(),
}));

// FlowRoute receives request/actions as props; its only query is the owned
// directory entries, which carry the discovery link template.
const mockOkapi = makeOkapiKyMock();
let mockReshareOverrides = {};
jest.mock('@folio/stripes/core', () => require('#/test/stripesCore').makeStripesCoreMock(() => mockOkapi, () => mockReshareOverrides));

const { CalloutContext } = require('@folio/stripes/core');

const conditionNotifications = [
  {
    id: 'accepted-row',
    kind: 'condition',
    fromSymbol: 'ISIL:SUP',
    code: 'libraryuseonly',
    receipt: 'ACCEPTED',
    note: 'Supplier-specific library restriction\n\naccepted-row-note',
    createdAt: '2026-01-04T12:00:00Z',
  },
  {
    id: 'rejected-row',
    kind: 'condition',
    fromSymbol: 'ISIL:SUP',
    cost: 12.5,
    currency: 'USD',
    receipt: 'REJECTED',
    note: 'rejected-row-note',
    createdAt: '2026-01-03T12:00:00Z',
  },
  {
    id: 'pending-row',
    kind: 'condition',
    fromSymbol: 'ISIL:SUP',
    code: 'noreproduction',
    cost: 4,
    currency: 'EUR',
    receipt: 'SEEN',
    note: 'pending-row-note',
    createdAt: '2026-01-02T12:00:00Z',
  },
  {
    id: 'prefixed-note-row',
    kind: 'condition',
    fromSymbol: 'ISIL:SUP',
    code: 'libraryuseonly',
    receipt: 'ACCEPTED',
    note: '#ReShareAddLoanCondition# stripped-text',
    createdAt: '2026-01-01T12:00:00Z',
  },
  {
    id: 'other-supplier-row',
    kind: 'condition',
    fromSymbol: 'ISIL:OTHER',
    code: 'libraryuseonly',
    receipt: 'ACCEPTED',
    note: 'other-supplier-row-note',
    createdAt: '2026-01-06T12:00:00Z',
  },
  {
    id: 'accepted-cost-row',
    kind: 'condition',
    fromSymbol: 'ISIL:SUP',
    cost: 9,
    currency: 'USD',
    receipt: 'ACCEPTED',
    note: 'accepted-cost-note',
    createdAt: '2026-01-07T12:00:00Z',
  },
  {
    id: 'non-condition',
    kind: 'note',
    note: 'general-chat-note',
    createdAt: '2026-01-05T12:00:00Z',
  },
];

const requestFixture = {
  id: 'pr-1',
  state: 'REQ_VALIDATED',
  side: 'borrowing',
  updatedAt: '2026-01-05T12:00:00Z',
  requesterRequestId: 'rrid-1',
  requesterSymbol: 'ISIL:REQ',
  supplierSymbol: 'ISIL:SUP',
  bibRecordId: 'instance-1',
  illRequest: {
    bibliographicInfo: {
      title: 'Test Title',
      supplierUniqueRecordId: 'local-1',
    },
    serviceInfo: {
      note: 'patron-service-note',
      serviceType: 'Loan',
      serviceLevel: { '#text': 'Express' },
    },
    billingInfo: {
      maximumCosts: { monetaryValue: '25.00', currencyCode: { '#text': 'USD' } },
    },
    patronInfo: {
      patronId: 'patron-9',
      surname: 'flow-surname',
      givenName: 'flow-given',
      address: [
        {
          electronicAddress: {
            electronicAddressType: { '#text': 'Email' },
            electronicAddressData: 'patron@example.org',
          },
        },
      ],
    },
  },
  dueDate: '2026-03-01T23:59:59Z',
  illResponse: {
    statusInfo: { status: 'Loaned', dueDate: '2026-03-01T23:59:59Z' },
  },
};

const actionsFixture = [
  { name: 'someAction', primary: false, parameters: [] },
];

const messages = {
  'stripes-reshare.actions.someAction.success': 'stripes-reshare.actions.someAction.success',
  'stripes-reshare.actions.someAction.error': 'stripes-reshare.actions.someAction.error',
};

const renderFlowRoute = (request = requestFixture, { actions = actionsFixture, timeZone = 'UTC' } = {}) => renderWithRs(
  <FlowRoute request={request} actions={actions} />,
  { initialEntries: [`/requests/${request.id}/flow`], messages, timeZone }
);

const rowContaining = (text) => {
  const row = screen.getByText(text).closest('[role="row"], tr');
  expect(row).not.toBeNull();
  return within(row);
};

describe('FlowRoute', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockReshareOverrides = {};
    mockIsActionPending.mockReturnValue(false);
    mockOkapi.setResponses({
      'directory/entries/owned': { items: [{ id: 'inst', type: 'Institution', discoveryConfig: { itemLinkTemplate: 'https://discovery.example/inventory/view/{itemid}' } }] },
    });
    useNotificationList.mockReturnValue({ data: { items: conditionNotifications } });
    useTiers.mockReturnValue({ tiers: [], isSettled: true });
  });

  it('renders flow sections with title, shared-index link, and condition data', async () => {
    renderFlowRoute();

    expect(screen.getByText('Test Title')).toBeInTheDocument();
    expect(screen.getByText('ISIL:REQ')).toBeInTheDocument();
    expect(screen.getByText('ISIL:SUP')).toBeInTheDocument();

    const siLink = (await screen.findByText('stripes-reshare.viewInSharedIndex')).closest('a');
    expect(siLink).toHaveAttribute('href', 'https://discovery.example/inventory/view/instance-1');

    expect(screen.getByText('ui-rs.flow.loanConditions.status')).toBeInTheDocument();

    const acceptedRow = rowContaining(/accepted-row-note/);
    expect(acceptedRow.getByText(/Supplier-specific library restriction/)).toHaveTextContent('accepted-row-note');
    expect(acceptedRow.getByText('ui-rs.flow.loanConditions.status.accepted')).toBeInTheDocument();

    const rejectedRow = rowContaining('rejected-row-note');
    expect(rejectedRow.getByText('ui-rs.flow.loanConditions.status.rejected')).toBeInTheDocument();
    expect(rejectedRow.getByText('12.5 USD')).toBeInTheDocument();

    const pendingRow = rowContaining('pending-row-note');
    expect(pendingRow.getByText('ui-rs.flow.loanConditions.status.pending')).toBeInTheDocument();
    expect(pendingRow.getByText('4 EUR')).toBeInTheDocument();

    const prefixRow = rowContaining('stripped-text');
    expect(prefixRow.queryByText(/#ReShareAddLoanCondition#/)).toBeNull();

    expect(screen.queryByText('general-chat-note')).toBeNull();
    expect(screen.queryByText('other-supplier-row-note')).toBeNull();

    expect(screen.getByText('Loan')).toBeInTheDocument();
    // No tier of ours matches, so the level stands in for it.
    expect(screen.getByText('Express')).toBeInTheDocument();
    expect(screen.queryByText('ui-rs.information.tier')).toBeNull();

    // Cost stays the 25.00 USD maximum; the accepted priced condition is shown
    // beside it. The table also holds a rejected 12.5 USD and a pending 4 EUR,
    // so this proves the receipt filter.
    expect(screen.getByText('ui-rs.information.cost').parentElement.textContent).toContain('25.00 USD');
    expect(screen.getByText('ui-rs.information.agreedCost').parentElement.textContent).toContain('9.00 USD');

    // Requesting user, with the id linked through patronURL.
    expect(screen.getByText('flow-surname')).toBeInTheDocument();
    expect(screen.getByText('patron@example.org')).toBeInTheDocument();
    expect(screen.getByText('ui-rs.flow.info.patronLink').closest('a'))
      .toHaveAttribute('href', expect.stringContaining('patron-9'));
    expect(screen.getByText('ui-rs.flow.info.patronQuery').closest('a'))
      .toHaveAttribute('href', expect.stringContaining('qindex=patron'));

    expect(screen.getByText(/^3\/1\/2026, 11:59 PM UTC$/)).toBeInTheDocument();
  });

  describe('tier and cost', () => {
    const expressLoan = (cost) => ({ id: 't-exp', name: 'Express loan', type: 'loan', level: 'express', cost, currency: 'USD' });
    const costShown = () => screen.getByText('ui-rs.information.cost').parentElement.textContent;
    const withTiers = (...tiers) => useTiers.mockReturnValue({ tiers, isSettled: true });

    it('names the tier the request was made under in place of its level', () => {
      withTiers(expressLoan(25));
      renderFlowRoute();

      expect(screen.getByText('Express loan')).toBeInTheDocument();
      expect(screen.queryByText('ui-rs.information.serviceLevel')).toBeNull();
      expect(screen.queryByText('Express')).toBeNull();
    });

    it('shows no agreed cost until a priced condition is accepted', () => {
      withTiers(expressLoan(25));
      useNotificationList.mockReturnValue({ data: { items: [] } });
      renderFlowRoute();

      expect(costShown()).toContain('25.00 USD');
      expect(screen.queryByText('ui-rs.information.agreedCost')).toBeNull();
    });

    it('spells out zero when the request sends no maximum cost', () => {
      useNotificationList.mockReturnValue({ data: { items: [] } });
      renderFlowRoute({ ...requestFixture, illRequest: { ...requestFixture.illRequest, billingInfo: undefined } });

      expect(costShown()).toContain('0.00 USD');
    });

    it('falls back to the level when no tier projects onto the request', () => {
      withTiers(expressLoan(10));
      useNotificationList.mockReturnValue({ data: { items: [] } });
      renderFlowRoute();

      expect(screen.getByText('Express')).toBeInTheDocument();
      expect(screen.queryByText('Express loan')).toBeNull();
      expect(costShown()).toContain('25.00 USD');
    });

    it('shows neither cost when the tenant hides costs', () => {
      mockReshareOverrides = { showCost: false };
      renderFlowRoute();

      expect(screen.queryByText('ui-rs.information.cost')).toBeNull();
      expect(screen.queryByText('ui-rs.information.agreedCost')).toBeNull();
    });

    it('shows neither until our tiers are known', () => {
      useTiers.mockReturnValue({ tiers: [], isSettled: false });
      renderFlowRoute();

      expect(screen.queryByText('ui-rs.information.tier')).toBeNull();
      expect(screen.queryByText('ui-rs.information.serviceLevel')).toBeNull();
      expect(screen.queryByText('ui-rs.information.cost')).toBeNull();
    });
  });

  it('hides the requesting user on the lending side', () => {
    renderFlowRoute({ ...requestFixture, side: 'lending' });

    expect(screen.queryByText('flow-surname')).toBeNull();
    expect(screen.queryByText('ui-rs.flow.sections.requestingUser')).toBeNull();
  });

  const copyRequestFixture = {
    ...requestFixture,
    illRequest: {
      ...requestFixture.illRequest,
      serviceInfo: { ...requestFixture.illRequest.serviceInfo, serviceType: 'Copy' },
      bibliographicInfo: {
        ...requestFixture.illRequest.bibliographicInfo,
        titleOfComponent: 'article-title',
        authorOfComponent: 'article-author',
        volume: 'vol-7',
        issue: 'iss-3',
        pagesRequested: '11-22',
      },
      publicationInfo: { publicationDate: '1998' },
    },
  };

  it('shows the copy citation section for a copy request', () => {
    renderFlowRoute(copyRequestFixture);

    expect(screen.getByText('ui-rs.flow.sections.citation')).toBeInTheDocument();
    ['article-title', 'article-author', 'iss-3', '11-22', '1998']
      .forEach(value => expect(screen.getByText(value)).toBeInTheDocument());
  });

  it('hides the copy citation section for a loan request', () => {
    renderFlowRoute({
      ...copyRequestFixture,
      illRequest: {
        ...copyRequestFixture.illRequest,
        serviceInfo: { serviceType: 'Loan' },
      },
    });

    expect(screen.queryByText('ui-rs.flow.sections.citation')).toBeNull();
    expect(screen.queryByText('article-title')).toBeNull();
  });

  // The broker sends a delivered copy as sentVia=URL with the URL in itemId; ISO 18626
  // has no element of its own for it.
  const deliveredFixture = (itemId) => ({
    ...copyRequestFixture,
    illResponse: {
      statusInfo: { status: 'CopyCompleted' },
      deliveryInfo: { itemId, sentVia: { '#text': 'URL' } },
    },
  });

  // jsdom has no clipboard; the stub is a global, so it must not outlive the test.
  afterEach(() => { delete window.navigator.clipboard; });

  it('links the delivered copy and copies its URL to the clipboard', async () => {
    const url = 'https://documents.example.org/copy/2';
    const writeText = jest.fn(() => Promise.resolve());
    const sendCallout = jest.fn();
    Object.defineProperty(window.navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    const request = deliveredFixture(url);
    renderWithRs(
      <CalloutContext.Provider value={{ sendCallout }}>
        <FlowRoute request={request} actions={actionsFixture} />
      </CalloutContext.Provider>,
      { initialEntries: [`/requests/${request.id}/flow`], messages }
    );

    const link = screen.getByText(url);
    expect(link).toHaveAttribute('href', url);
    expect(link).toHaveAttribute('target', '_blank');

    fireEvent.click(screen.getByLabelText('ui-rs.flow.info.copyDeliveryUrl'));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(url));
  });

  it('does not link a delivered URL with an unsafe scheme', () => {
    renderFlowRoute(deliveredFixture('data:text/html,<h1>not a document</h1>'));

    expect(screen.queryByText('ui-rs.flow.sections.deliveryInfo')).toBeNull();
  });

  it('links to the previous and next request when the request is a revision', () => {
    renderFlowRoute({
      ...requestFixture,
      prevReqId: 'pr-prev',
      nextReqId: 'pr-next',
    });

    const prevLink = screen.getByText('ui-rs.flow.info.precededByLink').closest('a');
    expect(prevLink).toHaveAttribute('href', '/requests/pr-prev/flow');

    const nextLink = screen.getByText('ui-rs.flow.info.succeededByLink').closest('a');
    expect(nextLink).toHaveAttribute('href', '/requests/pr-next/flow');
  });

  it('shows no revision links when prevReqId/nextReqId are absent', () => {
    renderFlowRoute();

    expect(screen.queryByText('ui-rs.flow.info.precededByLink')).toBeNull();
    expect(screen.queryByText('ui-rs.flow.info.succeededByLink')).toBeNull();
  });

  it('invokes performAction when the generic action button is clicked', () => {
    renderFlowRoute();

    const button = screen.getByText('stripes-reshare.actions.someAction').closest('button');
    expect(button).not.toBeNull();

    fireEvent.click(button);

    expect(mockPerformAction).toHaveBeenCalledTimes(1);
    expect(mockPerformAction).toHaveBeenCalledWith(
      'someAction',
      {},
      {
        success: 'stripes-reshare.actions.someAction.success',
        error: 'stripes-reshare.actions.someAction.error',
      }
    );
  });

  it('links a primary pull slip action to the slip, still offering to mark it directly', () => {
    const actions = [{ name: 'pullslip-printed', primary: true, parameters: [] }];
    const history = createMemoryHistory({ initialEntries: [`/requests/${requestFixture.id}/flow?foo=bar`] });
    renderWithRs(<FlowRoute request={requestFixture} actions={actions} />, { history });

    expect(screen.getByText('stripes-reshare.actions.pullslip-printed').closest('button')).toBeInTheDocument();

    fireEvent.click(screen.getByText('ui-rs.printPullslip'));

    expect(history.location).toMatchObject({
      pathname: `/requests/${requestFixture.id}/pullslip`,
      search: '?foo=bar',
    });
    expect(mockPerformAction).not.toHaveBeenCalled();
  });

  describe('rerequest', () => {
    const rerequestActions = [{ name: 'rerequest', parameters: ['noop'] }];
    const renderWithHistory = () => {
      const history = createMemoryHistory({ initialEntries: [`/requests/${requestFixture.id}/flow?foo=bar`] });
      renderWithRs(<FlowRoute request={requestFixture} actions={rerequestActions} />, { history });
      return history;
    };
    const rerequestButton = () => screen.getByText('stripes-reshare.actions.rerequest').closest('button');

    it('opens the revision form instead of performing the action', () => {
      const history = renderWithHistory();

      fireEvent.click(rerequestButton());

      expect(history.location).toMatchObject({
        pathname: `/requests/${requestFixture.id}/rerequest`,
        search: '?foo=bar',
      });
      expect(mockPerformAction).not.toHaveBeenCalled();
    });

    it('is disabled while an action on the request is pending', () => {
      mockIsActionPending.mockReturnValue(true);
      renderWithHistory();

      expect(rerequestButton()).toBeDisabled();
    });
  });

  describe('due dates', () => {
    // the dates entered below must not be in the past
    beforeAll(() => jest.useFakeTimers({ now: new Date(2026, 0, 15, 12), advanceTimers: true }));
    afterAll(() => jest.useRealTimers());

    const dueDateInput = label => screen.getByLabelText(label);
    const toggle = (name, scope = screen) => scope.getByRole('button', { name });
    const reqIdInput = () => screen.getAllByRole('textbox').find(input => input.getAttribute('name') === 'reqId');
    const primaryForm = () => within(reqIdInput().closest('form'));
    const scan = () => {
      fireEvent.change(reqIdInput(), { target: { value: 'rrid-1' } });
      fireEvent.click(screen.getByText('ui-rs.button.scan').closest('button'));
    };

    it.each([
      ['America/New_York', /^9\/18\/2026, 11:59 PM EDT$/],
      ['UTC', /^9\/19\/2026, 3:59 AM UTC$/],
    ])('shows the due date in the viewer zone %s', (timeZone, expected) => {
      renderFlowRoute({ ...requestFixture, dueDate: '2026-09-18T23:59:59-04:00' }, { timeZone });

      expect(screen.getByText(expected)).toBeInTheDocument();
    });

    it('tells an open-ended loan from a request that has not shipped', () => {
      const { unmount } = renderFlowRoute({ ...requestFixture, dueDate: undefined });
      expect(screen.getByText('ui-rs.flow.info.dueDate.openEnded')).toBeInTheDocument();
      unmount();

      renderFlowRoute({ ...requestFixture, dueDate: undefined, illResponse: { statusInfo: { status: 'WillSupply' } } });
      expect(screen.queryByText('ui-rs.flow.info.dueDate.openEnded')).toBeNull();
    });

    const shipRequest = { ...requestFixture, side: 'lending', state: 'SEARCHING', dueDate: undefined, illResponse: undefined };
    const shipActions = [{ name: 'ship', primary: true, parameters: ['dueDate', 'note'] }];

    it('ships without a due date unless the override is revealed and filled', async () => {
      renderFlowRoute(shipRequest, { actions: shipActions });

      expect(screen.queryByLabelText('ui-rs.flow.info.dueDate')).toBeNull();
      scan();

      await waitFor(() => expect(mockPerformAction).toHaveBeenCalledWith('ship', {}, expect.anything()));
    });

    it('ships with the overriding due date and note', async () => {
      renderFlowRoute(shipRequest, { actions: shipActions });

      fireEvent.click(toggle('ui-rs.actions.overrideDueDate'));
      fireEvent.change(dueDateInput('ui-rs.flow.info.dueDate'), { target: { value: '10/18/2026' } });
      fireEvent.click(toggle('ui-rs.actions.addNote', primaryForm()));
      const note = primaryForm().getAllByRole('textbox').find(input => input.getAttribute('name') === 'note');
      fireEvent.change(note, { target: { value: 'short loan' } });
      scan();

      await waitFor(() => expect(mockPerformAction).toHaveBeenCalledWith(
        'ship', { dueDate: '2026-10-18', note: 'short loan' }, expect.anything()
      ));
    });

    it('does not ship a mistyped due date as no due date', async () => {
      renderFlowRoute(shipRequest, { actions: shipActions });

      fireEvent.click(toggle('ui-rs.actions.overrideDueDate'));
      const input = dueDateInput('ui-rs.flow.info.dueDate');
      fireEvent.change(input, { target: { value: '02/30/2026' } });
      fireEvent.blur(input);
      scan();

      expect(await screen.findByText('ui-rs.actions.dueDate.invalid')).toBeInTheDocument();
      expect(screen.getByText('ui-rs.button.scan').closest('button')).toBeDisabled();
      expect(mockPerformAction).not.toHaveBeenCalled();
    });

    it('ships without a due date that has been collapsed again', async () => {
      renderFlowRoute(shipRequest, { actions: shipActions });
      fireEvent.click(toggle('ui-rs.actions.overrideDueDate'));
      fireEvent.change(dueDateInput('ui-rs.flow.info.dueDate'), { target: { value: '10/18/2026' } });
      fireEvent.click(toggle('ui-rs.actions.removeDueDateOverride'));

      expect(screen.queryByLabelText('ui-rs.flow.info.dueDate')).toBeNull();
      scan();

      await waitFor(() => expect(mockPerformAction).toHaveBeenCalledWith('ship', {}, expect.anything()));
    });

    it('offers no override when the broker does not advertise dueDate', () => {
      renderFlowRoute(shipRequest, { actions: [{ name: 'ship', primary: true, parameters: ['note'] }] });

      expect(screen.queryByRole('button', { name: 'ui-rs.actions.overrideDueDate' })).toBeNull();
      expect(toggle('ui-rs.actions.addNote', primaryForm())).toBeInTheDocument();
    });

    it('resets a revealed override when the request changes', () => {
      // One Route serves every request, so the form must not carry state across.
      const Harness = () => {
        const [request, setRequest] = React.useState(shipRequest);
        return (
          <>
            <button type="button" onClick={() => setRequest({ ...shipRequest, id: 'pr-2' })}>other request</button>
            <FlowRoute request={request} actions={shipActions} />
          </>
        );
      };
      renderWithRs(<Harness />, { initialEntries: ['/requests/pr-1/flow'], messages });

      fireEvent.click(toggle('ui-rs.actions.overrideDueDate'));
      expect(dueDateInput('ui-rs.flow.info.dueDate')).toBeInTheDocument();

      fireEvent.click(screen.getByText('other request'));
      expect(screen.queryByLabelText('ui-rs.flow.info.dueDate')).toBeNull();
    });

    const renewalRequest = { ...requestFixture, side: 'lending', state: 'RENEWAL_PENDING' };
    const renewalActions = [
      { name: 'accept-renewal', primary: true, parameters: ['dueDate', 'note'] },
      { name: 'reject-renewal', primary: false, parameters: ['note'] },
    ];
    const acceptRenewal = () => fireEvent.click(
      screen.getAllByText('stripes-reshare.actions.accept-renewal').map(el => el.closest('button[type="submit"]')).find(Boolean)
    );

    it('accepts a renewal as open-ended when no date is given, and says so', async () => {
      renderFlowRoute(renewalRequest, { actions: renewalActions });

      expect(screen.queryByText('ui-rs.button.scan')).toBeNull();
      expect(screen.getByText('ui-rs.actions.accept-renewal.openEnded')).toBeInTheDocument();
      acceptRenewal();

      await waitFor(() => expect(mockPerformAction).toHaveBeenCalledWith('accept-renewal', {}, expect.anything()));
    });

    it('accepts a renewal with a new due date', async () => {
      renderFlowRoute(renewalRequest, { actions: renewalActions });

      fireEvent.change(dueDateInput('ui-rs.actions.accept-renewal.newDueDate'), { target: { value: '10/18/2026' } });
      expect(screen.queryByText('ui-rs.actions.accept-renewal.openEnded')).toBeNull();
      acceptRenewal();

      await waitFor(() => expect(mockPerformAction).toHaveBeenCalledWith(
        'accept-renewal', { dueDate: '2026-10-18' }, expect.anything()
      ));
    });

    it('does not accept a renewal with a mistyped due date', async () => {
      renderFlowRoute(renewalRequest, { actions: renewalActions });

      fireEvent.change(dueDateInput('ui-rs.actions.accept-renewal.newDueDate'), { target: { value: 'next week' } });
      acceptRenewal();

      await waitFor(() => expect(
        screen.getAllByText('stripes-reshare.actions.accept-renewal').map(el => el.closest('button[type="submit"]')).find(Boolean)
      ).toBeDisabled());
      expect(mockPerformAction).not.toHaveBeenCalled();
    });

    it('recalls keeping the current due date unless a new one is given', async () => {
      renderFlowRoute(
        { ...requestFixture, side: 'lending', state: 'RECEIVED' },
        { actions: [{ name: 'recall', primary: false, parameters: ['dueDate', 'note'] }] }
      );

      fireEvent.click(screen.getByText('stripes-reshare.actions.recall').closest('button'));
      const dialog = within(await screen.findByRole('dialog'));
      expect(dialog.getByText('ui-rs.flow.info.dueDate.current')).toBeInTheDocument();
      expect(dialog.getByText(/^3\/1\/2026/)).toBeInTheDocument();

      fireEvent.click(dialog.getAllByText('stripes-reshare.actions.recall').map(el => el.closest('button')).find(Boolean));
      await waitFor(() => expect(mockPerformAction).toHaveBeenCalledWith('recall', {}, expect.anything()));
    });

    it('recalls with a new due date and note', async () => {
      renderFlowRoute(
        { ...requestFixture, side: 'lending', state: 'RECEIVED' },
        { actions: [{ name: 'recall', primary: false, parameters: ['dueDate', 'note'] }] }
      );

      fireEvent.click(screen.getByText('stripes-reshare.actions.recall').closest('button'));
      const dialog = within(await screen.findByRole('dialog'));
      fireEvent.change(dialog.getByLabelText('ui-rs.actions.recall.newDueDate'), { target: { value: '02/18/2026' } });
      fireEvent.change(dialog.getAllByRole('textbox').find(input => input.name === 'note'), {
        target: { value: 'Please return promptly' },
      });
      fireEvent.click(dialog.getAllByText('stripes-reshare.actions.recall').map(el => el.closest('button')).find(Boolean));

      await waitFor(() => expect(mockPerformAction).toHaveBeenCalledWith(
        'recall', { dueDate: '2026-02-18', note: 'Please return promptly' }, expect.anything()
      ));
    });
  });
});
