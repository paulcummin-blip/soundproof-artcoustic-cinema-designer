import React from "react";
import { useSearchParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { useSpeakerLibrary } from "@/components/speakerLibrary/ui/useSpeakerLibrary";
import { useExports } from "@/components/speakerLibrary/ui/useExports";
import LibraryCatalogue from "@/components/speakerLibrary/ui/LibraryCatalogue";
import ProductPage from "@/components/speakerLibrary/ui/ProductPage";

// LIBRARY-02 — administrator-only, read-only Speaker Data Library.
// Route access is gated by AccessGate (master administrator). Every export and the
// Speaker Database read are additionally authorised by the backend function.
export default function AdminSpeakerDataLibrary() {
  const [params, setParams] = useSearchParams();
  const library = useSpeakerLibrary();
  const exports = useExports({ sources: library.sources, products: library.products });
  const selectedKey = params.get("product");
  const record = selectedKey ? library.records.get(selectedKey) : null;

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-6 py-8">
      <div>
        <h1 className="text-3xl font-bold text-[#1B1A1A]" style={{ fontFamily: "Didact Gothic, sans-serif" }}>Speaker Data Library</h1>
        <p className="mt-1 text-sm text-[#3E4349]">
          Administrator only. The engineering data Sound Proof holds for Artcoustic loudspeakers and subwoofers. Library revisions are stored as records only and never change a Sound Proof calculation.
        </p>
      </div>

      {library.databaseNotice ? (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">
          Speaker Database records could not be read ({library.databaseNotice}). Values from application sources are shown; exports are unavailable until the records can be read.
        </p>
      ) : null}

      {library.loading ? (
        <div className="flex items-center gap-2 py-12 text-sm text-neutral-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading the library</div>
      ) : library.loadError ? (
        <p className="text-sm text-red-700">The library could not be loaded: {library.loadError}</p>
      ) : record ? (
        <ProductPage record={record} exports={exports} onBack={() => setParams({})} onChanged={library.refreshRecords} />
      ) : (
        <>
          {selectedKey ? <p className="text-sm text-neutral-500">No product matches “{selectedKey}”.</p> : null}
          <LibraryCatalogue products={library.products} records={library.records} exports={exports} onOpen={(key) => setParams({ product: key })} />
        </>
      )}
    </div>
  );
}