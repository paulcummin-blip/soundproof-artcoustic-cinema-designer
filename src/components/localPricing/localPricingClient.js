import { base44 } from '@/api/base44Client';

export const MAX_FILE_BYTES = 10 * 1024 * 1024;

/** One call to the local-pricing service, with its own plain message on failure. */
export async function callLocalPricing(action, input = {}) {
  try {
    return (await base44.functions.invoke('localPricingRequest', { action, ...input })).data;
  } catch (e) {
    throw new Error(e?.response?.data?.error || 'Sound Proof could not be reached. Try again.');
  }
}

export function fileProblem(file) {
  if (!/\.(xlsx|csv|pdf)$/i.test(file.name)) return 'Attach an XLSX, CSV or PDF file.';
  if (file.size > MAX_FILE_BYTES) return 'Attach a file of up to 10 MB.';
  return file.size ? '' : 'That file is empty.';
}