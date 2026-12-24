/**
 * issuedDocumentActions.js
 * ------------------------
 * Open and Download for a stored issued document.
 *
 * Issued documents are read-only: there is no delete and no overwrite here.
 * A privately stored file is signed for a short window at click time.
 */

import { base44 } from '@/api/base44Client';
import { verifyIssuedPdf } from './verifyIssuedPdf.js';
import { issuedReadRecovery } from './issuedReadRecovery.js';
import { isSharedProject, getSharedReadContext } from '@/components/state/sharedProjectStore';

export const readIssuedFile = issuedReadRecovery((name,body) => base44.functions.invoke(name,body), getSharedReadContext);

const NO_FILE_MESSAGE = 'This document is no longer available in storage.';

/** A short-lived URL for the stored file, or null when there is none. */
export async function resolveIssuedDocumentUrl(record, { expiresIn = 60, onReceipt } = {}) {
  if (!record) return null;
  if (record.sharedLibraryRecord || isSharedProject(record.project_id) ||
      (record.file_uri && record.document_operation_id && record.id)) {
    if (!record.id || !record.project_id || !record.version_id) return null;
    const result = await readIssuedFile({
      project_id: record.project_id, version_id: record.version_id, record_id: record.id,
    });
    if (record.issuedReceipt && (record.issuedReceipt.sha256 !== result?.data?.sha256 ||
        record.issuedReceipt.size !== result?.data?.size)) {
      throw new Error('The original PDF could not be confirmed. Reopen Documents & Assets.');
    }
    onReceipt?.({sha256:result?.data?.sha256,size:result?.data?.size});
    return result?.data?.signed_url || null;
  }
  if (record.file_uri) {
    const result = await base44.integrations.Core.CreateFileSignedUrl({
      file_uri: record.file_uri,
      expires_in: Number.isInteger(expiresIn) && expiresIn>0 ? Math.min(60,expiresIn) : 60,
    });
    return result?.signed_url || null;
  }
  return record.file_url || null;
}

/** Open the issued document in a new tab. */
export async function openIssuedDocument(record) {
  if (record?.issuedReceipt || record?.file_uri || record?.sharedLibraryRecord || (record && isSharedProject(record.project_id))) {
    const { blob } = await readPdfBytes(record);
    const objectUrl = URL.createObjectURL(blob);
    window.open(objectUrl, '_blank', 'noopener');
    setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
    return;
  }
  const url = await resolveIssuedDocumentUrl(record);
  if (!url) throw new Error(NO_FILE_MESSAGE);
  window.open(url, '_blank', 'noopener');
}

export async function readPdfBytes(record) {
  let receipt;
  const url = await resolveIssuedDocumentUrl(record,{onReceipt:value=>{receipt=value;}});
  if (!url) throw new Error(NO_FILE_MESSAGE);

  const response = await fetch(url,{credentials:'omit',cache:'no-store'});
  if (!response.ok) throw new Error(NO_FILE_MESSAGE);
  const blob=await response.blob();
  const verified=await verifyIssuedPdf(blob,receipt);
  if (record.issuedReceipt && !verified) throw new Error(NO_FILE_MESSAGE);
  return { blob, verified };
}

/** Download the issued document under the exact filename it was exported with. */
export async function downloadIssuedDocument(record) {
  const { blob, verified } = await readPdfBytes(record);
  const objectUrl = URL.createObjectURL(blob);

  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = record.filename || 'document.pdf';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 10000);
  return verified;
}