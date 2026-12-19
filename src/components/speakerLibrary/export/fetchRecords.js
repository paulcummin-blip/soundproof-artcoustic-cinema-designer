// LIBRARY-02 — Speaker Database records, through the administrator-only backend function.
// The function verifies authorisation itself; a refusal here stops any export.

import { base44 } from "@/api/base44Client";

export async function fetchLibraryRecords() {
  const response = await base44.functions.invoke("readSpeakerLibraryRecords", {});
  const data = response?.data;
  if (!data?.ok) throw new Error(data?.error || "Speaker library records could not be read.");
  return data;
}

export function describeFetchError(error) {
  const status = error?.response?.status;
  if (status === 401 || status === 403) return "Administrator access is required.";
  return error?.response?.data?.error || error?.message || "Speaker Database records could not be read.";
}