import addressPluginGeneric from '@k-int/address-plugin-generic';
import addressPluginBritishIsles from '@k-int/address-plugin-british-isles';
import addressPluginNorthAmerica from '@k-int/address-plugin-north-america';
import {
  selectPluginCountry,
  apiAddressToFormAddress,
  apiAddressToDisplayComponents,
  apiAddressToPluginAddress,
  pluginAddressToApiAddress,
} from './addressAdapter';

describe('addressAdapter', () => {
  it('adds the k-int plugin fields to an API address before form registration', () => {
    const address = {
      type: 'Default',
      addressComponents: [
        { seq: 0, type: 'Thoroughfare', value: '123 Main Street' },
        { seq: 1, type: 'Locality', value: 'Springfield' },
        { seq: 2, type: 'AdministrativeArea', value: 'IL' },
        { seq: 3, type: 'PostalCode', value: '62701' },
        { seq: 4, type: 'Country', value: 'United States' },
        { seq: 5, type: 'CountryCode', value: 'US' },
      ],
    };

    expect(apiAddressToFormAddress(address, addressPluginGeneric)).toEqual({
      ...address,
      thoroughfare: '123 Main Street',
      locality: 'Springfield',
      administrativeArea: 'IL',
      postalCode: '62701',
      country: 'United States',
    });
  });

  it('converts API components to generic-plugin lines by type alone', () => {
    const pluginAddress = apiAddressToPluginAddress({
      type: 'Shipping',
      addressComponents: [
        { seq: 12, type: 'Thoroughfare', value: '123 Main Street' },
        { seq: 30, type: 'PostalCodeOrTown', value: 'Springfield' },
        { seq: 3, type: 'Other', value: 'Legacy line' },
        { seq: 13, type: 'Country', value: 'United States' },
        { seq: 14, type: 'CountryCode', value: 'US' },
      ],
    }, addressPluginGeneric);

    expect(pluginAddress).toEqual({
      addressLabel: 'Shipping',
      countryCode: 'generic',
      lines: [
        { type: { value: 'thoroughfare' }, value: '123 Main Street' },
        { type: { value: 'postalcodeortown' }, value: 'Springfield' },
        { type: { value: 'country' }, value: 'United States' },
      ],
    });
  });

  it('maps plugin fields to named component types in field order', () => {
    const apiAddress = pluginAddressToApiAddress({
      type: 'Default',
      department: 'Shipping',
      premise: 'Main Library',
      thoroughfare: '123 Main Street',
      postalCodeOrTown: 'Springfield',
      locality: 'Sangamon County',
      administrativeArea: 'IL',
      postalCode: '62701',
      postBox: 'PO Box 1',
      postOffice: 'Springfield Post Office',
      country: 'United States',
    }, addressPluginGeneric);

    expect(apiAddress.addressComponents).toEqual([
      { seq: 0, type: 'Department', value: 'Shipping' },
      { seq: 1, type: 'Premise', value: 'Main Library' },
      { seq: 2, type: 'Thoroughfare', value: '123 Main Street' },
      { seq: 3, type: 'PostalCodeOrTown', value: 'Springfield' },
      { seq: 4, type: 'Locality', value: 'Sangamon County' },
      { seq: 5, type: 'AdministrativeArea', value: 'IL' },
      { seq: 6, type: 'PostalCode', value: '62701' },
      { seq: 7, type: 'PostBox', value: 'PO Box 1' },
      { seq: 8, type: 'PostOffice', value: 'Springfield Post Office' },
      { seq: 9, type: 'Country', value: 'United States' },
    ]);
  });

  it('saves the country field as Country and keeps CountryCode unchanged', () => {
    const apiAddress = pluginAddressToApiAddress({
      type: 'Shipping',
      thoroughfare: 'Njalsgade 76',
      country: 'Denmark',
      addressComponents: [
        { seq: 2, type: 'Thoroughfare', value: 'Njalsgade 76' },
        { seq: 9, type: 'Country', value: 'Danmark' },
        { seq: 10, type: 'CountryCode', value: 'DK' },
      ],
    }, addressPluginGeneric);

    expect(apiAddress.addressComponents).toEqual([
      { seq: 2, type: 'Thoroughfare', value: 'Njalsgade 76' },
      { seq: 9, type: 'Country', value: 'Denmark' },
      { seq: 10, type: 'CountryCode', value: 'DK' },
    ]);
  });

  it('preserves unmatched and duplicate legacy components', () => {
    const apiAddress = pluginAddressToApiAddress({
      type: 'Other',
      thoroughfare: 'Updated street',
      addressComponents: [
        { seq: 20, type: 'Other', value: 'Unmapped value' },
        { seq: 4, type: 'Thoroughfare', value: 'Original street' },
        { seq: 5, type: 'Thoroughfare', value: 'Second street' },
      ],
    }, addressPluginGeneric);

    expect(apiAddress.addressComponents).toEqual([
      { seq: 4, type: 'Thoroughfare', value: 'Updated street' },
      { seq: 5, type: 'Thoroughfare', value: 'Second street' },
      { seq: 20, type: 'Other', value: 'Unmapped value' },
    ]);
  });

  it('removes a mapped component when its plugin field is cleared', () => {
    const apiAddress = pluginAddressToApiAddress({
      type: 'Billing',
      locality: '',
      addressComponents: [
        { seq: 1, type: 'Locality', value: 'Old locality' },
      ],
    }, addressPluginGeneric);

    expect(apiAddress.addressComponents).toEqual([]);
  });

  it('orders display components using the plugin field order', () => {
    const addressComponents = [
      { seq: 1, type: 'CountryCode', value: 'US' },
      { seq: 20, type: 'Thoroughfare', value: '123 Main Street' },
      { seq: 4, type: 'Locality', value: 'Springfield' },
      { seq: 5, type: 'AdministrativeArea', value: 'IL' },
      { seq: 6, type: 'PostalCode', value: '62701' },
    ];

    const displayed = apiAddressToDisplayComponents(
      { addressComponents },
      addressPluginGeneric.fieldOrder
    );

    expect(displayed.map(component => component.value)).toEqual([
      '123 Main Street',
      'Springfield',
      'IL',
      '62701',
      'US',
    ]);
    expect(addressComponents.map(component => component.value)).toEqual([
      'US',
      '123 Main Street',
      'Springfield',
      'IL',
      '62701',
    ]);
  });

  it('converts North American address lines through the selected plugin', () => {
    const address = {
      type: 'Default',
      addressComponents: [
        { seq: 1, type: 'Premise', value: 'Main Library' },
        { seq: 2, type: 'Thoroughfare', value: '123 Main Street' },
        { seq: 4, type: 'Locality', value: 'Springfield' },
        { seq: 5, type: 'AdministrativeArea', value: 'IL' },
        { seq: 6, type: 'PostalCode', value: '62701' },
        { seq: 9, type: 'Country', value: 'United States' },
        { seq: 10, type: 'CountryCode', value: 'US' },
      ],
    };

    const formAddress = apiAddressToFormAddress(address, addressPluginNorthAmerica);

    expect(formAddress).toEqual(expect.objectContaining({
      addressLineOne: 'Main Library',
      addressLineTwo: '123 Main Street',
      country: 'United States',
      countryCode: 'US',
    }));
    expect(pluginAddressToApiAddress(formAddress, addressPluginNorthAmerica).addressComponents)
      .toEqual(address.addressComponents);
  });

  it('preserves components unsupported by the selected plugin', () => {
    const apiAddress = pluginAddressToApiAddress({
      type: 'Default',
      thoroughfare: '123 Main Street',
      locality: 'London',
      administrativeArea: 'London',
      postalCode: 'SW1A 1AA',
      country: 'UK',
      addressComponents: [
        { seq: 0, type: 'Department', value: 'Shipping department' },
      ],
    }, addressPluginBritishIsles);

    expect(apiAddress.addressComponents).toContainEqual(
      { seq: 0, type: 'Department', value: 'Shipping department' }
    );
  });

  it('orders named fields before Other and retains duplicates and legacy values', () => {
    const displayed = apiAddressToDisplayComponents({
      addressComponents: [
        { seq: 20, type: 'Other', value: 'Legacy note' },
        { seq: 8, type: 'PostOffice', value: 'Main post office' },
        { seq: 2, type: 'Thoroughfare', value: 'First street line' },
        { seq: 1, type: 'Thoroughfare', value: 'Second street line' },
        { seq: 30, type: 'Department', value: 'Shipping department' },
        { seq: 0, type: 'Other', value: 'Legacy department' },
        { seq: 21, type: 'Other', value: '' },
      ],
    }, addressPluginGeneric.fieldOrder);

    expect(displayed.map(component => component.value)).toEqual([
      'Shipping department',
      'Second street line',
      'First street line',
      'Main post office',
      'Legacy department',
      'Legacy note',
    ]);
  });

  describe('addresses saved by earlier builds', () => {
    const legacyAddress = {
      type: 'Shipping',
      addressComponents: [
        { seq: 0, type: 'Other', value: 'ILL Office' },
        { seq: 1, type: 'Other', value: 'Main Building' },
        { seq: 2, type: 'Thoroughfare', value: 'Njalsgade 76' },
        { seq: 3, type: 'Other', value: '2300 København S' },
        { seq: 7, type: 'Other', value: 'PO Box 1' },
        { seq: 8, type: 'Other', value: 'Central' },
        { seq: 9, type: 'CountryCode', value: 'DK' },
      ],
    };

    it('reads Other by seq when every component is at its earlier UI position', () => {
      expect(apiAddressToFormAddress(legacyAddress, addressPluginGeneric)).toEqual(expect.objectContaining({
        department: 'ILL Office',
        premise: 'Main Building',
        thoroughfare: 'Njalsgade 76',
        postalCodeOrTown: '2300 København S',
        postBox: 'PO Box 1',
        postOffice: 'Central',
        country: 'DK',
      }));
    });

    it('saves an earlier-layout address with named types', () => {
      const formAddress = apiAddressToFormAddress(legacyAddress, addressPluginGeneric);

      expect(pluginAddressToApiAddress(formAddress, addressPluginGeneric).addressComponents).toEqual([
        { seq: 0, type: 'Department', value: 'ILL Office' },
        { seq: 1, type: 'Premise', value: 'Main Building' },
        { seq: 2, type: 'Thoroughfare', value: 'Njalsgade 76' },
        { seq: 3, type: 'PostalCodeOrTown', value: '2300 København S' },
        { seq: 7, type: 'PostBox', value: 'PO Box 1' },
        { seq: 8, type: 'PostOffice', value: 'Central' },
        { seq: 9, type: 'CountryCode', value: 'DK' },
      ]);
    });

    it('displays an earlier-layout address in field order', () => {
      expect(apiAddressToDisplayComponents(legacyAddress, addressPluginGeneric.fieldOrder)
        .map(component => component.value)).toEqual([
        'ILL Office',
        'Main Building',
        'Njalsgade 76',
        '2300 København S',
        'PO Box 1',
        'Central',
        'DK',
      ]);
    });

    it('saves earlier-layout fields the plugin does not show under their named types', () => {
      const address = {
        type: 'Shipping',
        addressComponents: [
          { seq: 0, type: 'Other', value: 'ILL Office' },
          { seq: 0, type: 'Other', value: 'Second department' },
          { seq: 1, type: 'Other', value: 'Bodleian' },
          { seq: 2, type: 'Thoroughfare', value: 'Broad Street' },
          { seq: 3, type: 'Other', value: 'Oxford' },
          { seq: 7, type: 'Other', value: 'PO Box 1' },
        ],
      };

      const saved = pluginAddressToApiAddress({
        ...apiAddressToFormAddress(address, addressPluginBritishIsles),
        country: 'United Kingdom',
      }, addressPluginBritishIsles);

      expect(saved.addressComponents).toEqual([
        { seq: 0, type: 'Department', value: 'ILL Office' },
        { seq: 0, type: 'Department', value: 'Second department' },
        { seq: 1, type: 'Premise', value: 'Bodleian' },
        { seq: 2, type: 'Thoroughfare', value: 'Broad Street' },
        { seq: 3, type: 'PostalCodeOrTown', value: 'Oxford' },
        { seq: 7, type: 'PostBox', value: 'PO Box 1' },
        { seq: 9, type: 'Country', value: 'United Kingdom' },
      ]);
      expect(apiAddressToFormAddress(saved, addressPluginGeneric)).toEqual(expect.objectContaining({
        department: 'ILL Office',
        premise: 'Bodleian',
        postalCodeOrTown: 'Oxford',
        postBox: 'PO Box 1',
        country: 'United Kingdom',
      }));
    });

    it('keeps an address out of the earlier layout when a save clears the component that kept it out', () => {
      const formAddress = apiAddressToFormAddress({
        type: 'Shipping',
        addressComponents: [
          { seq: 0, type: 'Other', value: 'Mann Library' },
          { seq: 1, type: 'Thoroughfare', value: '237 Mann Dr' },
        ],
      }, addressPluginGeneric);

      let address = pluginAddressToApiAddress({ ...formAddress, thoroughfare: '' }, addressPluginGeneric);

      expect(address.addressComponents).toEqual([
        { seq: 10, type: 'Other', value: 'Mann Library' },
      ]);

      const reloaded = apiAddressToFormAddress(address, addressPluginGeneric);

      expect(reloaded.department).toBeUndefined();
      address = pluginAddressToApiAddress(reloaded, addressPluginGeneric);
      expect(address.addressComponents).toEqual([
        { seq: 10, type: 'Other', value: 'Mann Library' },
      ]);
    });

    it('keeps an Other the plugin does not show unchanged outside the earlier layout', () => {
      const saved = pluginAddressToApiAddress(apiAddressToFormAddress({
        type: 'Shipping',
        addressComponents: [
          { seq: 0, type: 'Other', value: 'Mann Library' },
          { seq: 1, type: 'Thoroughfare', value: '237 Mann Dr' },
        ],
      }, addressPluginBritishIsles), addressPluginBritishIsles);

      expect(saved.addressComponents).toContainEqual({ seq: 0, type: 'Other', value: 'Mann Library' });
    });

    it('saves an earlier-layout CountryCode holding a name as Country', () => {
      const address = {
        type: 'Shipping',
        addressComponents: [
          { seq: 2, type: 'Thoroughfare', value: 'Njalsgade 76' },
          { seq: 9, type: 'CountryCode', value: 'Denmark' },
        ],
      };
      const formAddress = apiAddressToFormAddress(address, addressPluginGeneric);

      expect(formAddress.country).toBe('Denmark');
      expect(pluginAddressToApiAddress(formAddress, addressPluginGeneric).addressComponents).toEqual([
        { seq: 2, type: 'Thoroughfare', value: 'Njalsgade 76' },
        { seq: 9, type: 'Country', value: 'Denmark' },
      ]);
    });

    it('upper-cases an earlier-layout two-letter CountryCode on save', () => {
      const address = {
        type: 'Shipping',
        addressComponents: [
          { seq: 2, type: 'Thoroughfare', value: 'Njalsgade 76' },
          { seq: 9, type: 'CountryCode', value: ' dk ' },
        ],
      };

      expect(pluginAddressToApiAddress(apiAddressToFormAddress(address, addressPluginGeneric), addressPluginGeneric)
        .addressComponents).toEqual([
        { seq: 2, type: 'Thoroughfare', value: 'Njalsgade 76' },
        { seq: 9, type: 'CountryCode', value: 'DK' },
      ]);
    });

    it('displays an earlier-layout CountryCode holding a name as the country', () => {
      const displayed = apiAddressToDisplayComponents({
        addressComponents: [
          { seq: 0, type: 'Other', value: 'ILL Office' },
          { seq: 2, type: 'Thoroughfare', value: 'Njalsgade 76' },
          { seq: 9, type: 'CountryCode', value: 'Denmark' },
        ],
      }, addressPluginGeneric.fieldOrder);

      expect(displayed.map(component => component.value)).toEqual([
        'ILL Office',
        'Njalsgade 76',
        'Denmark',
      ]);
    });

    it('does not read Other by seq when any component is elsewhere', () => {
      const address = {
        type: 'Shipping',
        addressComponents: [
          { seq: 0, type: 'Other', value: 'Mann Library' },
          { seq: 1, type: 'Thoroughfare', value: '237 Mann Dr' },
        ],
      };

      const formAddress = apiAddressToFormAddress(address, addressPluginGeneric);

      expect(formAddress.department).toBeUndefined();
      expect(pluginAddressToApiAddress(formAddress, addressPluginGeneric).addressComponents).toEqual([
        { seq: 0, type: 'Other', value: 'Mann Library' },
        { seq: 1, type: 'Thoroughfare', value: '237 Mann Dr' },
      ]);
    });

    it('keeps an address that is not in the earlier layout out of it across saves and reloads', () => {
      let address = {
        type: 'Shipping',
        addressComponents: [
          { seq: 0, type: 'Other', value: 'Mann Library' },
          { seq: 1, type: 'Thoroughfare', value: '237 Mann Dr' },
        ],
      };

      for (let round = 0; round < 2; round += 1) {
        const formAddress = apiAddressToFormAddress(address, addressPluginGeneric);

        expect(formAddress.department).toBeUndefined();
        address = pluginAddressToApiAddress(formAddress, addressPluginGeneric);
      }

      expect(address.addressComponents).toEqual([
        { seq: 0, type: 'Other', value: 'Mann Library' },
        { seq: 1, type: 'Thoroughfare', value: '237 Mann Dr' },
      ]);
    });
  });

  describe('an address with a CountryCode and no Country', () => {
    const address = {
      type: 'Shipping',
      addressComponents: [
        { seq: 1, type: 'Thoroughfare', value: '123 Main Street' },
        { seq: 5, type: 'CountryCode', value: 'US' },
      ],
    };

    it('shows the code in the country field', () => {
      expect(apiAddressToFormAddress(address, addressPluginGeneric).country).toBe('US');
    });

    it('does not save an unchanged code as a Country', () => {
      const formAddress = apiAddressToFormAddress(address, addressPluginGeneric);

      expect(pluginAddressToApiAddress(formAddress, addressPluginGeneric).addressComponents).toEqual([
        { seq: 1, type: 'Thoroughfare', value: '123 Main Street' },
        { seq: 5, type: 'CountryCode', value: 'US' },
      ]);
    });

    it('saves an edited country as a Country and keeps the code', () => {
      const formAddress = {
        ...apiAddressToFormAddress(address, addressPluginGeneric),
        country: 'United States',
      };

      expect(pluginAddressToApiAddress(formAddress, addressPluginGeneric).addressComponents).toEqual([
        { seq: 1, type: 'Thoroughfare', value: '123 Main Street' },
        { seq: 5, type: 'CountryCode', value: 'US' },
        { seq: 9, type: 'Country', value: 'United States' },
      ]);
    });

    it('displays the code in the country position', () => {
      const displayed = apiAddressToDisplayComponents({
        addressComponents: [
          { seq: 0, type: 'CountryCode', value: 'US' },
          { seq: 1, type: 'Other', value: 'Loading dock' },
          { seq: 2, type: 'Thoroughfare', value: '123 Main Street' },
        ],
      }, addressPluginGeneric.fieldOrder);

      expect(displayed.map(component => component.value)).toEqual([
        '123 Main Street',
        'US',
        'Loading dock',
      ]);
    });
  });

  it('displays the Country name and not the CountryCode when both exist', () => {
    const displayed = apiAddressToDisplayComponents({
      addressComponents: [
        { seq: 2, type: 'Thoroughfare', value: '123 Main Street' },
        { seq: 9, type: 'Country', value: 'United States' },
        { seq: 10, type: 'CountryCode', value: 'US' },
      ],
    }, addressPluginGeneric.fieldOrder);

    expect(displayed.map(component => component.value)).toEqual([
      '123 Main Street',
      'United States',
    ]);
  });

  describe('editing the country code through the country field', () => {
    const saveWithCountry = (address, country, plugin = addressPluginNorthAmerica) => (
      pluginAddressToApiAddress({ ...apiAddressToFormAddress(address, plugin), country }, plugin)
        .addressComponents
    );

    it('replaces a stored code with a different supported code typed in', () => {
      expect(saveWithCountry({
        type: 'Shipping',
        addressComponents: [
          { seq: 2, type: 'Thoroughfare', value: '24 Sussex Drive' },
          { seq: 9, type: 'CountryCode', value: 'US' },
        ],
      }, 'CA')).toEqual([
        { seq: 2, type: 'Thoroughfare', value: '24 Sussex Drive' },
        { seq: 9, type: 'CountryCode', value: 'CA' },
      ]);
    });

    it('replaces a country name and its code with a supported code typed in', () => {
      expect(saveWithCountry({
        type: 'Shipping',
        addressComponents: [
          { seq: 2, type: 'Thoroughfare', value: '123 Main Street' },
          { seq: 9, type: 'Country', value: 'Canada' },
          { seq: 10, type: 'CountryCode', value: 'CA' },
        ],
      }, 'US')).toEqual([
        { seq: 2, type: 'Thoroughfare', value: '123 Main Street' },
        { seq: 10, type: 'CountryCode', value: 'US' },
      ]);
    });

    it('saves a supported code typed in any case as an upper-case CountryCode', () => {
      expect(saveWithCountry({ type: 'Shipping', addressComponents: [] }, ' ca ')).toEqual([
        { seq: 9, type: 'CountryCode', value: 'CA' },
      ]);
    });

    it('saves a code the plugin does not support as a Country name', () => {
      expect(saveWithCountry({ type: 'Shipping', addressComponents: [] }, 'generic', addressPluginGeneric)).toEqual([
        { seq: 9, type: 'Country', value: 'generic' },
      ]);
    });

    it('removes a stored code shown in the country field when the field is cleared', () => {
      expect(saveWithCountry({
        type: 'Shipping',
        addressComponents: [
          { seq: 1, type: 'Thoroughfare', value: '123 Main Street' },
          { seq: 5, type: 'CountryCode', value: 'US' },
        ],
      }, '', addressPluginGeneric)).toEqual([
        { seq: 1, type: 'Thoroughfare', value: '123 Main Street' },
      ]);
    });

    it('removes the name and the code when the country field is cleared', () => {
      expect(saveWithCountry({
        type: 'Shipping',
        addressComponents: [
          { seq: 1, type: 'Thoroughfare', value: '123 Main Street' },
          { seq: 9, type: 'Country', value: 'United States' },
          { seq: 10, type: 'CountryCode', value: 'US' },
        ],
      }, '')).toEqual([
        { seq: 1, type: 'Thoroughfare', value: '123 Main Street' },
      ]);
    });
  });

  describe('selecting the plugin country', () => {
    const supportedCountries = addressPluginNorthAmerica.listOfSupportedCountries;

    it('prefers a supported code in the country field, ignoring case and space', () => {
      expect(selectPluginCountry([{ type: 'CountryCode', value: 'US' }], ' ca ', supportedCountries)).toBe('CA');
    });

    it('falls back to the stored code, ignoring case and space', () => {
      expect(selectPluginCountry([{ type: 'CountryCode', value: ' ca ' }], 'Canada', supportedCountries)).toBe('CA');
    });

    it('falls back to the first supported country', () => {
      expect(selectPluginCountry([], 'Canada', supportedCountries)).toBe('US');
    });
  });

  it('shows a stored code in place of a blank Country name and does not save it as a name', () => {
    const address = {
      type: 'Shipping',
      addressComponents: [
        { seq: 1, type: 'Thoroughfare', value: '123 Main Street' },
        { seq: 9, type: 'Country', value: '' },
        { seq: 10, type: 'CountryCode', value: 'US' },
      ],
    };
    const formAddress = apiAddressToFormAddress(address, addressPluginGeneric);

    expect(formAddress.country).toBe('US');
    expect(pluginAddressToApiAddress(formAddress, addressPluginGeneric).addressComponents).toEqual([
      { seq: 1, type: 'Thoroughfare', value: '123 Main Street' },
      { seq: 10, type: 'CountryCode', value: 'US' },
    ]);
  });

  describe('a Premise the North America plugin shows only beside a Thoroughfare', () => {
    const premiseOnly = {
      type: 'Shipping',
      addressComponents: [
        { seq: 1, type: 'Premise', value: 'Mann Library' },
        { seq: 4, type: 'Locality', value: 'Ithaca' },
      ],
    };

    it('keeps a premise-only address\'s Premise when saved unchanged', () => {
      const formAddress = apiAddressToFormAddress(premiseOnly, addressPluginNorthAmerica);

      expect(formAddress.addressLineOne).toBeUndefined();
      expect(pluginAddressToApiAddress(formAddress, addressPluginNorthAmerica).addressComponents).toEqual([
        { seq: 1, type: 'Premise', value: 'Mann Library' },
        { seq: 4, type: 'Locality', value: 'Ithaca' },
      ]);
    });

    it('keeps a premise-only address\'s Premise when a street is entered', () => {
      const formAddress = {
        ...apiAddressToFormAddress(premiseOnly, addressPluginNorthAmerica),
        addressLineOne: '237 Mann Dr',
      };

      expect(pluginAddressToApiAddress(formAddress, addressPluginNorthAmerica).addressComponents).toEqual([
        { seq: 1, type: 'Premise', value: 'Mann Library' },
        { seq: 2, type: 'Thoroughfare', value: '237 Mann Dr' },
        { seq: 4, type: 'Locality', value: 'Ithaca' },
      ]);
    });

    it('edits a Premise shown beside a Thoroughfare', () => {
      const formAddress = {
        ...apiAddressToFormAddress({
          type: 'Shipping',
          addressComponents: [
            { seq: 1, type: 'Premise', value: 'Mann Library' },
            { seq: 2, type: 'Thoroughfare', value: '237 Mann Dr' },
          ],
        }, addressPluginNorthAmerica),
        addressLineOne: 'Olin Library',
      };

      expect(pluginAddressToApiAddress(formAddress, addressPluginNorthAmerica).addressComponents).toEqual([
        { seq: 1, type: 'Premise', value: 'Olin Library' },
        { seq: 2, type: 'Thoroughfare', value: '237 Mann Dr' },
      ]);
    });
  });

  it('formats an address with no components as an empty list', () => {
    expect(apiAddressToDisplayComponents({}, addressPluginGeneric.fieldOrder)).toEqual([]);
  });
});
