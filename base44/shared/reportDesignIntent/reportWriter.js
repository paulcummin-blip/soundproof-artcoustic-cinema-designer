import { PREMIUM_WRITER, premiumWriter } from '../adiWriter/premiumWriter.js';

/** The Technical Report writes with the shared premium authority (ADI-WRITER-03A). */
export const REPORT_MODEL = PREMIUM_WRITER.model;

/** The report runner reads the draft text itself, so it is handed back unparsed. */
export function reportWriter(apiKey, fetchImpl = fetch) {
  return premiumWriter(apiKey, { fetchImpl, raw: true, label: 'Report writer' });
}