import { useStripes } from '@folio/stripes/core';
import { useOkapiQuery } from '@projectreshare/stripes-reshare';

// A CQL string literal: backslash-escape quotes, backslashes and the masking characters.
const cqlString = value => `"${value.replace(/[\\"*?^]/g, '\\$&')}"`;

// The logged-in staff member's name from mod-users, looked up by the stored login
// name, for a requester whose Directory illConfig.requesterSource is Staff. A failed
// lookup or unknown user leaves the name blank for staff to type, so it never blocks
// the form. isSettled is true once there is nothing left to wait for.
const useStaffRequester = ({ enabled }) => {
  const username = useStripes().user?.user?.username;
  const active = !!enabled && !!username;
  const query = useOkapiQuery('users', {
    searchParams: { query: `username==${cqlString(username ?? '')}`, limit: '1' },
    enabled: active,
    staleTime: 5 * 60 * 1000,
    retry: false,
    useErrorBoundary: false,
    // The name matters only for the form's first render.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  // A disabled query keeps its cached data; once Staff mode is off it is not ours to use.
  const personal = active ? query.data?.users?.[0]?.personal : undefined;

  return {
    givenName: personal?.firstName || undefined,
    surname: personal?.lastName || undefined,
    isSettled: !active || query.isSuccess || query.isError,
  };
};

export default useStaffRequester;
