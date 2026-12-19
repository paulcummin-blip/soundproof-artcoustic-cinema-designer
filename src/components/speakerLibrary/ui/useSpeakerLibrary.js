import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { loadStaticSources } from "../model/sourceLoader";
import { buildCatalogue } from "../model/catalogue";
import { buildProductRecord } from "../model/buildProductRecord";
import { fetchLibraryRecords, describeFetchError } from "../export/fetchRecords";

export function useSpeakerLibrary() {
  const sourcesQuery = useQuery({ queryKey: ["speakerLibrary", "sources"], queryFn: loadStaticSources, staleTime: Infinity });
  const recordsQuery = useQuery({ queryKey: ["speakerLibrary", "records"], queryFn: fetchLibraryRecords, staleTime: 5 * 60 * 1000, retry: false });

  const sources = sourcesQuery.data || null;
  const products = useMemo(() => (sources ? buildCatalogue(sources) : []), [sources]);
  const records = useMemo(
    () => new Map(products.map((p) => [p.key, buildProductRecord(p, sources, recordsQuery.data)])),
    [products, sources, recordsQuery.data],
  );

  return {
    sources,
    products,
    records,
    loading: sourcesQuery.isLoading,
    loadError: sourcesQuery.error ? sourcesQuery.error.message : null,
    databaseNotice: recordsQuery.error ? describeFetchError(recordsQuery.error) : null,
    databaseLoading: recordsQuery.isLoading,
    databaseCounts: recordsQuery.data?.counts || null,
    refreshRecords: () => recordsQuery.refetch(),
  };
}