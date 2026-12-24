/**
 * ProjectLibraryProposalsSection
 * -----------------------------
 * The active project's proposal assets.
 *
 * Only an EXPORTED proposal appears here, and what appears is the fixed PDF that
 * was issued — not the editable proposal. Drafts, editable revisions and
 * comparisons still being worked on are listed above it by the Library's
 * proposals panel, so a working document is never confused with an issued one.
 *
 * Each issued proposal states its latest PDF on the page; the older PDFs of the
 * same proposal are folded away below it, behind the Library's one archive
 * heading. A proposal with nothing superseded shows no archive heading at all.
 */

import React from 'react';
import { Presentation } from 'lucide-react';
import { REPORT_FONT_BODY } from '@/components/report/typography/reportTypography';
import ExportedDocumentRow from './ExportedDocumentRow';
import { sortNewestFirst } from './libraryFormat';
import LibraryArchiveSection from './LibraryArchiveSection';
import { describeDocumentVersions } from './libraryVersionLabels';
import {
  LIBRARY_SOURCE_STATE,
  groupArchivedDocuments,
  resolveExportLiveState,
} from './librarySourceStatus';

export default function ProjectLibraryProposalsSection({
  proposalExports = [],
  versionById = new Map(),
  versionNameById = new Map(),
}) {
  if (proposalExports.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16">
        <Presentation className="w-9 h-9 text-[#DCDBD6] mb-4" />
        <p className="text-sm text-[#8A8477] text-center max-w-md leading-relaxed" style={{ fontFamily: REPORT_FONT_BODY }}>
          No issued proposals yet. Export a proposal PDF from the proposal editor and it appears here.
        </p>
      </div>
    );
  }

  // Grouped by the proposal they were issued from, newest group first.
  const groups = [];
  // Newest document first: groups follow their newest PDF, rows follow their own
  // creation time.
  sortNewestFirst(proposalExports).forEach((entry) => {
    const { translation } = entry.record;
    const key = (translation && `${translation.document_id}:${translation.locale}`) || entry.record.source_record_id || entry.record.title || entry.record.id;
    let group = groups.find((candidate) => candidate.key === key);
    if (!group) {
      group = { key, title: entry.record.title || 'Proposal', rows: [] };
      groups.push(group);
    }
    group.rows.push(entry);
  });

  // One issued proposal PDF — its own version line and the state its source
  // holds. The newest export of a proposal is stated on the page; every earlier
  // export of the same proposal is an older issued PDF and sits in the archive.
  const renderRow = ({ record, superseded }) => {
    const versions = record.selected_version_ids || [];
    const version = versions.length >= 1 ? versionById.get(versions[0]) : null;
    // An issued proposal is an issued document: it states what it IS in
    // the same words the report exports use, and never borrows the
    // report vocabulary.
    const current = superseded
      ? { state: LIBRARY_SOURCE_STATE.SUPERSEDED, label: undefined }
      : resolveExportLiveState({ record, version });

    return (
      <ExportedDocumentRow
        key={record.id}
        record={record}
        versionText={describeDocumentVersions(record, versionNameById)}
        statusLabel={current.label}
        superseded={superseded}
      />
    );
  };

  return (
    <div className="space-y-12">
      {groups.map((group) => {
        const currentRows = group.rows.filter((entry) => !entry.superseded);
        const archivedRows = group.rows.filter((entry) => entry.superseded);

        return (
          <section key={group.key} data-proposal-group={group.key}>
            <div className="mb-4">
              <div className="text-[11px] uppercase tracking-[0.22em] text-[#A79E8C] mb-2">Issued proposal</div>
              <h2 className="text-xl text-[#1B1A1A]" style={{ fontFamily: REPORT_FONT_BODY }}>
                {group.title}
              </h2>
            </div>

            {currentRows.length > 0 && (
              <div className="border-t border-[#E5E1D8]">
                {currentRows.map(renderRow)}
              </div>
            )}

            {/* This proposal's older issued PDFs, behind the one archive heading.
                The current PDF above is never hidden by it, and a proposal whose
                earlier exports are all it has simply states them here. */}
            <LibraryArchiveSection
              className={currentRows.length > 0 ? 'mt-6' : 'mt-2'}
              groups={groupArchivedDocuments(archivedRows)}
              renderEntry={renderRow}
            />
          </section>
        );
      })}
    </div>
  );
}