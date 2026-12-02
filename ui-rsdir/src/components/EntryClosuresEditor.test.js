import React from 'react';
// Provided by the shared Stripes test environment.
// eslint-disable-next-line import/no-extraneous-dependencies
import { render, screen, within } from '@testing-library/react';
import EntryClosuresEditor from './EntryClosuresEditor';

const BRANCH = 'branch-id';
const INSTITUTION = 'institution-id';
const CONSORTIUM = 'consortium-id';

const branchEntry = {
  id: BRANCH,
  type: 'Branch',
  parent: INSTITUTION,
  closures: [
    { id: 'own', entry: BRANCH, startDate: '2026-01-01', endDate: '2026-01-02', reason: 'Own' },
    { id: 'from-institution', entry: INSTITUTION, startDate: '2026-02-01', endDate: '2026-02-02', reason: 'Institution' },
    { id: 'from-consortium', entry: CONSORTIUM, startDate: '2026-03-01', endDate: '2026-03-02', reason: 'Consortium' },
  ],
};

let mockEntry;
let mockIsConsortiumAdmin;

beforeEach(() => {
  mockEntry = branchEntry;
  mockIsConsortiumAdmin = true;
});

jest.mock('../hooks/useDirectoryPermissions', () => ({
  __esModule: true,
  default: () => ({ isConsortiumAdmin: mockIsConsortiumAdmin }),
}));

jest.mock('@projectreshare/stripes-reshare', () => ({
  useOkapiKy: () => jest.fn(),
  useOkapiQuery: () => ({ isSuccess: true, data: mockEntry }),
  SimpleTable: ({ columns, rows }) => (
    <table>
      <tbody>
        {rows.map(row => (
          <tr data-testid={row.id} key={row.id}>
            {columns.map(column => (
              <td key={column.key}>{column.render ? column.render(row) : row[column.key]}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  ),
}));

jest.mock('react-intl', () => {
  const messages = {
    'ui-rsdir.entryType.Institution': 'Institution',
    'ui-rsdir.entryType.Consortium': 'Consortium',
    'ui-rsdir.closure.inheritedFrom': 'Inherited from {type}',
    'ui-rsdir.closure.inheritedFromParent': 'Inherited from parent',
    'ui-rsdir.closure.source': 'Source',
  };
  const format = (id, values = {}) => (messages[id] || id).replace(/\{(\w+)\}/g, (match, key) => values[key] ?? match);
  return {
    FormattedMessage: ({ id, values }) => format(id, values),
    useIntl: () => ({ formatMessage: ({ id }, values) => format(id, values) }),
  };
});

jest.mock('react-query', () => ({
  useMutation: () => ({ mutate: jest.fn(), mutateAsync: jest.fn(), isLoading: false }),
  useQueryClient: () => ({ invalidateQueries: jest.fn() }),
}));

jest.mock('@folio/stripes/core', () => {
  const { createContext } = jest.requireActual('react');
  return { CalloutContext: createContext({ sendCallout: jest.fn() }) };
});

jest.mock('@folio/stripes/components', () => ({
  Button: ({ children }) => <button type="button">{children}</button>,
  Col: ({ children }) => <div>{children}</div>,
  FormattedUTCDate: ({ value }) => value,
  Icon: ({ icon }) => <svg data-icon={icon} />,
  IconButton: ({ icon, 'aria-label': ariaLabel }) => <button aria-label={ariaLabel} data-icon={icon} type="button" />,
  KeyValue: () => null,
  Layout: ({ children }) => <div>{children}</div>,
  Modal: () => null,
  ModalFooter: () => null,
  Row: ({ children }) => <div>{children}</div>,
}));

const actionButtons = rowId => within(screen.getByTestId(rowId)).queryAllByRole('button');

describe('EntryClosuresEditor', () => {
  it('offers edit and delete only on own closures and tags inherited ones with their source', () => {
    // The route id may differ in case from the id the server returns.
    render(<EntryClosuresEditor id={BRANCH.toUpperCase()} />);

    expect(actionButtons('own')).toHaveLength(2);
    expect(actionButtons('from-institution')).toHaveLength(0);
    expect(actionButtons('from-consortium')).toHaveLength(0);
    expect(screen.getByTestId('own')).not.toHaveTextContent('Inherited from');
    expect(screen.getByTestId('from-institution')).toHaveTextContent('Inherited from Institution');
    expect(screen.getByTestId('from-consortium')).toHaveTextContent('Inherited from Consortium');
  });

  it('shows inherited tags but no edit or delete buttons to non-admins', () => {
    mockIsConsortiumAdmin = false;
    render(<EntryClosuresEditor id={BRANCH} />);

    expect(actionButtons('own')).toHaveLength(0);
    expect(screen.getByTestId('from-institution')).toHaveTextContent('Inherited from Institution');
    expect(screen.getByTestId('from-consortium')).toHaveTextContent('Inherited from Consortium');
  });

  it('falls back to a generic source when the entry type does not settle it', () => {
    mockEntry = { ...branchEntry, type: undefined };
    render(<EntryClosuresEditor id={BRANCH} />);

    expect(screen.getByTestId('from-institution')).toHaveTextContent('Inherited from parent');
    expect(screen.getByTestId('from-consortium')).toHaveTextContent('Inherited from parent');
  });
});
