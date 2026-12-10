import React from 'react';
// Provided by the shared Stripes test environment.
// eslint-disable-next-line import/no-extraneous-dependencies
import { fireEvent, render, screen } from '@testing-library/react';
import { IntlProvider } from 'react-intl';
import { Form } from 'react-final-form';
import arrayMutators from 'final-form-arrays';
import addressPluginNorthAmerica from '@k-int/address-plugin-north-america';
import pluginTranslations from '@k-int/address-plugin-north-america/translations/ui-address-plugin-north-america/en';
import AddressesField from './AddressesField';
import { apiAddressesToFormAddresses } from '../util/addressAdapter';
import translations from '../../translations/ui-rsdir/en';

jest.mock('@folio/stripes-components/lib/Icon', () => require('@projectreshare/stripes-reshare/testing/iconMock').default);

jest.mock('@folio/stripes/components', () => {
  const Container = ({ children }) => <div>{children}</div>;

  return {
    Card: Container,
    Col: Container,
    Row: Container,
    IconButton: () => null,
    Button: ({ children, onClick }) => <button type="button" onClick={onClick}>{children}</button>,
    Select: () => null,
    TextField: jest.requireActual('@folio/stripes-components/lib/TextField').default,
  };
});

const prefixed = (prefix, messages) => Object.fromEntries(
  Object.entries(messages).map(([key, value]) => [`${prefix}.${key}`, value])
);

const messages = {
  ...prefixed('ui-rsdir', translations),
  ...prefixed('ui-address-plugin-north-america', pluginTranslations),
};

const renderAddresses = addresses => render(
  <IntlProvider locale="en" messages={messages}>
    <Form
      initialValues={{ addresses }}
      mutators={arrayMutators}
      onSubmit={jest.fn()}
    >
      {() => <AddressesField addressPlugin={addressPluginNorthAmerica} />}
    </Form>
  </IntlProvider>
);

const loadAddresses = addresses => renderAddresses(
  apiAddressesToFormAddresses(addresses, addressPluginNorthAmerica)
);

const changeCountry = value => fireEvent.change(
  screen.getByRole('textbox', { name: /Country/ }),
  { target: { value } }
);

describe('AddressesField', () => {
  it('selects the plugin country from the stored CountryCode when the country field holds a name', () => {
    loadAddresses([{
      type: 'Shipping',
      addressComponents: [
        { seq: 2, type: 'Thoroughfare', value: '24 Sussex Drive' },
        { seq: 9, type: 'Country', value: 'Canada' },
        { seq: 10, type: 'CountryCode', value: 'CA' },
      ],
    }]);

    expect(screen.getByRole('textbox', { name: /Province/ })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /State/ })).not.toBeInTheDocument();
  });

  it('selects the plugin country from a supported code in the country field when there is no CountryCode', () => {
    loadAddresses([{
      type: 'Shipping',
      addressComponents: [
        { seq: 2, type: 'Thoroughfare', value: '24 Sussex Drive' },
        { seq: 9, type: 'Country', value: 'CA' },
      ],
    }]);

    expect(screen.getByRole('textbox', { name: /Province/ })).toBeInTheDocument();

    changeCountry('US');
    expect(screen.getByRole('textbox', { name: /State/ })).toBeInTheDocument();

    changeCountry('CA');
    expect(screen.getByRole('textbox', { name: /Province/ })).toBeInTheDocument();
  });

  it('selects the plugin country from a supported code typed into a new address', () => {
    renderAddresses([]);

    fireEvent.click(screen.getByRole('button', { name: 'Add address' }));
    expect(screen.getByRole('textbox', { name: /State/ })).toBeInTheDocument();

    changeCountry('CA');
    expect(screen.getByRole('textbox', { name: /Province/ })).toBeInTheDocument();
  });

  it('switches from a stored CountryCode to a supported code typed into the country field', () => {
    loadAddresses([{
      type: 'Shipping',
      addressComponents: [
        { seq: 2, type: 'Thoroughfare', value: '24 Sussex Drive' },
        { seq: 9, type: 'CountryCode', value: 'US' },
      ],
    }]);

    expect(screen.getByRole('textbox', { name: /State/ })).toBeInTheDocument();

    changeCountry('ca');
    expect(screen.getByRole('textbox', { name: /Province/ })).toBeInTheDocument();
  });

  it('falls back to the first supported country when neither value is a supported code', () => {
    loadAddresses([{
      type: 'Shipping',
      addressComponents: [{ seq: 9, type: 'Country', value: 'Canada' }],
    }]);

    expect(screen.getByRole('textbox', { name: /State/ })).toBeInTheDocument();
  });
});
