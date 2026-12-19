import React from "react";
import RevisionEditor from "./RevisionEditor";
import RevisionHistory from "./RevisionHistory";
import DatasetUpload from "./DatasetUpload";

export default function ManageSection({ record, onChanged }) {
  return (
    <div className="space-y-8">
      <RevisionEditor record={record} onChanged={onChanged} />
      <RevisionHistory record={record} onChanged={onChanged} />
      <DatasetUpload record={record} onChanged={onChanged} />
    </div>
  );
}