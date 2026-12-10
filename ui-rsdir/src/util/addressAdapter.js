// Each plugin field maps to its own Directory component type, which alone
// identifies the field. seq only orders components: a field keeps the seq of
// the component it replaces, and a new field gets the generic plugin's
// position from this table. CountryCode (an ISO 3166-1 alpha-2 code)
// is not a plugin field: it is kept unchanged on save and selects the plugin's
// country, while the free-text country field maps to Country.
const ADDRESS_FIELD_MAPPINGS = [
  { field: 'department', lineType: 'department', pluginType: 'Department', componentType: 'Department', seq: 0 },
  { field: 'premise', lineType: 'premise', pluginType: 'Premise', componentType: 'Premise', seq: 1 },
  { field: 'thoroughfare', lineType: 'thoroughfare', pluginType: 'Thoroughfare', componentType: 'Thoroughfare', seq: 2 },
  { field: 'postalCodeOrTown', lineType: 'postalcodeortown', pluginType: 'PostalCodeOrTown', componentType: 'PostalCodeOrTown', seq: 3 },
  { field: 'locality', lineType: 'locality', pluginType: 'Locality', componentType: 'Locality', seq: 4 },
  { field: 'administrativeArea', lineType: 'administrativearea', pluginType: 'AdministrativeArea', componentType: 'AdministrativeArea', seq: 5 },
  { field: 'postalCode', lineType: 'postalcode', pluginType: 'PostalCode', componentType: 'PostalCode', seq: 6 },
  { field: 'postBox', lineType: 'postbox', pluginType: 'PostBox', componentType: 'PostBox', seq: 7 },
  { field: 'postOffice', lineType: 'postoffice', pluginType: 'PostOffice', componentType: 'PostOffice', seq: 8 },
  { field: 'country', lineType: 'country', pluginType: 'Country', componentType: 'Country', seq: 9 },
];

const pluginFieldNames = new Set(ADDRESS_FIELD_MAPPINGS.map(({ field }) => field));
const pluginOnlyFieldNames = new Set([
  ...pluginFieldNames,
  'addressLabel',
  'addressLineOne',
  'addressLineTwo',
  'countryCode',
  'lines',
]);

// Earlier builds of this UI wrote department, premise, postal code or town,
// post box and post office as Other, identified by seq alone, at fixed
// positions. Directory migration 032 converts addresses laid out that way, but
// one saved by an earlier build after the migration ran is still in the old
// form. Only an address whose every component sits at its earlier UI position
// is read that way: other writers numbered Other lines differently, and those
// lines stay unrecognised. Saving such an address writes the named types.
const LEGACY_OTHER_SEQS = new Set([0, 1, 3, 7, 8]);
const LEGACY_NAMED_SEQS = {
  Thoroughfare: 2,
  Locality: 4,
  AdministrativeArea: 5,
  PostalCode: 6,
  CountryCode: 9,
};

const followsLegacyUiLayout = components => (
  components.length > 0 && components.every(component => (
    component.type === 'Other'
      ? LEGACY_OTHER_SEQS.has(component.seq)
      : LEGACY_NAMED_SEQS[component.type] === component.seq
  ))
);

// Saved components never follow the earlier layout while holding an Other:
// such an Other was not read by seq (an earlier-layout address has every
// recognized Other saved under its named type), so moving it past the
// reserved seqs keeps the next load from reading it as a field. This happens
// when a save drops the components that kept the address out of the layout,
// such as a cleared street. Every moved Other shifts by the same amount, so
// their order is kept, and Other is shown after the plugin fields anyway.
const LEGACY_SEQ_OFFSET = 10;

const leaveLegacyUiLayout = components => (
  followsLegacyUiLayout(components) && components.some(component => component.type === 'Other')
    ? components.map(component => (
      component.type === 'Other'
        ? { ...component, seq: component.seq + LEGACY_SEQ_OFFSET }
        : component
    ))
    : components
);

// Returns the field mapping for each component of an address. Other,
// CountryCode and unknown types have no mapping; they are displayed after the
// plugin fields and kept unchanged on save.
const componentMapper = (components = []) => {
  const legacyLayout = followsLegacyUiLayout(components);

  return component => {
    if (component.type === 'Other') {
      return legacyLayout
        ? ADDRESS_FIELD_MAPPINGS.find(mapping => mapping.seq === component.seq)
        : undefined;
    }

    return ADDRESS_FIELD_MAPPINGS.find(mapping => mapping.componentType === component.type);
  };
};

const COUNTRY_MAPPING = ADDRESS_FIELD_MAPPINGS.find(({ field }) => field === 'country');

const hasCountryName = components => (
  components.some(component => component.type === 'Country' && component.value)
);

// An address with a CountryCode but no Country name shows the code in the
// country field, so the field is not empty. Saving that value unchanged does
// not write it again as a Country name.
const countryCodeAsCountry = components => (
  hasCountryName(components)
    ? undefined
    : components.find(component => component.type === 'CountryCode' && component.value)?.value
);

// The value of an address's CountryCode component, if it has one.
export const apiCountryCode = address => (
  (address.addressComponents || []).find(component => component.type === 'CountryCode')?.value
);

const pluginCountryCode = (address, addressPlugin) => {
  const countryCode = apiCountryCode(address);
  const supportedCountries = addressPlugin?.listOfSupportedCountries || [];

  if (supportedCountries.includes(countryCode)) return countryCode;
  return supportedCountries[0] || countryCode;
};

export const apiAddressToPluginAddress = (address = {}, addressPlugin) => {
  const components = address.addressComponents || [];
  const mappingForComponent = componentMapper(components);
  const lines = components.map(component => {
    const mapping = mappingForComponent(component);

    if (!mapping) return null;

    return {
      type: { value: mapping.lineType },
      value: component.value,
    };
  }).filter(Boolean);
  const countryCode = countryCodeAsCountry(components);

  if (countryCode) {
    lines.push({ type: { value: COUNTRY_MAPPING.lineType }, value: countryCode });
  }

  return {
    addressLabel: address.type,
    countryCode: pluginCountryCode(address, addressPlugin),
    lines,
  };
};

export const apiAddressToFormAddress = (address = {}, addressPlugin) => ({
  ...address,
  ...addressPlugin.backendToFields(apiAddressToPluginAddress(address, addressPlugin)),
});

export const apiAddressesToFormAddresses = (addresses, addressPlugin) => (
  addresses?.map(address => apiAddressToFormAddress(address, addressPlugin))
);

export const pluginAddressToApiAddress = (address = {}, addressPlugin) => {
  const addressProperties = Object.keys(address).reduce((result, key) => {
    if (key !== 'addressComponents' && !pluginOnlyFieldNames.has(key)) {
      result[key] = address[key];
    }

    return result;
  }, {});

  const pluginAddress = addressPlugin.fieldsToBackend({
    ...apiAddressToPluginAddress(address, addressPlugin),
    ...address,
    addressLabel: address.type,
    countryCode: pluginCountryCode(address, addressPlugin),
  });

  const components = address.addressComponents || [];
  const mappingForComponent = componentMapper(components);
  const countryCode = countryCodeAsCountry(components);
  // The seq of the component each plugin field replaces. Keeping it, rather
  // than moving the field to its table position, stops a save from laying out
  // an address as earlier builds did when it was not, which would make the
  // next load read its Other components by seq.
  const fieldSeqs = new Map();
  const preservedComponents = components.flatMap(component => {
    const mapping = mappingForComponent(component);

    if (!mapping) return [component];
    if (
      !Number.isFinite(addressPlugin.fieldOrder[mapping.pluginType]) ||
      fieldSeqs.has(mapping.field)
    ) {
      // A field the plugin does not show, or a repeat, is kept. An Other read
      // by its earlier-layout seq is kept under its named type, so the saved
      // address no longer depends on that layout to be read correctly.
      return [component.type === 'Other' ? { ...component, type: mapping.componentType } : component];
    }

    fieldSeqs.set(mapping.field, component.seq);
    return [];
  });

  const pluginComponents = (pluginAddress.lines || [])
    .filter(line => line?.value)
    .map(line => {
      const mapping = ADDRESS_FIELD_MAPPINGS.find(candidate => (
        candidate.lineType === line.type?.value?.toLowerCase()
      ));

      if (!mapping) return null;
      if (mapping === COUNTRY_MAPPING && countryCode && line.value.trim() === countryCode.trim()) {
        return null;
      }

      return {
        seq: fieldSeqs.get(mapping.field) ?? mapping.seq,
        type: mapping.componentType,
        value: line.value,
      };
    })
    .filter(Boolean);

  return {
    ...addressProperties,
    addressComponents: leaveLegacyUiLayout([...pluginComponents, ...preservedComponents])
      .sort((left, right) => left.seq - right.seq),
  };
};

export const pluginAddressesToApiAddresses = (addresses, addressPlugin) => (
  addresses?.map(address => pluginAddressToApiAddress(address, addressPlugin))
);

// A CountryCode is shown in the country position when the address has no
// Country name, and left out when it has one.
export const apiAddressToDisplayComponents = (address = {}, fieldOrder = {}) => {
  const components = address.addressComponents || [];
  const mappingForComponent = componentMapper(components);
  const countryName = hasCountryName(components);

  return components
    .filter(component => !(countryName && component.type === 'CountryCode'))
    .map((component, index) => {
      const mapping = component.type === 'CountryCode'
        ? COUNTRY_MAPPING
        : mappingForComponent(component);
      const pluginOrder = mapping && fieldOrder[mapping.pluginType];

      return {
        component,
        index,
        pluginOrder: Number.isFinite(pluginOrder) ? pluginOrder : undefined,
      };
    })
    .filter(({ component }) => component.value)
    .sort((left, right) => {
      const leftIsRecognized = left.pluginOrder !== undefined;
      const rightIsRecognized = right.pluginOrder !== undefined;

      if (leftIsRecognized !== rightIsRecognized) return leftIsRecognized ? -1 : 1;
      if (leftIsRecognized && left.pluginOrder !== right.pluginOrder) {
        return left.pluginOrder - right.pluginOrder;
      }

      const sequenceDifference = (left.component.seq ?? Number.MAX_SAFE_INTEGER)
        - (right.component.seq ?? Number.MAX_SAFE_INTEGER);

      return sequenceDifference || left.index - right.index;
    })
    .map(({ component }) => component);
};

export { ADDRESS_FIELD_MAPPINGS };
