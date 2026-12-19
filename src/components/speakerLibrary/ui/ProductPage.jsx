import React from "react";
import { ArrowLeft } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import CompletenessSummary from "./CompletenessSummary";
import SpecificationsSection from "./SpecificationsSection";
import EngineeringValuesSection from "./EngineeringValuesSection";
import DatasetsSection from "./DatasetsSection";
import ExportBar from "./ExportBar";
import ManageSection from "./ManageSection";
import StatusPill from "./StatusPill";
import { categoryLabel } from "../model/catalogue";

export default function ProductPage({ record, onBack, exports, onChanged }) {
  const { product, specifications, engineering, datasets, completeness, database } = record;
  return (
    <div className="space-y-5">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-sm font-semibold text-[#213428] hover:underline">
        <ArrowLeft className="h-4 w-4" /> Speaker Data Library
      </button>

      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-2xl font-bold text-[#1B1A1A]">{product.name}</h2>
          {product.roles.map((r) => <StatusPill key={r} tone="gray">{categoryLabel(r)}</StatusPill>)}
          {database.spec ? <StatusPill tone={database.spec.approval_status === "Approved" ? "green" : "amber"}>
            Database: {database.spec.approval_status || "status not stated"}
          </StatusPill> : <StatusPill tone="gray">No Speaker Database record</StatusPill>}
        </div>
        {product.variants.length > 1 ? (
          <p className="text-xs text-[#3E4349]">
            Consolidated from {product.variants.length} selector entries: {product.variants.map((v) => `${v.key} (${categoryLabel(v.entry.category)})`).join(", ")}. Each entry's own values are kept.
          </p>
        ) : null}
        <ExportBar exports={exports} product={product} hasDatasets={completeness.datasets_available > 0} />
      </header>

      <CompletenessSummary completeness={completeness} />

      <Tabs defaultValue="specifications">
        <TabsList>
          <TabsTrigger value="specifications">Product Specifications</TabsTrigger>
          <TabsTrigger value="engineering">Sound Proof Engineering Values</TabsTrigger>
          <TabsTrigger value="datasets">Acoustic Datasets</TabsTrigger>
          <TabsTrigger value="manage">Manage</TabsTrigger>
        </TabsList>
        <TabsContent value="specifications" className="pt-4"><SpecificationsSection specifications={specifications} /></TabsContent>
        <TabsContent value="engineering" className="pt-4"><EngineeringValuesSection engineering={engineering} /></TabsContent>
        <TabsContent value="datasets" className="pt-4"><DatasetsSection datasets={datasets} /></TabsContent>
        <TabsContent value="manage" className="pt-4"><ManageSection record={record} onChanged={onChanged} /></TabsContent>
      </Tabs>
    </div>
  );
}