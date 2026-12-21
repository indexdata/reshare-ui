import React from 'react';
import { Route } from 'react-router-dom';
// Provided by the shared Stripes test environment.
// eslint-disable-next-line import/no-extraneous-dependencies
import userEvent from '@testing-library/user-event';
import { createMemoryHistory } from 'history';
import { act, fireEvent, screen, waitFor, within } from '@folio/jest-config-stripes/testing-library/react';

import { renderWithRs, settleQueries } from '@projectreshare/stripes-reshare/testing/renderWithRs';
import { makeOkapiKyMock } from '@projectreshare/stripes-reshare/testing/okapiKyMock';
import { quietQueryLog } from '@projectreshare/stripes-reshare/testing/quietQueryLog';
import RSDir from './index';
import directoryOpenApi from '../test/fixtures/directoryOpenApi';

// Jest allows the hoisted mock factory to reference variables prefixed with `mock`.
const mockOkapi = makeOkapiKyMock();

jest.mock('@folio/stripes-components/lib/Icon', () => require('@projectreshare/stripes-reshare/testing/iconMock').default);
jest.mock('@folio/stripes/core', () => require('@projectreshare/stripes-reshare/testing/stripesCore').makeStripesCoreMock(() => mockOkapi));

const { CalloutContext } = require('@folio/stripes/core');

const sendCallout = jest.fn();

// Failure tests reject these requests on purpose.
quietQueryLog(/^(Entry not found|Save failed|Membership lookup failed)$/);

const entry = {
  id: 'e1',
  name: 'fixture-entry',
  type: 'Institution',
  symbols: [{ authority: 'ISIL', symbol: 'FIX-1' }],
  illConfig: { minimumCost: 1.5, maxRequestsPerPatron: 37 },
  lmsConfig: { address: 'fixture-lms-address' },
  closures: [
    { id: 'c1', entry: 'e1', startDate: '2026-03-02', endDate: '2026-06-01', reason: 'fixture-closure' },
    { id: 'c2', entry: 'e1', startDate: '2026-05-04', endDate: '2026-05-06', reason: 'fixture-later-closure' },
  ],
};

const responses = (overrides = {}) => ({
  'directory/openapi.json': directoryOpenApi,
  'directory/entries': { items: [entry], about: { count: 1 } },
  'directory/entries/by-id/e1': entry,
  'directory/entries/by-id/e1/networks': [],
  'directory/entries/by-id/e1/tiers': [],
  'directory/networks': [],
  'directory/entry-networks': { items: [] },
  'directory/tiers': [],
  ...overrides,
});

// Mount at the module route and expose history for navigation assertions.
const renderDirectory = (initialEntries, { messages } = {}) => {
  const history = createMemoryHistory({ initialEntries });
  return {
    history,
    ...renderWithRs(
      <CalloutContext.Provider value={{ sendCallout }}>
        <Route path="/directory" component={RSDir} />
      </CalloutContext.Provider>,
      { history, messages }
    ),
  };
};

const sectionLink = (section) => screen.getByRole('link', { name: `ui-rsdir.entry.section.${section}` });
const findSectionLink = (section) => screen.findByRole('link', { name: `ui-rsdir.entry.section.${section}` });
const querySectionLink = (section) => screen.queryByRole('link', { name: `ui-rsdir.entry.section.${section}` });

const closuresList = () => within(document.getElementById('entry-closures-list'));
const columnHeader = (column) => closuresList().getByRole('columnheader', { name: `ui-rsdir.closure.${column}.column` });
const closureOrder = () => closuresList().getAllByRole('row')
  .map(row => ['fixture-closure', 'fixture-later-closure'].find(reason => within(row).queryByText(reason)))
  .filter(Boolean);

const entryRow = () => within(document.getElementById('entries-list')).getByText('fixture-entry').closest('[class*="mclRow"]');
const at = (history) => `${history.location.pathname}${history.location.search}`;

// The Edit button identifies the entry view pane among the list panes.
const findEntryPane = async () => within(
  (await screen.findByRole('button', { name: 'ui-rsdir.edit' })).closest('section')
);

describe('directory entries', () => {
  beforeEach(() => {
    mockOkapi.mockClear();
    mockOkapi.post.mockClear();
    mockOkapi.patch.mockClear();
    mockOkapi.delete.mockClear();
    sendCallout.mockClear();
    mockOkapi.setResponses(responses());
  });

  it('opens an entry from the list beside its sections, keeping the search', async () => {
    const { history } = renderDirectory(['/directory/entries?query=fix']);

    fireEvent.click(await screen.findByText('fixture-entry'));
    expect(at(history)).toBe('/directory/entries/e1?filters=type.Institution&query=fix');

    expect((await findEntryPane()).getByText('ISIL:FIX-1')).toBeInTheDocument();
    expect(sectionLink('entry')).not.toHaveFocus();
    expect(sectionLink('entry')).toHaveAttribute('href', '/directory/entries/e1?filters=type.Institution&query=fix');
    expect(sectionLink('lmsConfig')).toHaveAttribute('href', '/directory/entries/e1/lmsconfig?filters=type.Institution&query=fix');
    expect(sectionLink('networks')).toHaveAttribute('href', '/directory/entries/e1/networks?filters=type.Institution&query=fix');
  });

  it('switches sections and closes the whole entry back to the list', async () => {
    const { history } = renderDirectory(['/directory/entries/e1?query=fix']);

    const lmsLink = await findSectionLink('lmsConfig');
    lmsLink.focus();
    fireEvent.click(lmsLink);
    expect(at(history)).toBe('/directory/entries/e1/lmsconfig?filters=type.Institution&query=fix');
    expect(await screen.findByText('fixture-lms-address')).toBeInTheDocument();
    expect(sectionLink('lmsConfig')).toHaveAttribute('aria-current', 'page');
    expect(sectionLink('entry')).not.toHaveAttribute('aria-current');
    expect(sectionLink('lmsConfig')).toHaveFocus();
    expect(entryRow()).toHaveClass('mclSelected');

    fireEvent.click(screen.getByRole('button', { name: 'stripes-components.closeItem' }));
    await waitFor(() => expect(at(history)).toBe('/directory/entries?filters=type.Institution&query=fix'));
    expect(screen.queryByText('fixture-lms-address')).not.toBeInTheDocument();
    expect(querySectionLink('entry')).not.toBeInTheDocument();
    expect(entryRow()).not.toHaveClass('mclSelected');
  });

  it('opens an entry linked by symbol at its id, keeping the search', async () => {
    mockOkapi.setResponses(responses({ 'directory/entries/by-symbol/ISIL:FIX-1': entry }));
    const { history } = renderDirectory(['/directory/entries/by-symbol/ISIL:FIX-1?query=fix']);

    await waitFor(() => expect(at(history)).toBe('/directory/entries/e1?filters=type.Institution&query=fix'));
    expect((await findEntryPane()).getByText('ISIL:FIX-1')).toBeInTheDocument();
    expect(entryRow()).toHaveClass('mclSelected');
  });

  it('says when no entry has a linked symbol and closes back to the list', async () => {
    mockOkapi.setResponses(responses({
      'directory/entries/by-symbol/ISIL:NONE': () => {
        throw Object.assign(new Error('Entry not found'), { status: 404 });
      },
    }));
    const { history } = renderDirectory(['/directory/entries/by-symbol/ISIL:NONE?query=fix']);

    expect(await screen.findByText('ui-rsdir.entry.symbolNotFound')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'stripes-components.closeItem' }));
    await waitFor(() => expect(at(history)).toBe('/directory/entries?filters=type.Institution&query=fix'));
  });

  it('edits the entry in a pane of its own and cancels or closes back to the view', async () => {
    const { history } = renderDirectory(['/directory/entries/e1?query=fix']);

    fireEvent.click(await screen.findByRole('button', { name: 'ui-rsdir.edit' }));
    expect(at(history)).toBe('/directory/entries/e1/edit?filters=type.Institution&query=fix');
    expect(await screen.findByRole('button', { name: 'ui-rsdir.edit.submit' })).toBeInTheDocument();
    expect(querySectionLink('entry')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'ui-rsdir.cancel' }));
    await waitFor(() => expect(at(history)).toBe('/directory/entries/e1?filters=type.Institution&query=fix'));
    expect((await findEntryPane()).getByText('ISIL:FIX-1')).toBeInTheDocument();
    expect(sectionLink('entry')).toHaveAttribute('aria-current', 'page');

    fireEvent.click(await screen.findByRole('button', { name: 'ui-rsdir.edit' }));
    fireEvent.click(screen.getByRole('button', { name: 'stripes-components.closeItem' }));
    await waitFor(() => expect(at(history)).toBe('/directory/entries/e1?filters=type.Institution&query=fix'));
  });

  it('manages tiers for a consortium and picks them for any other entry', async () => {
    const { unmount } = renderDirectory(['/directory/entries/e1/tiers']);
    expect(await screen.findByRole('button', { name: 'ui-rsdir.tiers.add' })).toBeInTheDocument();
    expect(mockOkapi.calledUrls()).toContain('directory/tiers?limit=1000');
    expect(sectionLink('tiers')).toHaveAttribute('aria-current', 'page');
    unmount();

    mockOkapi.setResponses(responses({
      'directory/entries/by-id/e1': { ...entry, type: 'Consortium' },
    }));
    renderDirectory(['/directory/entries/e1/tiers']);
    expect(await screen.findByRole('button', { name: 'ui-rsdir.add' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'ui-rsdir.tiers.add' })).not.toBeInTheDocument();
  });

  it('loads all available networks when picking entry memberships', async () => {
    renderDirectory(['/directory/entries/e1/networks']);

    expect(await screen.findByRole('button', { name: 'ui-rsdir.networks.add' })).toBeInTheDocument();
    expect(mockOkapi.calledUrls()).toContain('directory/networks?limit=1000');
  });

  const priorityFixtures = (overrides = {}) => responses({
    'directory/entries/by-id/e1/networks': { items: [
      { id: 'n1', name: 'Alpha network', priority: 7 },
      { id: 'n2', name: 'Beta network', priority: -8 },
      { id: 'n3', name: 'Gamma network', priority: 0 },
    ] },
    'directory/networks': [{ id: 'n4', name: 'Available network' }],
    'directory/entry-networks': { items: [
      { id: 'm1', entry: 'e1', network: 'n1', priority: 7 },
      { id: 'm2', entry: 'e1', network: 'n2', priority: -8 },
      { id: 'm3', entry: 'e1', network: 'n3', priority: 0 },
    ] },
    ...overrides,
  });
  const networkTable = () => within(document.getElementById('entry-networks-list'));
  const editPriority = async () => {
    const button = await screen.findByRole('button', { name: 'ui-rsdir.network.priority.edit' });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    return screen.getByRole('spinbutton', { name: 'ui-rsdir.network.priority.forNetwork' });
  };
  const singlePriorityFixtures = (overrides = {}) => priorityFixtures({
    'directory/entries/by-id/e1/networks': [{ id: 'n1', name: 'Alpha network', priority: 7 }],
    ...overrides,
  });

  it('displays membership priorities and sorts them numerically', async () => {
    mockOkapi.setResponses(priorityFixtures());
    renderDirectory(['/directory/entries/e1/networks']);

    await screen.findByText('Alpha network');
    const table = networkTable();
    expect(table.getByText('7')).toBeInTheDocument();
    expect(table.getByText('-8')).toBeInTheDocument();
    expect(table.getByText('0')).toBeInTheDocument();
    const order = () => table.getAllByRole('row').slice(1).map(row => row.cells[0].textContent);
    expect(order()).toEqual(['Alpha network', 'Beta network', 'Gamma network']);
    fireEvent.click(table.getByRole('button', { name: 'ui-rsdir.network.priority' }));
    expect(order()).toEqual(['Beta network', 'Gamma network', 'Alpha network']);
    fireEvent.click(table.getByRole('button', { name: 'ui-rsdir.network.priority' }));
    expect(order()).toEqual(['Alpha network', 'Gamma network', 'Beta network']);
  });

  it.each(['0', '-8', '2147483647', '-2147483648'])('adds a network with priority %s and resets the fields', async value => {
    mockOkapi.setResponses(priorityFixtures());
    renderDirectory(['/directory/entries/e1/networks']);

    const input = await screen.findByRole('spinbutton', { name: 'ui-rsdir.network.priority' });
    expect(input).toHaveValue(0);
    fireEvent.change(screen.getByLabelText('ui-rsdir.networks.available'), { target: { value: 'n4' } });
    if (value !== '0') fireEvent.change(input, { target: { value } });
    fireEvent.click(screen.getByRole('button', { name: 'ui-rsdir.networks.add' }));
    await waitFor(() => expect(mockOkapi.post).toHaveBeenCalledWith(
      'directory/entries/by-id/e1/networks', { json: { id: 'n4', priority: Number(value) } }
    ));
    await waitFor(() => expect(input).toHaveValue(0));
    expect(screen.getByLabelText('ui-rsdir.networks.available')).toHaveValue('');
  });

  it.each(['', '1.5', '2147483648', '-2147483649'])('rejects invalid priority %s when adding and editing', async value => {
    mockOkapi.setResponses(singlePriorityFixtures());
    renderDirectory(['/directory/entries/e1/networks']);

    const addInput = await screen.findByRole('spinbutton', { name: 'ui-rsdir.network.priority' });
    fireEvent.change(screen.getByLabelText('ui-rsdir.networks.available'), { target: { value: 'n4' } });
    fireEvent.change(addInput, { target: { value } });
    expect(screen.getByRole('button', { name: 'ui-rsdir.networks.add' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'ui-rsdir.networks.add' }));
    expect(mockOkapi.post).not.toHaveBeenCalled();

    const input = await editPriority();
    fireEvent.change(input, { target: { value } });
    expect(screen.getByRole('button', { name: 'ui-rsdir.network.priority.save' })).toBeDisabled();
    expect(screen.getAllByText('ui-rsdir.network.priority.invalid')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'ui-rsdir.network.priority.save' }));
    expect(mockOkapi.patch).not.toHaveBeenCalled();
  });

  it.each(['0', '-8', '2147483647', '-2147483648'])('updates priority %s using the membership ID and refreshes the list', async value => {
    mockOkapi.setResponses(singlePriorityFixtures());
    renderDirectory(['/directory/entries/e1/networks']);

    const input = await editPriority();
    expect(input).toHaveValue(7);
    expect(screen.getByRole('button', { name: 'ui-rsdir.network.priority.save' })).toBeDisabled();
    fireEvent.change(input, { target: { value } });
    mockOkapi.setResponses(singlePriorityFixtures({
      'directory/entries/by-id/e1/networks': [{ id: 'n1', name: 'Alpha network', priority: Number(value) }],
      'directory/entry-networks': { items: [{ id: 'm1', entry: 'e1', network: 'n1', priority: Number(value) }] },
    }));
    mockOkapi.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'ui-rsdir.network.priority.save' }));
    await waitFor(() => expect(mockOkapi.patch).toHaveBeenCalledWith(
      'directory/entry-networks/m1', { json: { priority: Number(value) } }
    ));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'ui-rsdir.network.priority.save' })).not.toBeInTheDocument());
    expect(networkTable().getByText(value)).toBeInTheDocument();
    expect(mockOkapi.calledUrls()).toContain('directory/entry-networks?q=entry%3De1&limit=1000&offset=0');
    expect(mockOkapi.calledUrls()).toContain('directory/entries/by-id/e1/networks');
    expect(mockOkapi.calledUrls()).toContain('directory/entries/by-id/e1');
    expect(mockOkapi.calledUrls().some(url => url.startsWith('directory/entries?'))).toBe(true);
    expect(sendCallout).toHaveBeenCalledWith(expect.objectContaining({ type: 'success' }));
  });

  it('cancels a priority edit without updating and only permits one edit at a time', async () => {
    mockOkapi.setResponses(priorityFixtures());
    renderDirectory(['/directory/entries/e1/networks']);
    await screen.findByText('Alpha network');
    const buttons = screen.getAllByRole('button', { name: 'ui-rsdir.network.priority.edit' });
    await waitFor(() => expect(buttons[0]).toBeEnabled());
    fireEvent.click(buttons[0]);
    expect(buttons[1]).toBeDisabled();
    expect(document.getElementById('clickable-delete-network-n1')).toBeDisabled();
    fireEvent.change(screen.getByRole('spinbutton', { name: 'ui-rsdir.network.priority.forNetwork' }), { target: { value: '9' } });
    fireEvent.click(screen.getByRole('button', { name: 'ui-rsdir.network.priority.cancel' }));
    expect(mockOkapi.patch).not.toHaveBeenCalled();
    expect(networkTable().getByText('7')).toBeInTheDocument();
    expect(buttons[1]).toBeEnabled();
  });

  it.each([true, false])('handles a refreshed network list with edited network removed: %s', async removed => {
    mockOkapi.setResponses(priorityFixtures());
    const { queryClient } = renderDirectory(['/directory/entries/e1/networks']);
    await screen.findByText('Alpha network');
    const edit = document.getElementById('clickable-edit-network-priority-n1');
    await waitFor(() => expect(edit).toBeEnabled());
    fireEvent.click(edit);
    fireEvent.change(screen.getByRole('spinbutton', { name: 'ui-rsdir.network.priority.forNetwork' }), { target: { value: '9' } });

    mockOkapi.setResponses(priorityFixtures({
      'directory/entries/by-id/e1/networks': { items: [
        ...(removed ? [] : [{ id: 'n1', name: 'Alpha network', priority: 7 }]),
        { id: 'n2', name: 'Beta network', priority: -8 },
      ] },
    }));
    await act(async () => {
      await queryClient.invalidateQueries(['directory/entries/by-id/e1/networks']);
    });

    const otherEdit = document.getElementById('clickable-edit-network-priority-n2');
    if (removed) {
      expect(screen.queryByText('Alpha network')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'ui-rsdir.network.priority.cancel' })).not.toBeInTheDocument();
      expect(otherEdit).toBeEnabled();
      fireEvent.click(otherEdit);
      expect(screen.getByRole('spinbutton', { name: 'ui-rsdir.network.priority.forNetwork' })).toHaveValue(-8);
    } else {
      expect(screen.getByRole('spinbutton', { name: 'ui-rsdir.network.priority.forNetwork' })).toHaveValue(9);
      expect(screen.getByRole('button', { name: 'ui-rsdir.network.priority.cancel' })).toBeInTheDocument();
      expect(otherEdit).toBeDisabled();
    }
    expect(mockOkapi.patch).not.toHaveBeenCalled();
  });

  it('prevents duplicate priority saves while the request is pending', async () => {
    mockOkapi.setResponses(singlePriorityFixtures());
    renderDirectory(['/directory/entries/e1/networks']);
    const input = await editPriority();
    fireEvent.change(input, { target: { value: '9' } });
    let finishSave;
    mockOkapi.patch.mockImplementationOnce(() => new Promise(resolve => { finishSave = resolve; }));
    const save = screen.getByRole('button', { name: 'ui-rsdir.network.priority.save' });
    fireEvent.click(save);
    await waitFor(() => expect(save).toBeDisabled());
    expect(input).toBeDisabled();
    expect(screen.getByRole('button', { name: 'ui-rsdir.network.priority.cancel' })).toBeDisabled();
    fireEvent.click(save);
    expect(mockOkapi.patch).toHaveBeenCalledTimes(1);
    finishSave({});
    await waitFor(() => expect(screen.queryByRole('button', { name: 'ui-rsdir.network.priority.save' })).not.toBeInTheDocument());
  });

  it('disables editing when a network has no matching membership ID', async () => {
    mockOkapi.setResponses(singlePriorityFixtures({ 'directory/entry-networks': { items: [] } }));
    renderDirectory(['/directory/entries/e1/networks']);
    const button = await screen.findByRole('button', { name: 'ui-rsdir.network.priority.edit' });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(screen.queryByRole('button', { name: 'ui-rsdir.network.priority.save' })).not.toBeInTheDocument();
    expect(mockOkapi.patch).not.toHaveBeenCalled();
  });

  it('retains a failed priority edit for retry', async () => {
    mockOkapi.setResponses(singlePriorityFixtures());
    renderDirectory(['/directory/entries/e1/networks']);
    const input = await editPriority();
    fireEvent.change(input, { target: { value: '-4' } });
    // Shaped like the stripes-reshare client's error: the server's message, plus the response.
    mockOkapi.patch.mockRejectedValueOnce(Object.assign(new Error('Save failed'), {
      status: 400,
      response: { status: 400, statusText: 'Bad Request' },
    }));
    fireEvent.click(screen.getByRole('button', { name: 'ui-rsdir.network.priority.save' }));
    await waitFor(() => expect(sendCallout).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' })));
    const callout = within(renderWithRs(sendCallout.mock.calls.at(-1)[0].message).container);
    expect(callout.getByText('Save failed')).toBeInTheDocument();
    expect(callout.queryByText('Bad Request')).not.toBeInTheDocument();
    expect(input).toHaveValue(-4);
    await waitFor(() => expect(screen.getByRole('button', { name: 'ui-rsdir.network.priority.save' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'ui-rsdir.network.priority.save' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'ui-rsdir.network.priority.save' })).not.toBeInTheDocument());
    expect(mockOkapi.patch).toHaveBeenCalledTimes(2);
  });

  it('keeps networks visible when membership loading fails and disables editing', async () => {
    mockOkapi.setResponses(singlePriorityFixtures({
      'directory/entry-networks': () => { throw new Error('Membership lookup failed'); },
    }));
    renderDirectory(['/directory/entries/e1/networks']);
    expect(await screen.findByText('Alpha network')).toBeInTheDocument();
    expect((await screen.findByText('ui-rsdir.network.priority.load.error')).closest('[role="alert"]')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ui-rsdir.network.priority.edit' })).toBeDisabled();
    expect(networkTable().getByText('7')).toBeInTheDocument();
  });

  it('loads all membership pages and uses a membership from the second page', async () => {
    mockOkapi.setResponses(singlePriorityFixtures({
      'directory/entry-networks': url => (new URLSearchParams(url.split('?')[1]).get('offset') === '0'
        ? { items: Array.from({ length: 1000 }, (_, i) => ({ id: `other-${i}`, network: `other-${i}`, priority: 0 })) }
        : { items: [{ id: 'm1', entry: 'e1', network: 'n1', priority: 7 }] }),
    }));
    renderDirectory(['/directory/entries/e1/networks']);
    const input = await editPriority();
    expect(mockOkapi.calledUrls()).toContain('directory/entry-networks?q=entry%3De1&limit=1000&offset=1000');
    fireEvent.change(input, { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'ui-rsdir.network.priority.save' }));
    await waitFor(() => expect(mockOkapi.patch).toHaveBeenCalledWith(
      'directory/entry-networks/m1', { json: { priority: 2 } }
    ));
  });

  it.each(['loanConditions', 'availableCopyrightTypes', 'unfilledReasons', 'cancellationReasons'])(
    'adds a predefined pair to ILL %s using the published schema', async fieldName => {
      const user = userEvent.setup();
      const [code, defaultDesc] = Object.entries(
        directoryOpenApi.components.schemas.IllConfig.properties[fieldName]['x-default-data']
      )[0];
      renderDirectory(['/directory/entries/e1/illconfig']);
      await screen.findByText('1.5');
      expect(mockOkapi.patch).not.toHaveBeenCalled();
      fireEvent.click(document.getElementById(`edit-ill-config-${fieldName}`));
      const input = await screen.findByRole('combobox', { name: 'Add predefined' });
      await user.click(input);
      await user.click(await screen.findByRole('option', { name: name => name.startsWith(`${code}: ${defaultDesc}`) }));
      fireEvent.click(screen.getByRole('button', { name: 'Add selected' }));
      fireEvent.click(document.getElementById(`save-ill-config-${fieldName}`));
      await waitFor(() => expect(mockOkapi.patch).toHaveBeenCalledWith(
        'directory/entries/by-id/e1', { json: { illConfig: { [fieldName]: [{ code, defaultDesc }] } } }
      ));
      expect(screen.getByText('1.5')).toBeInTheDocument();
    }
  );

  it('selects and clears a default copyright object through the ILL route', async () => {
    const [code, defaultDesc] = Object.entries(
      directoryOpenApi.components.schemas.IllConfig.properties.defaultCopyrightType['x-default-data']
    )[0];
    const availableCopyrightTypes = [{ code, defaultDesc: 'Customized available description' }];
    let savedEntry = { ...entry, illConfig: { ...entry.illConfig, availableCopyrightTypes } };
    const saveEntry = async (_path, { json }) => {
      savedEntry = { ...savedEntry, illConfig: { ...savedEntry.illConfig, ...json.illConfig } };
      return { text: async () => JSON.stringify(savedEntry) };
    };
    mockOkapi.patch.mockImplementationOnce(saveEntry).mockImplementationOnce(saveEntry);
    mockOkapi.setResponses(responses({
      'directory/entries/by-id/e1': () => savedEntry,
    }));
    renderDirectory(['/directory/entries/e1/illconfig']);
    await screen.findByText('1.5');
    await waitFor(() => expect(document.getElementById('edit-ill-config-defaultCopyrightType')).toBeEnabled());
    fireEvent.click(document.getElementById('edit-ill-config-defaultCopyrightType'));
    const input = screen.getByRole('combobox', { name: 'defaultCopyrightType' });
    expect(within(input).getAllByRole('option').map(option => option.value)).toEqual(['', `code:${code}`]);
    fireEvent.change(input, { target: { value: `code:${code}` } });
    fireEvent.click(document.getElementById('save-ill-config-defaultCopyrightType'));
    await waitFor(() => expect(mockOkapi.patch).toHaveBeenCalledWith(
      'directory/entries/by-id/e1', { json: { illConfig: { defaultCopyrightType: { code, defaultDesc } } } }
    ));
    await waitFor(() => expect(document.getElementById('edit-ill-config-defaultCopyrightType')).toBeEnabled());
    expect(screen.getByText(`${code}: ${defaultDesc}`)).toBeInTheDocument();
    fireEvent.click(document.getElementById('edit-ill-config-defaultCopyrightType'));
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    fireEvent.click(document.getElementById('save-ill-config-defaultCopyrightType'));
    await waitFor(() => expect(mockOkapi.patch).toHaveBeenCalledWith(
      'directory/entries/by-id/e1', { json: { illConfig: { defaultCopyrightType: null } } }
    ));
    expect(screen.getByText('1.5')).toBeInTheDocument();
  });

  it('translates every removal warning message and clears the default with the available types in one save', async () => {
    const pairs = Object.entries(directoryOpenApi.components.schemas.IllConfig.properties.defaultCopyrightType['x-default-data'])
      .slice(0, 2).map(([code, defaultDesc]) => ({ code, defaultDesc }));
    let savedEntry = {
      ...entry,
      illConfig: { ...entry.illConfig, availableCopyrightTypes: pairs, defaultCopyrightType: pairs[0] },
    };
    mockOkapi.setResponses(responses({ 'directory/entries/by-id/e1': () => savedEntry }));
    mockOkapi.patch.mockImplementationOnce(async (_path, { json }) => {
      savedEntry = { ...savedEntry, illConfig: { ...savedEntry.illConfig, ...json.illConfig } };
      return { text: async () => JSON.stringify(savedEntry) };
    });
    renderDirectory(['/directory/entries/e1/illconfig'], { messages: {
      'ui-rsdir.illConfig.clearDefault.heading': 'Translated heading',
      'ui-rsdir.illConfig.clearDefault.message': 'Translated warning for {code}',
      'ui-rsdir.illConfig.clearDefault.confirm': 'Translated confirmation',
      'ui-rsdir.illConfig.clearDefault.discardChanges': 'Translated discard warning',
      'stripes-components.cancel': 'Translated cancellation',
    } });
    await screen.findByText('1.5');
    await waitFor(() => expect(document.getElementById('edit-ill-config-defaultCopyrightType')).toBeEnabled());
    fireEvent.click(document.getElementById('edit-ill-config-defaultCopyrightType'));
    fireEvent.change(screen.getByRole('combobox', { name: 'defaultCopyrightType' }), {
      target: { value: `code:${pairs[1].code}` },
    });
    fireEvent.click(document.getElementById('edit-ill-config-availableCopyrightTypes'));
    fireEvent.click(document.getElementById('remove-ill-config-availableCopyrightTypes-0'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(document.getElementById('save-ill-config-availableCopyrightTypes'));
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByText('Translated heading')).toBeInTheDocument();
    expect(dialog.getByText(`Translated warning for ${pairs[0].code}`)).toBeInTheDocument();
    expect(dialog.getByText('Translated discard warning')).toBeInTheDocument();
    expect(dialog.getByRole('button', { name: 'Translated confirmation' })).toBeInTheDocument();
    fireEvent.click(dialog.getByRole('button', { name: 'Translated cancellation' }));
    expect(mockOkapi.patch).not.toHaveBeenCalled();
    fireEvent.click(document.getElementById('save-ill-config-availableCopyrightTypes'));
    fireEvent.click(screen.getByRole('button', { name: 'Translated confirmation' }));
    await waitFor(() => expect(document.getElementById('edit-ill-config-availableCopyrightTypes')).toBeEnabled());
    expect(mockOkapi.patch).toHaveBeenCalledTimes(1);
    expect(mockOkapi.patch).toHaveBeenCalledWith('directory/entries/by-id/e1', {
      json: { illConfig: { availableCopyrightTypes: [pairs[1]], defaultCopyrightType: null } },
    });
    expect(savedEntry.illConfig.defaultCopyrightType).toBeNull();
    fireEvent.click(document.getElementById('edit-ill-config-defaultCopyrightType'));
    expect(screen.getByRole('combobox', { name: 'defaultCopyrightType' })).toHaveValue('');
    expect(screen.getByText('1.5')).toBeInTheDocument();
  });

  it.each(['deficit', 'proportional'])('views and changes the ILL load balancing policy from %s', async policy => {
    mockOkapi.setResponses(responses({
      'directory/entries/by-id/e1': { ...entry, illConfig: { ...entry.illConfig, loadBalancingPolicy: policy } },
    }));
    renderDirectory(['/directory/entries/e1/illconfig']);

    expect(await screen.findByText(policy)).toBeInTheDocument();
    fireEvent.click(document.getElementById('edit-ill-config-loadBalancingPolicy'));
    const input = screen.getByRole('combobox', { name: 'loadBalancingPolicy' });
    expect(input).toHaveValue(policy);
    expect(within(input).getAllByRole('option').map(option => option.value)).toEqual(['', 'deficit', 'proportional']);

    const nextPolicy = policy === 'deficit' ? 'proportional' : 'deficit';
    fireEvent.change(input, { target: { value: nextPolicy } });
    fireEvent.click(document.getElementById('save-ill-config-loadBalancingPolicy'));
    await waitFor(() => expect(mockOkapi.patch).toHaveBeenCalledWith(
      'directory/entries/by-id/e1',
      { json: { illConfig: { loadBalancingPolicy: nextPolicy } } }
    ));
    expect(await screen.findByText(nextPolicy)).toBeInTheDocument();
    expect(screen.getByText('1.5')).toBeInTheDocument();
  });

  it('clears the ILL load balancing policy with null', async () => {
    mockOkapi.setResponses(responses({
      'directory/entries/by-id/e1': { ...entry, illConfig: { ...entry.illConfig, loadBalancingPolicy: 'deficit' } },
    }));
    renderDirectory(['/directory/entries/e1/illconfig']);

    await screen.findByText('deficit');
    fireEvent.click(document.getElementById('edit-ill-config-loadBalancingPolicy'));
    fireEvent.change(screen.getByRole('combobox', { name: 'loadBalancingPolicy' }), { target: { value: '' } });
    fireEvent.click(document.getElementById('save-ill-config-loadBalancingPolicy'));
    await waitFor(() => expect(mockOkapi.patch).toHaveBeenCalledWith(
      'directory/entries/by-id/e1',
      { json: { illConfig: { loadBalancingPolicy: null } } }
    ));
    expect(screen.getByText('1.5')).toBeInTheDocument();
  });

  it.each([undefined, null])('leaves an unset ILL load balancing policy unchanged (%s)', async policy => {
    mockOkapi.setResponses(responses({
      'directory/entries/by-id/e1': { ...entry, illConfig: { ...entry.illConfig, loadBalancingPolicy: policy } },
    }));
    renderDirectory(['/directory/entries/e1/illconfig']);

    await screen.findByText('1.5');
    expect(mockOkapi.patch).not.toHaveBeenCalled();
    fireEvent.click(document.getElementById('edit-ill-config-loadBalancingPolicy'));
    const input = screen.getByRole('combobox', { name: 'loadBalancingPolicy' });
    expect(input).toHaveValue('');
    fireEvent.change(input, { target: { value: 'deficit' } });
    fireEvent.click(document.getElementById('cancel-ill-config-loadBalancingPolicy'));
    expect(screen.queryByRole('combobox', { name: 'loadBalancingPolicy' })).not.toBeInTheDocument();
    expect(mockOkapi.patch).not.toHaveBeenCalled();
    fireEvent.click(document.getElementById('edit-ill-config-loadBalancingPolicy'));
    expect(screen.getByRole('combobox', { name: 'loadBalancingPolicy' })).toHaveValue('');
  });

  it('sets the ILL requester source and clears it with null', async () => {
    let savedEntry = entry;
    mockOkapi.setResponses(responses({ 'directory/entries/by-id/e1': () => savedEntry }));
    const saveEntry = async (_path, { json }) => {
      savedEntry = { ...savedEntry, illConfig: { ...savedEntry.illConfig, ...json.illConfig } };
      return { text: async () => JSON.stringify(savedEntry) };
    };
    mockOkapi.patch.mockImplementationOnce(saveEntry).mockImplementationOnce(saveEntry);
    renderDirectory(['/directory/entries/e1/illconfig']);

    await screen.findByText('1.5');
    fireEvent.click(document.getElementById('edit-ill-config-requesterSource'));
    const input = screen.getByRole('combobox', { name: 'requesterSource' });
    expect(within(input).getAllByRole('option').map(option => option.value)).toEqual(['', 'Patron', 'Staff']);
    fireEvent.change(input, { target: { value: 'Staff' } });
    fireEvent.click(document.getElementById('save-ill-config-requesterSource'));
    await waitFor(() => expect(mockOkapi.patch).toHaveBeenCalledWith(
      'directory/entries/by-id/e1',
      { json: { illConfig: { requesterSource: 'Staff' } } }
    ));
    await waitFor(() => expect(screen.queryByRole('combobox', { name: 'requesterSource' })).not.toBeInTheDocument());
    expect(screen.getByText('Staff')).toBeInTheDocument();

    fireEvent.click(document.getElementById('edit-ill-config-requesterSource'));
    fireEvent.change(screen.getByRole('combobox', { name: 'requesterSource' }), { target: { value: '' } });
    fireEvent.click(document.getElementById('save-ill-config-requesterSource'));
    await waitFor(() => expect(mockOkapi.patch).toHaveBeenLastCalledWith(
      'directory/entries/by-id/e1',
      { json: { illConfig: { requesterSource: null } } }
    ));
  });

  it('edits an optional non-negative minimum cost in the ILL configuration', async () => {
    renderDirectory(['/directory/entries/e1/illconfig']);

    expect(await screen.findByText('1.5')).toBeInTheDocument();
    expect(sectionLink('illConfig')).toHaveAttribute('aria-current', 'page');

    fireEvent.click(document.getElementById('edit-ill-config-minimumCost'));
    const input = screen.getByRole('spinbutton', { name: 'minimumCost' });
    expect(input).toHaveAttribute('min', '0');

    fireEvent.change(input, { target: { value: '-1' } });
    fireEvent.click(document.getElementById('save-ill-config-minimumCost'));
    expect(screen.getByText('Enter a value greater than or equal to 0.')).toBeInTheDocument();
    expect(mockOkapi.patch).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: '2.75' } });
    fireEvent.click(document.getElementById('save-ill-config-minimumCost'));
    await waitFor(() => expect(mockOkapi.patch).toHaveBeenCalledWith(
      'directory/entries/by-id/e1',
      { json: { illConfig: { minimumCost: 2.75 } } }
    ));
  });

  it.each([
    { label: 'accepts zero', value: '0', expected: 0 },
    { label: 'clears the value', value: '', expected: null },
  ])('$label for the ILL minimum cost', async ({ value, expected }) => {
    renderDirectory(['/directory/entries/e1/illconfig']);

    await screen.findByText('1.5');
    fireEvent.click(document.getElementById('edit-ill-config-minimumCost'));
    fireEvent.change(screen.getByRole('spinbutton', { name: 'minimumCost' }), { target: { value } });
    fireEvent.click(document.getElementById('save-ill-config-minimumCost'));
    await waitFor(() => expect(mockOkapi.patch).toHaveBeenCalledWith(
      'directory/entries/by-id/e1',
      { json: { illConfig: { minimumCost: expected } } }
    ));
  });

  it.each([
    { label: 'saves a non-negative integer', value: '25', expected: 25 },
    { label: 'clears the value', value: '', expected: null },
  ])('$label for the ILL maximum active requests per patron', async ({ value, expected }) => {
    renderDirectory(['/directory/entries/e1/illconfig']);

    expect(await screen.findByText('37')).toBeInTheDocument();
    fireEvent.click(document.getElementById('edit-ill-config-maxRequestsPerPatron'));
    const input = screen.getByRole('spinbutton', { name: 'maxRequestsPerPatron' });
    expect(input).toHaveAttribute('min', '0');

    fireEvent.change(input, { target: { value } });
    fireEvent.click(document.getElementById('save-ill-config-maxRequestsPerPatron'));
    await waitFor(() => expect(mockOkapi.patch).toHaveBeenCalledWith(
      'directory/entries/by-id/e1',
      { json: { illConfig: { maxRequestsPerPatron: expected } } }
    ));
  });

  it('edits the discovery item link template of a consortium', async () => {
    mockOkapi.setResponses(responses({
      'directory/entries/by-id/e1': { ...entry, type: 'Consortium', discoveryConfig: { queryUrl: 'https://discovery.example/search' } },
    }));
    renderDirectory(['/directory/entries/e1/discoveryconfig']);

    expect(await screen.findByText('https://discovery.example/search')).toBeInTheDocument();
    expect(sectionLink('discoveryConfig')).toHaveAttribute('aria-current', 'page');

    fireEvent.click(document.getElementById('edit-discovery-config-itemLinkTemplate'));
    fireEvent.change(screen.getByRole('textbox', { name: 'itemLinkTemplate' }), { target: { value: 'https://discovery.example/item/{itemid}' } });
    fireEvent.click(document.getElementById('save-discovery-config-itemLinkTemplate'));
    await waitFor(() => expect(mockOkapi.patch).toHaveBeenCalledWith(
      'directory/entries/by-id/e1',
      { json: { discoveryConfig: { itemLinkTemplate: 'https://discovery.example/item/{itemid}' } } }
    ));
  });

  it('shows a request ID prefix error on a rejected save and saves a corrected value', async () => {
    renderDirectory(['/directory/entries/e1/illconfig']);

    await screen.findByText('37');
    fireEvent.click(document.getElementById('edit-ill-config-requestIdPrefix'));
    const input = screen.getByRole('textbox', { name: 'requestIdPrefix' });

    mockOkapi.patch.mockRejectedValueOnce(Object.assign(new Error('Bad request'), { response: { status: 400 } }));
    fireEvent.change(input, { target: { value: 'abc-def' } });
    fireEvent.click(document.getElementById('save-ill-config-requestIdPrefix'));
    expect(await screen.findByText('Request ID prefix must be at most 32 letters and digits.')).toBeInTheDocument();

    mockOkapi.patch.mockResolvedValueOnce({ text: async () => '' });
    fireEvent.change(input, { target: { value: 'ABC123' } });
    fireEvent.click(document.getElementById('save-ill-config-requestIdPrefix'));
    await waitFor(() => expect(mockOkapi.patch).toHaveBeenLastCalledWith(
      'directory/entries/by-id/e1',
      { json: { illConfig: { requestIdPrefix: 'ABC123' } } }
    ));
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'requestIdPrefix' })).not.toBeInTheDocument());
    expect(sendCallout).toHaveBeenCalledWith(expect.objectContaining({ type: 'success' }));
  });

  it('lists reciprocal status instead of network priority for a consortium', async () => {
    mockOkapi.setResponses(responses({
      'directory/entries/by-id/e1': { ...entry, type: 'Consortium' },
      'directory/entries/by-id/e1/networks': [
        { id: 'n1', name: 'Reciprocal network', reciprocal: true },
        { id: 'n2', name: 'Paid network', reciprocal: false },
        { id: 'n3', name: 'Legacy network' },
      ],
    }));
    renderDirectory(['/directory/entries/e1/networks']);

    await screen.findByText('Reciprocal network');
    const table = within(document.getElementById('entry-owned-networks-list'));
    expect(table.getByRole('columnheader', { name: 'ui-rsdir.network.reciprocal' })).toBeInTheDocument();
    expect(table.queryByRole('columnheader', { name: 'ui-rsdir.network.priority' })).not.toBeInTheDocument();
    expect(table.getByText('ui-rsdir.boolean.true')).toBeInTheDocument();
    expect(table.getByText('ui-rsdir.boolean.false')).toBeInTheDocument();
    expect(table.getByText('ui-rsdir.network.reciprocal.unspecified')).toBeInTheDocument();
  });

  it('creates networks with an optional reciprocal value and no priority', async () => {
    mockOkapi.setResponses(responses({
      'directory/entries/by-id/e1': { ...entry, type: 'Consortium' },
    }));
    renderDirectory(['/directory/entries/e1/networks']);

    await waitFor(() => expect(document.getElementById('clickable-add-entry-owned-network')).toBeInTheDocument());
    fireEvent.click(document.getElementById('clickable-add-entry-owned-network'));
    expect(screen.queryByLabelText('ui-rsdir.network.priority')).not.toBeInTheDocument();
    fireEvent.change(await screen.findByLabelText(/ui-rsdir\.network\.name/), { target: { value: 'New reciprocal network' } });
    fireEvent.change(screen.getByLabelText('ui-rsdir.network.reciprocal'), { target: { value: 'true' } });
    fireEvent.click(screen.getByRole('button', { name: 'ui-rsdir.create' }));

    await waitFor(() => expect(mockOkapi.post).toHaveBeenCalledWith(
      'directory/networks',
      { json: { name: 'New reciprocal network', consortium: 'e1', reciprocal: true } }
    ));

    await waitFor(() => expect(document.getElementById('clickable-add-entry-owned-network')).toBeInTheDocument());
    fireEvent.click(document.getElementById('clickable-add-entry-owned-network'));
    fireEvent.change(await screen.findByLabelText(/ui-rsdir\.network\.name/), { target: { value: 'Unspecified network' } });
    fireEvent.click(screen.getByRole('button', { name: 'ui-rsdir.create' }));

    await waitFor(() => expect(mockOkapi.post).toHaveBeenLastCalledWith(
      'directory/networks',
      { json: { name: 'Unspecified network', consortium: 'e1' } }
    ));
  });

  it('edits only reciprocal, allows clearing it, and keeps the network name read-only', async () => {
    mockOkapi.setResponses(responses({
      'directory/entries/by-id/e1': { ...entry, type: 'Consortium' },
      'directory/entries/by-id/e1/networks': [
        { id: 'n1', name: 'Existing network', reciprocal: true },
      ],
    }));
    renderDirectory(['/directory/entries/e1/networks']);

    await screen.findByText('Existing network');
    fireEvent.click(document.getElementById('clickable-edit-network-n1'));
    expect(await screen.findByLabelText(/ui-rsdir\.network\.name/)).toBeDisabled();
    const reciprocal = screen.getByLabelText('ui-rsdir.network.reciprocal');
    expect(reciprocal).toHaveValue('true');
    fireEvent.change(reciprocal, { target: { value: 'false' } });
    fireEvent.click(screen.getByRole('button', { name: 'ui-rsdir.edit.submit' }));

    await waitFor(() => expect(mockOkapi.patch).toHaveBeenCalledWith(
      'directory/networks/n1',
      { json: { reciprocal: false } }
    ));

    await waitFor(() => expect(document.getElementById('clickable-edit-network-n1')).toBeInTheDocument());
    fireEvent.click(document.getElementById('clickable-edit-network-n1'));
    fireEvent.change(await screen.findByLabelText('ui-rsdir.network.reciprocal'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'ui-rsdir.edit.submit' }));

    await waitFor(() => expect(mockOkapi.patch).toHaveBeenLastCalledWith(
      'directory/networks/n1',
      { json: { reciprocal: null } }
    ));
  });

  it('lists, adds and removes the closures of an entry', async () => {
    renderDirectory(['/directory/entries/e1/closures']);

    expect(await screen.findByText('fixture-closure')).toBeInTheDocument();
    expect(sectionLink('closures')).toHaveAttribute('aria-current', 'page');

    fireEvent.click(screen.getByRole('button', { name: 'ui-rsdir.add' }));
    fireEvent.change(screen.getByLabelText(/ui-rsdir\.closure\.reason/), { target: { value: 'fixture-new-closure' } });
    fireEvent.change(screen.getByLabelText(/ui-rsdir\.closure\.startDate/), { target: { value: '2099-04-01' } });
    fireEvent.change(screen.getByLabelText(/ui-rsdir\.closure\.endDate/), { target: { value: '2099-04-03' } });
    fireEvent.click(screen.getByRole('button', { name: 'ui-rsdir.create' }));

    await waitFor(() => expect(mockOkapi.post).toHaveBeenCalledWith(
      'directory/closures',
      { json: { entry: 'e1', startDate: '2099-04-01', endDate: '2099-04-03', reason: 'fixture-new-closure' } }
    ));

    fireEvent.click(document.getElementById('clickable-delete-closure-c1'));
    await waitFor(() => expect(mockOkapi.delete).toHaveBeenCalledWith('directory/closures/c1'));
  });

  it('sorts closures by either date, newest first by default', async () => {
    renderDirectory(['/directory/entries/e1/closures']);
    expect(await screen.findByText('fixture-closure')).toBeInTheDocument();

    expect(closureOrder()).toEqual(['fixture-later-closure', 'fixture-closure']);
    expect(columnHeader('startDate')).toHaveAttribute('aria-sort', 'descending');

    fireEvent.click(screen.getByRole('button', { name: 'ui-rsdir.closure.endDate.column' }));
    expect(closureOrder()).toEqual(['fixture-closure', 'fixture-later-closure']);
    expect(columnHeader('endDate')).toHaveAttribute('aria-sort', 'descending');
    expect(columnHeader('startDate')).toHaveAttribute('aria-sort', 'none');

    fireEvent.click(screen.getByRole('button', { name: 'ui-rsdir.closure.startDate.column' }));
    expect(closureOrder()).toEqual(['fixture-later-closure', 'fixture-closure']);
    fireEvent.click(screen.getByRole('button', { name: 'ui-rsdir.closure.startDate.column' }));
    expect(closureOrder()).toEqual(['fixture-closure', 'fixture-later-closure']);
    expect(columnHeader('startDate')).toHaveAttribute('aria-sort', 'ascending');

    expect(screen.queryByRole('button', { name: 'ui-rsdir.closure.reason' })).not.toBeInTheDocument();
  });

  it('opens a closure for editing from its row button', async () => {
    renderDirectory(['/directory/entries/e1/closures']);
    expect(await screen.findByText('fixture-closure')).toBeInTheDocument();

    fireEvent.click(document.getElementById('clickable-edit-closure-c1'));
    expect(screen.getByLabelText(/ui-rsdir\.closure\.reason/)).toHaveValue('fixture-closure');

    fireEvent.click(screen.getByRole('button', { name: 'ui-rsdir.cancel' }));
    expect(screen.queryByLabelText(/ui-rsdir\.closure\.reason/)).not.toBeInTheDocument();
  });

  it('patches only the fields an edit changed and closes the modal', async () => {
    renderDirectory(['/directory/entries/e1/closures']);
    expect(await screen.findByText('fixture-closure')).toBeInTheDocument();

    fireEvent.click(document.getElementById('clickable-edit-closure-c1'));
    fireEvent.change(screen.getByLabelText(/ui-rsdir\.closure\.endDate/), { target: { value: '2099-06-08' } });
    fireEvent.click(screen.getByRole('button', { name: 'ui-rsdir.edit.submit' }));

    await waitFor(() => expect(mockOkapi.patch).toHaveBeenCalledWith(
      'directory/closures/c1',
      { json: { endDate: '2099-06-08' } }
    ));
    await waitFor(() => expect(screen.queryByLabelText(/ui-rsdir\.closure\.reason/)).not.toBeInTheDocument());
  });

  it('refuses an edit that ends a closure before it starts', async () => {
    renderDirectory(['/directory/entries/e1/closures']);
    expect(await screen.findByText('fixture-closure')).toBeInTheDocument();

    fireEvent.click(document.getElementById('clickable-edit-closure-c1'));
    fireEvent.change(screen.getByLabelText(/ui-rsdir\.closure\.endDate/), { target: { value: '2026-03-01' } });

    await waitFor(() => expect(screen.getByRole('button', { name: 'ui-rsdir.edit.submit' })).toBeDisabled());
    expect(mockOkapi.patch).not.toHaveBeenCalled();
  });

  it('creates an entry without a sections pane and opens the new entry', async () => {
    mockOkapi.setResponses(responses({
      'directory/entries/by-id/new-1': { id: 'new-1', name: 'fixture-new', type: 'Institution' },
    }));
    const { history } = renderDirectory(['/directory/entries?query=fix']);

    fireEvent.click(await screen.findByRole('button', { name: 'ui-rsdir.new' }));
    expect(at(history)).toBe('/directory/entries/create?filters=type.Institution&query=fix');
    const createHeading = await screen.findByRole('heading', { name: 'ui-rsdir.createEntry' });
    const createPane = within(createHeading.closest('section'));
    expect(querySectionLink('entry')).not.toBeInTheDocument();

    fireEvent.change(createPane.getByLabelText(/ui-rsdir\.entry\.name/), { target: { value: 'fixture-new' } });
    fireEvent.change(createPane.getByLabelText(/ui-rsdir\.entry\.type/), { target: { value: 'Institution' } });
    fireEvent.click(createPane.getByRole('button', { name: 'ui-rsdir.create' }));

    await waitFor(() => expect(mockOkapi.post).toHaveBeenCalledWith(
      'directory/entries',
      { json: expect.objectContaining({ name: 'fixture-new', type: 'Institution' }) }
    ));
    await waitFor(() => expect(at(history)).toBe('/directory/entries/new-1?filters=type.Institution&query=fix'));
    expect(await findSectionLink('entry')).toHaveAttribute('href', '/directory/entries/new-1?filters=type.Institution&query=fix');
  });

  it('filters settings cards across sections', async () => {
    const { history } = renderDirectory(['/directory/entries/e1/lmsconfig?query=fix'], {
      messages: { 'ui-rsdir.entry.settingsSearch.summary': '{count} matching' },
    });
    await screen.findByText('fixture-lms-address');
    const box = screen.getByRole('searchbox', { name: 'ui-rsdir.entry.settingsSearch.label' });
    const card = (prefix, field) => document.getElementById(`edit-${prefix}-${field}`);

    fireEvent.change(box, { target: { value: 'agency' } });
    expect(at(history)).toBe('/directory/entries/e1/lmsconfig?filters=type.Institution&query=fix&settingsQuery=agency');
    ['fromAgency', 'fromAgencyAuthentication', 'toAgency'].forEach(field => expect(card('lms-config', field)).toBeVisible());
    ['vendor', 'address'].forEach(field => expect(card('lms-config', field)).not.toBeVisible());
    expect(screen.getAllByText('Agency', { selector: 'mark' })).toHaveLength(3);
    expect(screen.getByRole('status')).toHaveTextContent('3 matching');

    fireEvent.click(screen.getByRole('link', { name: 'ui-rsdir.entry.section.illConfig 1 matching' }));
    await screen.findByText('1.5');
    expect(screen.getByRole('searchbox', { name: 'ui-rsdir.entry.settingsSearch.label' })).toHaveValue('agency');
    expect(card('ill-config', 'includeRequestingAgencyInfo')).toBeVisible();
    expect(card('ill-config', 'minimumCost')).not.toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('1 matching');

    fireEvent.click(screen.getByRole('button', { name: 'ui-rsdir.entry.settingsSearch.clear' }));
    expect(screen.getByRole('searchbox', { name: 'ui-rsdir.entry.settingsSearch.label' })).toHaveFocus();
    expect(at(history)).toBe('/directory/entries/e1/illconfig?filters=type.Institution&query=fix');
    expect(card('ill-config', 'minimumCost')).toBeVisible();
    expect(screen.queryAllByText('Agency', { selector: 'mark' })).toHaveLength(0);

    fireEvent.change(screen.getByRole('searchbox', { name: 'ui-rsdir.entry.settingsSearch.label' }), { target: { value: 'agency' } });
    fireEvent.click(document.getElementById('clickable-reset-all'));
    await waitFor(() => expect(history.location.search).not.toContain('query=fix'));
    expect(history.location.search).toContain('settingsQuery=agency');
  });

  it('shows section match counts and a message for empty results', async () => {
    renderDirectory(['/directory/entries/e1/catalogconfig?settingsQuery=agency'], {
      messages: {
        'ui-rsdir.entry.settingsSearch.summary': '{count} matching',
        'ui-rsdir.entry.settingsSearch.noMatchHere': 'Nothing here matches {query}',
      },
    });

    await screen.findByText('Nothing here matches agency');
    expect(screen.getByRole('link', { name: 'ui-rsdir.entry.section.lmsConfig 3 matching' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ui-rsdir.entry.section.catalogConfig 0 matching' })).toBeInTheDocument();
    expect(sectionLink('networks')).toBeInTheDocument();
  });

  it('keeps an open card visible after a refetch stops it matching', async () => {
    const marcEntry = { ...entry, catalogConfig: { holdingsFormat: { marc: { mainField: '852' } } } };
    mockOkapi.setResponses(responses({ 'directory/entries/by-id/e1': marcEntry }));
    const { queryClient } = renderDirectory(['/directory/entries/e1/catalogconfig?settingsQuery=mainField']);
    const card = () => document.getElementById('edit-catalog-config-holdingsFormat') ||
      document.getElementById('save-catalog-config-holdingsFormat');

    await waitFor(() => expect(card()).toBeVisible());
    fireEvent.click(card());
    mockOkapi.setResponses(responses({
      'directory/entries/by-id/e1': { ...entry, catalogConfig: { holdingsFormat: { opac: {} } } },
    }));
    await act(() => queryClient.invalidateQueries());
    await settleQueries(queryClient);
    expect(card()).toBeVisible();

    fireEvent.click(document.getElementById('cancel-catalog-config-holdingsFormat'));
    expect(card()).not.toBeVisible();
    expect(screen.getByText('ui-rsdir.entry.settingsSearch.noMatchHere')).toBeInTheDocument();
  });

  it('keeps an open card visible when the URL search changes', async () => {
    const { history } = renderDirectory(['/directory/entries/e1/illconfig']);
    await screen.findByText('1.5');
    fireEvent.click(document.getElementById('edit-ill-config-minimumCost'));

    act(() => history.push('/directory/entries/e1/illconfig?filters=type.Institution&settingsQuery=agency'));
    expect(document.getElementById('save-ill-config-minimumCost')).toBeVisible();

    fireEvent.click(document.getElementById('cancel-ill-config-minimumCost'));
    expect(document.getElementById('edit-ill-config-minimumCost')).not.toBeVisible();
  });
});

it('retains an active settings draft between cached list searches', async () => {
  mockOkapi.mockClear();
  mockOkapi.setResponses(responses());
  const { history } = renderDirectory(['/directory/entries/e1/lmsconfig?query=first']);
  await screen.findByText('fixture-lms-address');
  act(() => history.push('/directory/entries/e1/lmsconfig?query=second'));
  await waitFor(() => expect(at(history)).toBe('/directory/entries/e1/lmsconfig?filters=type.Institution&query=second'));
  await waitFor(() => expect(mockOkapi.calledUrls().filter(url => url.startsWith('directory/entries?'))).toHaveLength(2));
  await screen.findByText('fixture-lms-address');
  act(() => history.goBack());
  await screen.findByText('fixture-lms-address');
  fireEvent.click(document.getElementById('edit-lms-config-address'));
  fireEvent.change(document.getElementById('lms-config-address'), { target: { value: 'draft-address' } });
  act(() => history.goForward());
  await waitFor(() => expect(document.getElementById('lms-config-address')).toHaveValue('draft-address'));
  expect(at(history)).toBe('/directory/entries/e1/lmsconfig?filters=type.Institution&query=second');
  const listRequests = mockOkapi.calledUrls().filter(url => url.startsWith('directory/entries?'));
  expect(listRequests).toHaveLength(2);
  listRequests.forEach(url => expect(new URLSearchParams(url.split('?')[1]).get('cql')).toContain('type=="Institution"'));
});

it('retains an active settings draft while an uncached list search loads', async () => {
  let finishSearch;
  mockOkapi.mockClear();
  mockOkapi.setResponses(responses({
    'directory/entries': url => (url.includes('pending') ?
      new Promise(resolve => { finishSearch = resolve; }) : responses()['directory/entries']),
  }));
  const { history } = renderDirectory(['/directory/entries/e1/lmsconfig?query=first']);
  await screen.findByText('fixture-lms-address');
  fireEvent.click(document.getElementById('edit-lms-config-address'));
  fireEvent.change(document.getElementById('lms-config-address'), { target: { value: 'draft-address' } });
  act(() => history.push('/directory/entries/e1/lmsconfig?query=pending'));
  await waitFor(() => expect(finishSearch).toEqual(expect.any(Function)));
  expect(at(history)).toBe('/directory/entries/e1/lmsconfig?filters=type.Institution&query=pending');
  const listRequests = mockOkapi.calledUrls().filter(url => url.startsWith('directory/entries?'));
  expect(listRequests).toHaveLength(2);
  listRequests.forEach(url => expect(new URLSearchParams(url.split('?')[1]).get('cql')).toContain('type=="Institution"'));
  expect(document.getElementById('lms-config-address')).toHaveValue('draft-address');
  await act(async () => finishSearch(responses()['directory/entries']));
  expect(document.getElementById('lms-config-address')).toHaveValue('draft-address');
});
