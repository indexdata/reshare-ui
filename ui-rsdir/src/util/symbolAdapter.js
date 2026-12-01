let nextSymbolKey = 0;

export const normalizeAuthority = value => (value || '').trim().toLowerCase();

const withEditorMetadata = (symbol, key, originalAuthority) => ({
  ...symbol,
  _editor: { key, originalAuthority },
});

// A stored symbol's row is keyed by the authority and symbol it was read with, so
// it keeps its React identity when server data refreshes.
export const apiSymbolsToFormSymbols = symbols => symbols?.map(symbol => withEditorMetadata(
  symbol,
  `stored-symbol:${symbol.authority}:${symbol.symbol}`,
  normalizeAuthority(symbol.authority)
));

export const createFormSymbol = () => withEditorMetadata(
  { authority: '', symbol: '' },
  `new-symbol:${nextSymbolKey++}`,
  null
);

export const formSymbolsToApiSymbols = symbols => symbols?.map(row => {
  const symbol = { ...row };

  delete symbol._editor;
  return symbol;
});
