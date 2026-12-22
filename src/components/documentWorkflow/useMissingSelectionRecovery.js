import { useEffect, useRef, useState } from 'react';
import { readEngineeringPublishTrigger } from '@/components/engineering/engineeringPublishTrigger';
import { readPublicationAttempt } from '@/components/engineering/publicationAcknowledgementStore';

export function missingSelection(authority, versionId) {
  const { durable, completedBassAuthority: bass } = authority;
  if (!versionId || durable?.readState !== 'success' || durable.status !== 'not_calculated'
    || durable.version?.id !== versionId || durable.version.published_fingerprint || durable.publication
    || bass?.hydrationSettled !== true || bass.authorityStatus !== 'AUTHORITATIVE'
    || !bass.currentFingerprint || bass.currentFingerprint !== bass.contract?.job?.resultFingerprint) return null;
  return bass.currentFingerprint;
}

const busy = attempt => ['queued','publishing'].includes(attempt?.status);

// Ask the mounted designer to assemble current evidence once. Never replay
// the rejected payload, recalculate bass or create documents here.
export function useMissingSelectionRecovery(projectId, versionId, fingerprint, enabled, status) {
  const key = enabled && projectId && versionId && fingerprint
    ? [projectId, versionId, fingerprint].join('::') : null;
  const tried = useRef(null);
  const [refused, setRefused] = useState(null);
  const pending = busy({status});
  function request() {
    if (!key || busy(readPublicationAttempt(projectId, versionId))) return;
    tried.current = key;
    const accepted = readEngineeringPublishTrigger(projectId, versionId)?.({
      passive: true, missingOnly: true, bassFingerprint: fingerprint,
    });
    setRefused(accepted === true ? null : key);
  }
  useEffect(() => {
    if (!key || pending || tried.current === key) return;
    const timer = setTimeout(request, 3000);
    return () => clearTimeout(timer);
  }, [key, pending]);
  if (!key) return null;
  const waiting = pending || tried.current !== key;
  return {
    message: waiting ? 'Updating results…' : refused === key
      ? 'The current design assessment is incomplete. Check the bass target and RP22 results.'
      : 'Results for this version need updating.',
    retry: waiting ? null : request,
  };
}
