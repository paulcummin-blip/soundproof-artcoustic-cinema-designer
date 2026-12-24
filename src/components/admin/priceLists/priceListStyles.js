export const FIELD = 'mt-1 w-full rounded-lg border border-[#DCDBD6] bg-white px-3 py-2 text-sm outline-none focus:border-[#213428]';
export const CARD = 'rounded-xl border border-[#DCDBD6] bg-white p-5';
export const PRIMARY = 'rounded-lg bg-[#213428] px-4 py-2 text-sm font-semibold text-white disabled:opacity-40';
export const SECONDARY = 'rounded-lg border border-[#DCDBD6] bg-white px-3 py-2 text-sm font-semibold text-[#213428] disabled:opacity-40';

export const ROW_STATE = {
  ready: 'Matched',
  excluded: 'Left out',
  unmapped: 'Choose a product',
  missing_name: 'No product name',
  missing_price: 'No price',
  invalid_price: 'Price cannot be read',
  ambiguous_price: 'Price is unclear: thousands or decimals?',
  currency_conflict: 'Different currency',
  duplicate: 'Name appears more than once',
  same_product: 'Same product as another row',
  mapping_conflict: 'Name has two products',
  not_in_catalogue: 'Product is no longer available',
};

export const taxSummary = (list) => (list.tax_treatment === 'not_added'
  ? 'tax not included'
  : `${list.tax_treatment === 'inclusive' ? 'including' : 'before'} ${list.tax_rate_percent}% ${list.tax_label}`);