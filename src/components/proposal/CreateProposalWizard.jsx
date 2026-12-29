import DesignNotes from './wizard/DesignNotes';
import { isStrictMasterAdmin } from '@/lib/accountAccess';
import { proposalOwnerAccount } from './proposalOwnerAccount';
import { isSharedProject } from '@/components/state/sharedProjectStore';
import { documentEditingFields } from '@/components/state/documentEditingAuthority';
import { readProjectRecord } from '@/components/state/projectReadCache';
import { proposalVoice } from './proposalVoice.js';
import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { setActiveProjectId } from '@/components/state/project-session';
import { ArrowLeft } from 'lucide-react';
import { getProposalType, availableProposalTypes } from '@/components/proposal/proposalTypes';
import { withDocuments } from '@/components/projects/BriefFiles';
import { prepareProposalBrief } from './wizard/prepareProposalBrief';
import { describeRejection } from '../../../shared/clientBrief.js';
import ProjectSelectStep from '@/components/proposal/wizard/ProjectSelectStep';
import ProposalTypeStep from '@/components/proposal/wizard/ProposalTypeStep';
import VersionSelectStep from '@/components/proposal/wizard/VersionSelectStep';
import useCanonicalProjectVersions from '@/components/proposal/wizard/useCanonicalProjectVersions';
import ClientBriefStep from '@/components/proposal/wizard/ClientBriefStep';
import { useProjectBrief } from '@/components/projects/ClientBrief';
import { asBrief, unsafeLine } from '../../../shared/clientBrief.js';
import ClarificationStep from '@/components/proposal/wizard/ClarificationStep';
import GenerateStep, { GENERATION_PHASE } from '@/components/proposal/wizard/GenerateStep';
import { confirmProposalSectionsSaved } from '@/components/proposal/wizard/proposalHandoffAuthority';
import { useVersionedEngineeringSnapshot } from '@/components/proposal/engineeringAuthority/useVersionedEngineeringSnapshot';
import { buildSelectedVersionSnapshots } from '@/components/proposal/engineeringAuthority/buildSelectedVersionSnapshots';
import { useSelectedVersionSnapshots } from '@/components/proposal/engineeringAuthority/useSelectedVersionSnapshots';
import { useProposalReadiness } from '@/components/proposal/sourceAuthority/useProposalReadiness';
import { isReadinessRefusalMessage, resolveProposalReadinessGate } from '@/components/proposal/sourceAuthority/proposalReadinessAuthority';
import VersionReadinessTable from '@/components/proposal/sourceAuthority/VersionReadinessTable';
import useSpeakerDesignGeneration from '@/components/proposal/sourceAuthority/useSpeakerDesignGeneration';
import useEnsureSpeakerDesignDocuments from '@/components/proposal/sourceAuthority/useEnsureSpeakerDesignDocuments';
import ProposalPreparationPanel from '@/components/proposal/preparation/ProposalPreparationPanel';
import useProposalPreparation from '@/components/proposal/wizard/useProposalPreparation';
import useAdiKnowledgeGate from '@/components/proposal/wizard/useAdiKnowledgeGate';
import { captureAdiClarificationLearning } from '@/components/proposal/wizard/adiKnowledgeCapture';
import { clearWizardDraft, readWizardDraft } from '@/components/proposal/wizard/proposalWizardDraft';
import ImageryPrompt, { IMAGERY_PROMPT } from '@/components/proposal/wizard/ImageryPrompt';
import { PROJECT_IMAGERY, readProjectImagery } from '@/components/proposal/wizard/readProjectImagery';

const STEPS = [
  { key: 'project', label: 'Project' },
  { key: 'type', label: 'Type' },
  { key: 'versions', label: 'Versions' },
  { key: 'brief', label: 'Client Brief' },
  { key: 'clarify', label: 'Clarify' },
  { key: 'generate', label: 'Generate' },
];

/**
 * Create Proposal wizard — a multi-step flow that creates proposals
 * from any non-archived project, not just the active one.
 *
 * Steps:
 * 1. Select Project (any non-archived project for this dealer)
 * 2. Choose Report Type (System Design Summary or System Design Comparison)
 * 3. Select Version(s) — one for a summary, two or more for a comparison
 * 4. Client Brief & Narrative Focus
 * 5. Clarify — up to three optional questions ADI asks about decisions no reason
 *    is recorded for. Answer, pass, or continue without answering any: a passed
 *    question is never treated as answered, and no question is compulsory.
 * 6. Generate (creates Proposal + blocks, invokes GPT, opens editor)
 *
 * The wizard is project-agnostic. The Proposal Editor becomes a
 * publishing tool that loads by proposal ID, not by active project.
 */
export default function CreateProposalWizard({ onCreated, onCancel, regenerateFrom = null, initialProjectId = null, initialVersionId = null }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const accountId = user?.access_context?.account?.id || user?.account_id || null;

  // Regeneration starts from the proposal it revises: project, report type,
  // versions and client brief are carried across, and the new proposal is linked
  // back to the original, which is never modified.
  //
  // Declared here, above every hook, effect and dependency array that reads
  // them, so no state is ever referenced before it is initialised.
  // A proposal the designer stepped away from — to record an assessment, or to
  // bring a Technical Report up to date — comes back exactly as they left it, and a
  // Generate they had already asked for continues on its own when it can.
  // A draft is restored only when an entry project is resolved. Without one
  // (sidebar entry with no active project) the wizard starts at the project-
  // selection step and a stale session draft for another project is never
  // silently resumed.
  const [restoredDraft] = useState(() => (regenerateFrom || !initialProjectId ? null : readWizardDraft({ projectId: initialProjectId, versionId: initialVersionId })));
  // A project that is already established (opened from its System Designer, its
  // Library or an existing proposal) is carried forward: the Project step is never
  // shown, and a version the designer was working on is already selected.
  const projectLocked = !!initialProjectId || !!regenerateFrom;
  const firstStep = projectLocked ? 1 : 0;
  const carriedVersionId = regenerateFrom ? null : initialVersionId;
  const [step, setStep] = useState(regenerateFrom ? 2 : Math.max(firstStep, restoredDraft?.step ?? firstStep));
  const [selectedProjectId, setSelectedProjectId] = useState(regenerateFrom?.project_id || restoredDraft?.projectId || initialProjectId || null);
  const [proposalType, setProposalType] = useState(regenerateFrom?.proposal_type || restoredDraft?.proposalType || (initialProjectId ? 'system_summary' : null));
  const [selectedVersionIds, setSelectedVersionIds] = useState(() => {
    if (!regenerateFrom) {
      return Array.isArray(restoredDraft?.selectedVersionIds)
        ? restoredDraft.selectedVersionIds.filter(Boolean)
        : (initialVersionId ? [initialVersionId] : []);
    }
    const selected = Array.isArray(regenerateFrom.selected_version_ids)
      ? regenerateFrom.selected_version_ids.filter(Boolean)
      : [];
    return selected.length > 0 ? selected : (regenerateFrom.version_id ? [regenerateFrom.version_id] : []);
  });
  const [projectIdentity, setProjectIdentity] = useState(null);
  const selectedProject = projectIdentity?.id === selectedProjectId ? projectIdentity : null;
  useEffect(() => {
    let cancelled = false;
    setProjectIdentity(null);
    if (selectedProjectId) (isSharedProject(selectedProjectId)
      ? readProjectRecord(selectedProjectId).then(row => [row].filter(Boolean))
      : base44.entities.Project.filter({ id: selectedProjectId })).then((page) => {
      const rows = Array.isArray(page) ? page : (page?.items || []);
      if (!cancelled) setProjectIdentity(rows.find((row) => row.id === selectedProjectId) || null);
    }).catch(() => { if (!cancelled) setProjectIdentity(null); });
    return () => { cancelled = true; };
  }, [selectedProjectId]);
  const briefStore = useProjectBrief(selectedProjectId,selectedVersionIds[0]);
  const [briefInput, setBriefInput] = useState({});
  const [briefBusy, setBriefBusy] = useState(false);
  const [briefError, setBriefError] = useState('');
  const [omitBrief, setOmitBrief] = useState(false);
  const approved = briefStore.record;
  const clientBrief = omitBrief || !approved?.summary ? '' : asBrief(approved.summary);
  // Keep the rationale tied to this proposal and the exact designs selected.
  const scopeKey = JSON.stringify([selectedProjectId, ...selectedVersionIds]);
  const [note, setNote] = useState(() => ({
    scope: scopeKey,
    text: regenerateFrom?.metadata?.design_rationale || restoredDraft?.designRationale || '',
  }));
  const rationale = note.scope === scopeKey ? note.text : '';
  const noteProblem = rationale.length > 1500 ? 'Shorten your design notes to 1,500 characters.'
    : unsafeLine(rationale) ? 'Remove contact details, prices or private instructions from your design notes.' : '';
  const briefScope = JSON.stringify([scopeKey, approved?.revision]);
  const input = briefInput.scope === briefScope ? briefInput : {};
  const briefProblem = noteProblem || (!omitBrief && (!approved || approved.error)
    ? 'Review the client brief or continue without one.'
    : !omitBrief && input.review ? 'Check the detail flagged in the client brief.' : '');
  const updateBrief = patch => {
    setBriefError('');
    setBriefInput({ ...input, ...patch, scope: briefScope });
  };
  // ── ADI clarifications ──
  // The questions ADI asks about a design decision the evidence records no reason
  // for, and the designer's own answers to them. The answers are held SEPARATELY
  // from the client brief: the brief is never written into, and no answer is ever
  // published as its own text. A question the designer passes carries no answer and
  // is never treated as answered.
  //
  // A regeneration carries the answers the original proposal already holds, so a
  // question already answered or passed is not asked again.
  const [clarifications, setClarifications] = useState([]);
  // Questions the designer asked to answer in their own words after ADI offered what it
  // already understands, so "Explain differently" opens the normal answer box.
  const [explainedQuestions, setExplainedQuestions] = useState([]);
  // The answers the original proposal already holds — or, for a fresh creation the
  // designer stepped away from, the answers they had already given.
  const [clarificationAnswers, setClarificationAnswers] = useState(() => {
    const carried = Array.isArray(regenerateFrom?.metadata?.clarification_answers)
      ? regenerateFrom.metadata.clarification_answers
      : [];
    if (carried.length > 0) {
      return Object.fromEntries(carried
        .filter((entry) => entry?.question_id && (entry.status === 'answered' || entry.status === 'passed'))
        .map((entry) => [entry.question_id, {
          status: entry.status,
          answer: entry.status === 'answered' ? (entry.answer || '') : null,
          question: entry.question || null,
          area: entry.area || null,
          belongs_to: entry.belongs_to || null,
          version_ids: Array.isArray(entry.version_ids) ? entry.version_ids : [],
          source: 'carried_from_previous_proposal',
        }]));
    }
    const draftAnswers = restoredDraft?.clarificationAnswers;
    return (draftAnswers && typeof draftAnswers === 'object') ? draftAnswers : {};
  });
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState(null);
  const [incidentInfo, setIncidentInfo] = useState({ reference: null, recorded: false, recoveryAvailable: false });
  // Which of the four generation states is on screen: preparing, writing,
  // opening the editor, ready. Null when Step 5 has not started.
  const [generationPhase, setGenerationPhase] = useState(null);
  const parentProposalId = regenerateFrom?.id || null;
  const generationInFlightRef = useRef(false);
  const creationRequestIdRef = useRef(null);
  // The latest generate, so the preparation step can continue into the proposal on
  // its own after the designer returns from their design.
  const generateRef = useRef(null);
  // The imagery question: asked once per project and version choice, at the moment
  // the designer asks to create the proposal, when the Library holds no usable
  // image. Once it has been answered (or the Library has images) it is not asked
  // again for a retry or an automatic resume.
  const [imageryPrompt, setImageryPrompt] = useState(null);
  const imageryResolvedRef = useRef(false);

  // ── The project's genuine design versions ──
  // ONE canonical read for the whole wizard: the Type step's availability rule and
  // the Versions step count the same collapsed, duplicate-free list, so they can
  // never disagree. The shared selector excludes a migration artefact that
  // duplicates a version slot; raw record counts are never used.
  const {
    versions: canonicalVersions,
    collisions: versionCollisions,
    loading: versionsLoading,
    error: versionsError,
    retry: retryVersions,
  } = useCanonicalProjectVersions(selectedProjectId);
  const canonicalVersionCount = canonicalVersions.length;

  // ── What this project can build ──
  // A comparison compares two design versions, so it is offered only when two or
  // more genuine versions exist. At or before the Type step the selection follows
  // availability: a project with only one genuine version keeps System Design
  // Summary selected and Next continues normally, while a carried type the
  // project cannot build is replaced by one it can.
  useEffect(() => {
    if (!selectedProjectId || versionsLoading || step > 1) return;
    const available = availableProposalTypes(canonicalVersionCount).map((type) => type.value);
    if (available.length === 1) {
      if (proposalType !== available[0]) {
        setProposalType(available[0]);
        setSelectedVersionIds([]);
      }
      return;
    }
    if (proposalType && !available.includes(proposalType)) {
      setProposalType(available[0]);
      setSelectedVersionIds([]);
    }
  }, [step, selectedProjectId, versionsLoading, canonicalVersionCount, proposalType]);

  // ── Stage 2A: Frozen Engineering Snapshot ──
  // Assemble the snapshot from the canonical authorities for the first selected
  // version. This is the version-safe engineering truth that will be stored on
  // the Proposal at generation time. Later Room Designer edits do NOT silently
  // change an existing proposal.
  const snapshotVersionId = selectedVersionIds[0] || null;
  const {
    snapshot: engineeringSnapshot,
    loading: snapshotLoading,
    error: snapshotError,
    version: selectedVersion,
    readFailed: snapshotReadFailed,
    retry: retrySnapshot,
  } = useVersionedEngineeringSnapshot(selectedProjectId, snapshotVersionId);

  // ── Comparison-mode Client Brief examples ──
  // In comparison mode the Brief examples are built from EVERY selected
  // version's own frozen snapshot, read from the same published authority the
  // report is generated from. Single-version proposals need nothing here.
  const {
    versions: selectedVersionSnapshots,
    loading: selectedVersionsLoading,
  } = useSelectedVersionSnapshots({
    projectId: selectedProjectId,
    versionIds: selectedVersionIds,
    primaryVersionId: snapshotVersionId,
    primarySnapshot: engineeringSnapshot,
    enabled: step >= 3 && selectedVersionIds.length > 1,
  });

  // ── Shared per-version readiness (Step 3 and Step 5) ──
  // ONE readiness result covering EVERY selected version: the same rows drive
  // the version-selection warnings, the Step 5 table, the blocking message and
  // the Generate button. A System Design Comparison is judged per version, never
  // from the first selected version alone.
  // ONE authority. This single result drives the Step 3 warning, the Step 5
  // table, the blocking message and the Generate button — the same rule the
  // server gate applies. There is deliberately no second, legacy report-ready
  // boolean: that is exactly what allowed the panel to read Current while the
  // Generate button claimed the reports were missing.
  const {
    rows: readinessRows,
    loading: readinessLoading,
    error: readinessError,
    retry: retryReadiness,
  } = useProposalReadiness({
    projectId: selectedProjectId,
    versionIds: selectedVersionIds,
  });

  // The Speaker Design PDF is a supporting document the designer never manages
  // by hand. The auto-preparation hook asks the shared authority to store it for
  // any selected version whose Technical Report is Current but whose Speaker
  // Design is missing or stale; the generation hook exposes the Retry a failed
  // attempt offers. Both read from the same in-session status store the report
  // save and export write to, so no two paths can race into a duplicate.
  const speakerDesignGeneration = useSpeakerDesignGeneration(selectedProjectId);
  useEnsureSpeakerDesignDocuments({
    projectId: selectedProjectId,
    rows: readinessRows,
    enabled: !!selectedProjectId && selectedVersionIds.length > 0 && !readinessLoading,
  });
  const handleGenerateSpeakerDesign = useCallback((versionId) => {
    speakerDesignGeneration.clearError(versionId);
    void speakerDesignGeneration.generate(versionId);
  }, [speakerDesignGeneration]);
  const speakerDesignPreparingIds = useMemo(
    () => new Set((readinessRows || []).filter((row) => row?.speakerDesignPreparing).map((row) => row.versionId)),
    [readinessRows],
  );
  const speakerDesignErrors = useMemo(() => {
    const map = {};
    (readinessRows || []).forEach((row) => {
      if (row?.speakerDesignError) map[row.versionId] = row.speakerDesignError;
    });
    return map;
  }, [readinessRows]);
  const retryDocumentReadiness = useCallback(() => {
    retryReadiness();
    retrySnapshot();
    retryVersions();
  }, [retryReadiness, retrySnapshot, retryVersions]);
  const readinessReadError = readinessError || (snapshotReadFailed ? snapshotError : null) || versionsError?.message || null;
  const selectedType = getProposalType(proposalType);
  const baseReadiness = resolveProposalReadinessGate({
    rows: readinessRows,
    loading: readinessLoading,
    minVersions: selectedType?.minVersions || 1,
    maxVersions: selectedType?.maxVersions ?? null,
  });

  // The frozen engineering snapshot of the primary version must exist before
  // anything can be generated from it.
  const proposalDataReady = !snapshotLoading && !!engineeringSnapshot && !snapshotError;
  const readiness = {
    ...baseReadiness,
    checking: !readinessReadError && (baseReadiness.checking || snapshotLoading),
    readError: readinessReadError,
    available: baseReadiness.available || !!readinessReadError,
    ready: !readinessReadError && baseReadiness.ready && proposalDataReady,
    message: readinessReadError || (baseReadiness.ready && !proposalDataReady && !snapshotLoading
      ? (snapshotError || 'Complete every project assessment before generating reports or proposals.')
      : baseReadiness.message),
    detail: readinessReadError ? 'Retry the document check. Existing reports and drawings will be reused.' : baseReadiness.ready && !proposalDataReady && !snapshotLoading
      ? 'Open this version in Room Designer, finish the remaining calculations, then regenerate the reports.'
      : baseReadiness.detail,
  };

  // A refused generation leaves its reason on screen. That reason is a readiness
  // verdict, and the readiness result above is the only thing that states one:
  // once the selected versions' Technical Reports read Current there is no stale
  // warning to show, so a refused attempt's message is dropped with the verdict
  // that produced it.
  //
  // The MESSAGE is listened to as well as the verdict, because a refusal can
  // arrive while the verdict already reads Current (an attempt refused against
  // evidence the gate had not yet re-read). Keyed on the verdict alone, that
  // message could never be cleared: nothing about the verdict changed when it
  // appeared, so it stayed on the last step for the rest of the session. A failure
  // the readiness authority does not speak about is untouched.
  useEffect(() => {
    if (!readiness.ready || !error) return;
    if (!isReadinessRefusalMessage(error)) return;
    setError(null);
  }, [readiness.ready, error]);

  // The preparation step, from the SAME readiness rows the table and the Generate
  // button already use, plus the designer's own progress kept while they step away
  // to their design. One authority decides the one action; no second system.
  const {
    preparing,
    panelPreparation,
    beginPreparation,
    markGenerationStarted,
  } = useProposalPreparation({
    enabled: !regenerateFrom,
    projectId: selectedProjectId,
    proposalType,
    selectedVersionIds,
    designRationale: noteProblem ? '' : rationale,
    clientBrief: '', // restored from server, never store correspondence
    clarificationAnswers,
    step,
    finalStep: STEPS.length - 1,
    readinessRows,
    readinessLoading,
    snapshotLoading,
    readinessError,
    readinessReady: readiness.ready,
    proposalDataReady,
    generating,
    runGenerate: generateRef,
  });

  const handleSelectProject = useCallback((projectId) => {
    if (projectId === selectedProjectId) return;
    markGenerationStarted();
    setSelectedProjectId(projectId);
    setSelectedVersionIds([]);
    setOmitBrief(false);
    setBriefInput({});
    setBriefError('');
    setClarificationAnswers({});
    setClarifications([]);
    setExplainedQuestions([]);
    setError(null);
    creationRequestIdRef.current = null;
    imageryResolvedRef.current = false;
  }, [selectedProjectId, markGenerationStarted]);

  const handleSelectType = useCallback((type) => {
    setProposalType(type);
    // The version the designer arrived with stays selected whichever type they choose.
    setSelectedVersionIds(carriedVersionId ? [carriedVersionId] : []);
    creationRequestIdRef.current = null;
  }, [carriedVersionId]);

  const handleSelectVersions = useCallback((versionIds) => {
    setSelectedVersionIds(versionIds);
    setClarificationAnswers({});
    setClarifications([]);
    setExplainedQuestions([]);
    creationRequestIdRef.current = null;
    imageryResolvedRef.current = false;
  }, []);

  // Sensible defaults for an established project. A project that can only build one
  // kind of proposal skips the Type step, and a project with a single design version
  // has that version selected. Each runs once; the designer can change either.
  const typeStepResolvedRef = useRef(false);
  const onlyVersionPickedRef = useRef(false);
  useEffect(() => {
    if (!projectLocked || regenerateFrom || !selectedProjectId || versionsLoading) return;
    if (!typeStepResolvedRef.current) {
      typeStepResolvedRef.current = true;
      if (step === 1 && canonicalVersionCount < 2) setStep(2);
    }
    if (!onlyVersionPickedRef.current) {
      onlyVersionPickedRef.current = true;
      if (canonicalVersionCount === 1 && selectedVersionIds.length === 0 && proposalType === 'system_summary') {
        handleSelectVersions([canonicalVersions[0].id]);
      }
    }
  }, [projectLocked, regenerateFrom, selectedProjectId, versionsLoading, step, canonicalVersionCount,
    canonicalVersions, selectedVersionIds, proposalType, handleSelectVersions]);

  useEffect(()=>{creationRequestIdRef.current=null;},[approved?.revision,omitBrief]);
  // One clarification question, answered or passed. Passing clears any answer, so a
  // passed question can never be read as an answered one.
  const handleClarificationAnswer = useCallback((question, patch) => {
    const questionId = question?.question_id;
    if (!questionId) return;
    setClarificationAnswers((current) => {
      if (!patch || patch.status === 'none') {
        const next = { ...current };
        delete next[questionId];
        return next;
      }
      return {
        ...current,
        [questionId]: {
          status: patch.status,
          answer: patch.status === 'answered' ? String(patch.answer || '') : null,
          question: question.question || current[questionId]?.question || null,
          area: question.area || current[questionId]?.area || null,
          belongs_to: question.belongs_to || current[questionId]?.belongs_to || null,
          version_ids: question.version_ids || current[questionId]?.version_ids || [],
          source: patch.source || current[questionId]?.source || 'proposal_wizard',
        },
      };
    });
    // A real answer teaches ADI a reason; a passed question teaches nothing at all. Only
    // the designer's own words are ever sent — an understanding ADI already holds is
    // never sent back to it as though a designer had just confirmed it.
    if (patch?.status === 'answered' && patch.answer && patch.source !== 'learned_design_knowledge') {
      captureAdiClarificationLearning({
        question: {
          question_id: questionId,
          area: question.area || null,
          question: question.question || null,
        },
        answer: String(patch.answer),
        projectId: selectedProjectId,
      });
    }
    creationRequestIdRef.current = null;
  }, [selectedProjectId]);

  // "Use this": the designer accepts ADI's understanding of this decision for THIS
  // project, and it is carried as the project's own intent — the document is written
  // from it exactly as it is written from an answer the designer typed.
  const handleUseLearned = useCallback((confirmation) => {
    const intent = confirmation?.intent || confirmation?.rationale || '';
    if (!intent) return;
    handleClarificationAnswer(
      confirmation?.question || { question_id: confirmation?.question_id },
      { status: 'answered', answer: intent, source: 'learned_design_knowledge' },
    );
  }, [handleClarificationAnswer]);

  // "Explain differently": the designer explains it in their own words after all, so the
  // normal question is shown and no confirmation is offered for it again in this design.
  const handleExplainDifferently = useCallback((confirmation) => {
    const questionId = confirmation?.question_id;
    if (!questionId) return;
    setExplainedQuestions((current) => (current.includes(questionId) ? current : [...current, questionId]));
  }, []);

  // What the wizard sends so ADI never asks the same question twice: the questions
  // already answered or passed in this preparation.
  const existingClarifications = useMemo(() => Object.entries(clarificationAnswers)
    .filter(([, entry]) => entry?.status === 'answered' || entry?.status === 'passed')
    .map(([questionId, entry]) => ({ question_id: questionId, status: entry.status })),
  [clarificationAnswers]);

  // The answer record stored with the proposal, carrying the designer's own words,
  // where each answer came from, and the project and version identity it belongs to.
  const clarificationPayload = useMemo(() => Object.entries(clarificationAnswers)
    .filter(([, entry]) => entry?.status === 'answered' || entry?.status === 'passed')
    .map(([questionId, entry]) => ({
      question_id: questionId,
      question: entry.question || null,
      area: entry.area || null,
      belongs_to: entry.belongs_to || null,
      version_ids: entry.version_ids || [],
      status: entry.status,
      answer: entry.status === 'answered' ? entry.answer : null,
      source: entry.source || 'proposal_wizard',
    })),
  [clarificationAnswers]);

  // ── What ADI already understands about this design ──
  // A matter ADI understands is not asked again; a matter it half knows is offered as a
  // lightweight confirmation. The designer's own answers for THIS project are sent as
  // project context, so a reason given for this design is never replaced by a familiar
  // one from elsewhere, and a project result is never read as a general rule.
  const projectAnswers = useMemo(() => Object.fromEntries(Object.entries(clarificationAnswers)
    .filter(([, entry]) => entry?.status === 'answered'
      && entry.source !== 'learned_design_knowledge'
      && Boolean(entry.answer))
    .map(([questionId, entry]) => [questionId, entry.answer])), [clarificationAnswers]);
  const knowledgeGate = useAdiKnowledgeGate({ questions: clarifications, projectAnswers });
  const openQuestions = useMemo(() => [
    ...knowledgeGate.questions,
    ...knowledgeGate.confirmations
      .filter((confirmation) => explainedQuestions.includes(confirmation.question_id))
      .map((confirmation) => confirmation.question)
      .filter(Boolean),
  ], [knowledgeGate.questions, knowledgeGate.confirmations, explainedQuestions]);
  const confirmations = useMemo(() => knowledgeGate.confirmations
    .filter((confirmation) => !explainedQuestions.includes(confirmation.question_id)),
  [knowledgeGate.confirmations, explainedQuestions]);

  // An understanding ADI already holds is carried as THIS design's own intent, so the
  // proposal explains the decision rather than passing over it. It is recorded as
  // understood intent — never as an answer a designer gave — and it is never fed back to
  // the learning authority, so ADI can only ever learn from a designer's own words.
  useEffect(() => {
    const understood = knowledgeGate.learned || [];
    if (understood.length === 0) return;
    setClarificationAnswers((current) => {
      let changed = false;
      const next = { ...current };
      for (const matter of understood) {
        const existing = next[matter.question_id];
        if (existing?.status === 'answered' && existing.source !== 'learned_design_knowledge') continue;
        const intent = matter.intent || matter.rationale;
        if (!intent) continue;
        next[matter.question_id] = {
          status: 'answered',
          answer: intent,
          question: matter.question?.question || existing?.question || null,
          area: matter.question?.area || existing?.area || null,
          belongs_to: matter.question?.belongs_to || existing?.belongs_to || null,
          version_ids: matter.question?.version_ids || existing?.version_ids || [],
          source: 'learned_design_knowledge',
        };
        changed = true;
      }
      return changed ? next : current;
    });
  }, [knowledgeGate.learned]);

  const handleGenerate = async () => {
    if (generationInFlightRef.current || !selectedProjectId || selectedVersionIds.length === 0) return;
    if (!selectedProject) { setError('The proposal project could not be identified. Return to the project and choose Create Client Proposal again.'); return; }
    if (briefProblem) { setError(briefProblem); return; }
    // With no project photos the approved Artcoustic library is already the fallback.
    // Source authority: no current Technical Report, no proposal. ONE authority
    // decides this, so the button can never disagree with the panel above it.
    if (!readiness.ready) {
      // Sound Proof manages its own engineering records. The designer is shown one
      // preparation line and — only when their design genuinely needs them — one
      // action. No fingerprint, publication pointer or cache reference is shown.
      beginPreparation();
      setError(null);
      return;
    }
    if (!engineeringSnapshot) {
      setError(snapshotError || 'Open the selected version in Room Designer and calculate its engineering results before generating the proposal.');
      return;
    }
    generationInFlightRef.current = true;
    let proposalBrief;
    if (!omitBrief && (input.source?.trim() || input.files?.length || Object.values(input.details || {}).some(Boolean))) {
      setBriefBusy(true);
      setBriefError('');
      try {
        const result = await prepareProposalBrief({
          input, saved: approved, withDocuments,
          invoke: async payload => (await base44.functions.invoke('manageClientBrief', payload)).data,
        });
        // Keep only the validated draft for a retry. Never reprocess an email or file on a writer failure.
        setBriefInput({ scope: briefScope, details: result.additions, review: result.review });
        if (result.review) {
          generationInFlightRef.current = false;
          return;
        }
        if (Object.keys(result.additions).length) proposalBrief = result.additions;
      } catch (err) {
        generationInFlightRef.current = false;
        setBriefError(err?.field ? describeRejection(err.field, err.reason)
          : err?.message === 'NOTES' ? 'Use shorter notes with client preferences and remove private details.'
          : err?.message === 'EMPTY' ? 'No new client requirements found. Edit the notes or clear them to continue.'
          : 'ADI could not read the brief. Your entries are still here. Check the notes and files and try again.');
        return;
      } finally {
        setBriefBusy(false);
      }
    }
    // The Generate has been honoured: the designer's progress is kept, and the
    // draft never asks for generation twice, so no duplicate can be created.
    markGenerationStarted();
    setGenerating(true);
    setGenerationPhase(GENERATION_PHASE.PREPARING);
    setError(null);
    const requestId = creationRequestIdRef.current || createRequestId();
    creationRequestIdRef.current = requestId;
    try {
      // Every selected version contributes its own frozen engineering evidence.
      // The primary snapshot is reused exactly as the single-report path uses
      // it; every other version is read from the same published authority, so a
      // comparison is never written from one version's results.
      const versionSnapshots = selectedVersionIds.length > 1
        ? await buildSelectedVersionSnapshots({
          projectId: selectedProjectId,
          versionIds: selectedVersionIds,
          primaryVersionId: snapshotVersionId,
          primarySnapshot: engineeringSnapshot,
        })
        : [{
          version_id: snapshotVersionId,
          version_name: selectedVersion?.version_name || null,
          snapshot: engineeringSnapshot,
        }];

      const missingSnapshots = versionSnapshots.filter((entry) => !entry.snapshot || entry.snapshot.available !== true);
      if (missingSnapshots.length > 0) {
        // The version that has no current report source is named, so the
        // designer knows exactly which report to regenerate.
        const missingNames = missingSnapshots.map((entry) => entry.version_name || entry.version_id).join(', ');
        setError(proposalType === 'comparison'
          ? `${missingNames} needs a current Technical Report.`
          : `No calculated engineering result was found for ${missingNames}.`);
        return;
      }

      setGenerationPhase(GENERATION_PHASE.WRITING);
      const sharedGeneration = isSharedProject(selectedProjectId);
      const response = await base44.functions.invoke('generateProposal', {
        request_id: requestId,
        runtime_environment: /preview|sandbox|localhost/.test(window.location.hostname) ? 'preview' : 'production',
        project_id: selectedProjectId,
        proposal_type: proposalType,
        selected_version_ids: selectedVersionIds,
        // A regeneration creates a NEW linked revision. The original proposal is
        // never modified.
        parent_proposal_id: parentProposalId,
        ...(sharedGeneration
          ? { shared: true, ...documentEditingFields(selectedProjectId) }
          : { account_id: proposalOwnerAccount({
              user, master: isStrictMasterAdmin(user), active: accountId,
              project: selectedProject, projectId: selectedProjectId,
              versionIds: selectedVersionIds, versions: canonicalVersions,
            }) }),
        narrative_goal: 'luxury_cinema',
        narrative_steer: proposalVoice,
        brief_revision: approved?.revision,
        ...(proposalBrief ? { proposal_brief: proposalBrief } : {}),
        without_brief: omitBrief,
        ...(rationale.trim() ? { design_rationale: rationale.trim() } : {}),
        // The designer's own answers to ADI's clarification questions. They are
        // stored with the proposal and handed to the writer as design intent for
        // the sections they belong to — never printed as standalone text.
        clarification_answers: clarificationPayload,
        // The frozen Engineering Snapshot for the primary version, plus one
        // frozen evidence entry per selected version for a comparison.
        engineering_snapshot: engineeringSnapshot || null,
        engineering_snapshots: versionSnapshots.map((entry) => ({
          version_id: entry.version_id,
          version_name: entry.version_name || null,
          snapshot: entry.snapshot,
        })),
      });
      if (/preview|sandbox|localhost/.test(window.location.hostname) && response?.data?.writing_review) {
        console.info('[proposal] validated draft', response.data.writing_review, response.data.editorial_review, (response.data.editorial_sections||[]).join(','));
      }
      const proposalId = response?.data?.proposal_id;
      if (proposalId) {
        // The editor reads a proposal and its sections, so it opens only once
        // they are saved — never on the strength of the call returning.
        setGenerationPhase(GENERATION_PHASE.OPENING);
        const handoff = sharedGeneration
          ? await confirmProposalSectionsSaved(proposalId, { projectId:selectedProjectId, versionId:snapshotVersionId })
          : await confirmProposalSectionsSaved(proposalId);
        if (!handoff.ok) throw new Error(handoff.reason);
        setGenerationPhase(GENERATION_PHASE.READY);
        clearWizardDraft();
        onCreated(proposalId);
      } else {
        throw new Error('No proposal ID returned');
      }
    } catch (err) {
      console.error('Generation failed',err?.response?.status);
      const errorData = err?.response?.data;
      if (errorData?.cleanup_succeeded === true || errorData?.retry_empty_proposal === true) {
        creationRequestIdRef.current = null;
      }
      setGenerationPhase(GENERATION_PHASE.FAILED);
      const failureMessage = errorData?.error || err?.message;
      setError(typeof failureMessage === 'string' && !/user[-_ ]exception|status code 500/i.test(failureMessage)
        ? failureMessage
        : "ADI couldn't complete the proposal. Your saved brief, answers and design are safe. Please check the Project Library before starting again.");
      setIncidentInfo({
        reference: errorData?.incident_reference || null,
        recorded: errorData?.incident_recorded === true,
        recoveryAvailable: errorData?.recovery_available === true,
      });
      setGenerating(false);
    } finally {
      generationInFlightRef.current = false;
    }
  };

  // The latest generate, for the preparation step's automatic continuation.
  generateRef.current = handleGenerate;

  // "Open Project Library": the designer's selections are already kept in the
  // session draft, so the proposal comes back exactly as it was left.
  const handleOpenProjectLibrary = () => {
    if (!selectedProjectId) return;
    setImageryPrompt(null);
    setActiveProjectId(selectedProjectId);
    navigate(`/ProjectProposalAssets?tab=images&projectId=${encodeURIComponent(selectedProjectId)}`);
  };

  // "Continue" asks the second question; "Create Client Proposal" answers it.
  const handleImageryPrimary = () => {
    if (imageryPrompt === IMAGERY_PROMPT.PERSONAL) {
      setImageryPrompt(IMAGERY_PROMPT.BRAND);
      return;
    }
    imageryResolvedRef.current = true;
    setImageryPrompt(null);
    generateRef.current?.();
  };

  // Return directly to the System Designer for the exact project this proposal
  // is for — not the Projects list, and not the globally active project, which
  // may differ from the one selected here. The primary selected version is
  // passed so the designer lands on it (or the version switcher, the existing
  // selection mechanism, where the design has several). The wizard's session
  // draft is already kept by useProposalPreparation, so the proposal resumes
  // unchanged when the designer returns to the Proposal Centre.
  const handleBackToSystemDesigner = () => {
    if (!selectedProjectId) return;
    setActiveProjectId(selectedProjectId);
    const params = new URLSearchParams();
    params.set('projectId', selectedProjectId);
    const primaryVersionId = selectedVersionIds[0] || null;
    if (primaryVersionId) params.set('versionId', primaryVersionId);
    navigate(`/RoomDesigner?${params.toString()}`);
  };

  const proposalIdentity = (
    <header className="mb-6 rounded-xl bg-[#213428] px-5 py-5 sm:px-7 sm:py-6 text-white" aria-label="Proposal project">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-base font-bold uppercase tracking-[0.12em] text-[#F5F4F0]">{regenerateFrom ? 'Create New Revision' : 'Create Client Proposal'}</h1>
        <div className="flex flex-wrap items-center gap-4">
          {onCancel && <button type="button" disabled={briefBusy || generating} onClick={onCancel}
            className="text-sm font-semibold text-white underline underline-offset-4 disabled:opacity-50">Project Library</button>}
          {selectedProjectId && <button type="button" disabled={briefBusy || generating} onClick={handleBackToSystemDesigner}
            className="inline-flex items-center gap-2 rounded-lg bg-[#F5F4F0] px-4 py-2.5 text-sm font-bold text-[#213428] hover:bg-white disabled:opacity-50">
            <ArrowLeft size={17} aria-hidden="true"/>Back to Project
          </button>}
        </div>
      </div>
      {selectedProjectId && <div className="mt-3">
        <h2 className="text-3xl sm:text-4xl font-bold leading-tight [overflow-wrap:anywhere]">{selectedProject?.name || 'Opening project…'}</h2>
        <dl className="mt-5 flex flex-wrap gap-x-10 gap-y-3 border-t border-white/25 pt-4">
          {[
            ['Client', selectedProject?.client_name],
            ['Reference', selectedProject?.project_reference],
            [selectedVersionIds.length>1?'Design versions':'Design version', selectedVersionIds.map(id=>canonicalVersions.find(v=>v.id===id)?.version_name || 'Loading…').join(', ')],
          ].map(([label, value])=>value ? <div key={label} className="min-w-0 max-w-full">
            <dt className="text-xs uppercase tracking-[0.1em] text-[#D5DCD2]">{label}</dt>
            <dd className="mt-0.5 text-lg font-bold [overflow-wrap:anywhere]">{value}</dd>
          </div> : null)}
        </dl>
      </div>}
    </header>
  );

  const direct=projectLocked && canonicalVersionCount===1 && proposalType==='system_summary';
  useEffect(()=>{
    if(step===2 && direct && selectedVersionIds.length===1 && readiness.ready && !snapshotLoading)setStep(3);
  },[step,direct,selectedVersionIds.length,readiness.ready,snapshotLoading]);
  const imageryDialog = (
    <ImageryPrompt
      stage={imageryPrompt}
      onOpenLibrary={handleOpenProjectLibrary}
      onPrimary={handleImageryPrimary}
      onClose={() => setImageryPrompt(null)}
    />
  );

  // ── Preparing screen — Sound Proof's own work, one line, one action ──
  if (preparing) {
    return <div>{imageryDialog}{proposalIdentity}<ProposalPreparationPanel preparation={panelPreparation} onRetryRead={retryDocumentReadiness} /></div>;
  }

  // ── Generating screen ──
  if (generating || generationPhase === GENERATION_PHASE.FAILED) {
    return (
      <div>{proposalIdentity}<GenerateStep
        phase={generationPhase || GENERATION_PHASE.PREPARING}
        error={error}
        onRetry={handleGenerate}
        onBack={() => {
          setGenerating(false);
          setGenerationPhase(null);
        }}
        incidentReference={incidentInfo.reference}
        incidentRecorded={incidentInfo.recorded}
        recoveryAvailable={incidentInfo.recoveryAvailable}
      /></div>
    );
  }

  const typeDef = getProposalType(proposalType);
  const versionsValid = proposalType === 'comparison'
    ? selectedVersionIds.length >= (typeDef?.minVersions || 2)
    : selectedVersionIds.length === 1;

  const canProceed = [
    !!selectedProjectId, // step 0
    !!proposalType, // step 1
    // Choosing versions stays smooth — the document status card states the
    // documents while the designer selects, and Next is unavailable until they
    // are current.
    versionsValid, // step 2
    !briefProblem, // optional project context
    true, // step 4 — clarifications are optional: answer, pass, or continue unanswered
  ];

  // Why Generate Proposal cannot be pressed, in words — or null when it can.
  // One named reason, from the same authorities the generation itself uses: a
  // disabled button is never left unexplained, and a reason is never stated for
  // a condition that is not actually blocking.
  const generateBlockReason = (() => {
    if (!canProceed[0]) return 'Choose a project to generate a proposal for.';
    if (!selectedProject) return 'Identifying the proposal project. If this does not complete, return to the project and choose Create Client Proposal again.';
    if (!canProceed[1]) return 'Choose the report type to generate.';
    if (!canProceed[2]) {
      const minimum = selectedType?.minVersions || 1;
      return minimum > 1
        ? `Select at least ${minimum} versions to compare.`
        : 'Select the version this proposal is for.';
    }
    if (briefProblem) return briefProblem;
    if (readinessLoading || snapshotLoading) return 'Checking the selected versions…';
    if (selectedVersionIds.length > 1 && selectedVersionsLoading) return 'Reading the selected versions…';
    // Every selected version is judged by its own readiness — ONE authority,
    // the same result the table above shows. A separate legacy source boolean
    // is never consulted: it is what let the panel read Current while the
    // button claimed the reports were missing. A comparison is not held up by a
    // single-version requirement.
    if (readinessError) {
      return 'The saved reports and engineering results could not be read. Retry the read, then generate the proposal.';
    }
    if (!readiness.ready) {
      return readiness.message || 'Every selected version needs its current Technical Report before this proposal can be generated.';
    }
    // A comparison is generated from each version's own frozen evidence, which
    // is read and verified when generation starts — so the versions are the
    // requirement here, not one primary snapshot.
    if (selectedVersionIds.length > 1) return null;
    if (!engineeringSnapshot) {
      return snapshotError
        || 'This version has no calculated engineering result to freeze into the proposal. Open it in Room Designer and calculate it first.';
    }
    return null;
  })();

  // What the clarifications step collected, in the review list's own words. A
  // passed question is shown as passed: it is never counted as an answer.
  const clarificationSummary = (() => {
    const answered = clarificationPayload.filter((entry) => entry.status === 'answered' && !['learned_design_knowledge', 'carried_from_previous_proposal'].includes(entry.source)).length;
    const understood = clarificationPayload.filter((entry) => entry.status === 'answered' && entry.source === 'learned_design_knowledge').length;
    const carried = clarificationPayload.filter((entry) => entry.status === 'answered' && entry.source === 'carried_from_previous_proposal').length;
    const passed = clarificationPayload.filter((entry) => entry.status === 'passed').length;
    const parts = [
      `${answered} answered by you`,
      understood > 0 ? `${understood} from ADI understanding` : null,
      carried > 0 ? `${carried} carried from the previous proposal` : null,
      passed > 0 ? `${passed} passed` : null,
    ].filter(Boolean);
    return parts.length > 0 ? parts.join(', ') : 'None';
  })();

  // The steps the designer is actually shown. A project that is already
  // established has no Project step, and a revision or a project with one design
  // version has no Type step, so the first visible step is always Step 1.
  const typeStepHidden = projectLocked && (!!regenerateFrom || versionsLoading || canonicalVersionCount < 2);
  const visibleStepIndexes = STEPS.map((_, i) => i).filter((i) => !(
    (i === 0 && projectLocked) || (i === 1 && typeStepHidden)
  ));
  const previousVisibleStep = [...visibleStepIndexes].reverse().find((i) => i < step);

  const handleNext = () => {
    // The step's block is stated once — by the document status card above, and by
    // Next being unavailable. No second warning sentence is placed beside it.
    if (step === 2 && versionsValid && !readiness.ready) return;
    setStep(step + 1);
  };

  return (
    <div>
      {imageryDialog}
      {proposalIdentity}
      <ol className="mb-5 flex flex-wrap gap-x-6 gap-y-2 border-b border-[#dadbd6] text-xs sm:text-sm font-bold uppercase tracking-[0.08em]" aria-label="Proposal progress">
        {[[0,'Project'],[1,'Proposal type'],[2,'Design'],[3,'Client brief'],[6,'Review & edit'],[7,'Finish']]
          .filter(([i])=>!(i===0&&projectLocked || i===1&&typeStepHidden || i===2&&direct))
          .map(([i,title])=> <li key={i} aria-current={Math.min(step,3)===i?'step':undefined}
            className={'border-b-[3px] py-3 '+(Math.min(step,3)===i?'border-[#213428] text-[#213428]':'border-transparent text-[#686863]')}>{title}</li>)}
      </ol>
      {parentProposalId && <p className="mb-5 text-sm text-[#545953]">This creates a new revision from the latest design. Your original proposal is kept.</p>}
      <section hidden={step >= 3} className="rounded-xl border border-[#deddd6] bg-white p-5 sm:p-6">
        <h2 className="mb-4 text-xl font-bold text-[#213428]">{['Choose a project','Choose a proposal type',proposalType==='comparison'?'Choose the designs to compare':'Choose a design'][step]}</h2>

      {/* Step 0 — Select Project */}
      {step === 0 && (
        <ProjectSelectStep
          selectedProjectId={selectedProjectId}
          onSelect={handleSelectProject}
        />
      )}

      {/* Step 1 — Choose Proposal Type */}
      {step === 1 && (
        <ProposalTypeStep
          selectedType={proposalType}
          onSelect={handleSelectType}
          versionCount={versionsLoading ? null : canonicalVersionCount}
        />
      )}

      {/* Step 2 — Select Version(s) */}
      {step === 2 && (
        <VersionSelectStep
          projectId={selectedProjectId}
          proposalType={proposalType}
          selectedVersionIds={selectedVersionIds}
          onSelect={handleSelectVersions}
          readiness={readiness}
          versions={canonicalVersions}
          collisions={versionCollisions}
          loading={versionsLoading}
          readError={readinessReadError}
          onRetryRead={retryDocumentReadiness}
          onGenerateSpeakerDesign={handleGenerateSpeakerDesign}
          generatingVersionIds={speakerDesignPreparingIds}
          preparingVersionIds={speakerDesignPreparingIds}
          speakerDesignErrors={speakerDesignErrors}
        />
      )}

      </section>
      {/* Step 3 — Client Brief & Narrative Focus */}
      {step === 3 && (
        <fieldset disabled={briefBusy} className="min-w-0">
        <ClientBriefStep
          value={clientBrief}
          briefForm={{store: briefStore, input, update: updateBrief, omit: omitBrief, setOmit: setOmitBrief, busy: briefBusy, problem: briefError}}
          previous={regenerateFrom?.client_brief||restoredDraft?.clientBrief}
          projectId={selectedProjectId}
          selectedVersionIds={selectedVersionIds}
          proposalType={proposalType}
          engineeringSnapshot={engineeringSnapshot}
          versionSnapshots={selectedVersionSnapshots}
          versionsLoading={selectedVersionsLoading}
          snapshotLoading={snapshotLoading}
          existingClarifications={existingClarifications}
          onClarifications={setClarifications}
        />
        <DesignNotes rationale={rationale} noteProblem={noteProblem} onChange={text=>setNote({scope:scopeKey,text})}/>
        </fieldset>
      )}

      {/* Step 4 — Clarifications */}
      {(step === 4 || (step===3 && (openQuestions.length>0 || confirmations.length>0))) && (
        <details open={step===4} className="mt-5 border-t py-3 text-sm"><summary className="cursor-pointer text-[#213428]">Questions from ADI · optional</summary>
        <ClarificationStep
          questions={openQuestions}
          confirmations={confirmations}
          answers={clarificationAnswers}
          loading={readinessLoading || snapshotLoading || knowledgeGate.loading}
          onAnswer={handleClarificationAnswer}
          onUseConfirmation={handleUseLearned}
          onExplainDifferently={handleExplainDifferently}
        /></details>
      )}

      {/* Step 5 — Review & Generate */}
      {step === 5 && (
        <div>
          {/* The same per-version readiness result as the Versions step, stated in
              full here: this is the review step, where the per-version detail
              belongs. */}
          <VersionReadinessTable
            gate={readiness}
            projectId={selectedProjectId}
            className="mb-8"
            onRetry={readinessReadError ? retryDocumentReadiness : null}
            detailed
            onGenerateSpeakerDesign={handleGenerateSpeakerDesign}
            generatingVersionIds={speakerDesignPreparingIds}
            preparingVersionIds={speakerDesignPreparingIds}
            speakerDesignErrors={speakerDesignErrors}
          />
          <div className="mb-10">
            <ReviewRow label="Project" value={selectedProject?.name || 'Identifying project…'} />
            <ReviewRow label="Client" value={selectedProject?.client_name || 'Not recorded'} />
            <ReviewRow label="Reference" value={selectedProject?.project_reference || 'Not recorded'} />
            <ReviewRow
              label="Report Type"
              value={typeDef?.label || '—'}
            />
            <ReviewList
              label="Versions"
              values={readinessRows.length > 0
                ? readinessRows.map((row) => row.versionName)
                : selectedVersionIds.map((versionId, index) => `Version ${index + 1}`)}
            />
            <ReviewRow
              label="Client Brief"
              value={clientBrief ? `${clientBrief.slice(0, 60)}${clientBrief.length > 60 ? '…' : ''}` : '—'}
            />
            {rationale.trim() && <ReviewRow label="Design notes" value={rationale.trim()} />}
            <ReviewRow
              label="Clarifications"
              value={clarificationSummary}
              last
            />
          </div>
          <p className="text-sm text-[#8A8477] mb-4 leading-relaxed">
            {user?.role === 'admin' && <span className="block">Estimated API cost for a typical single design 26p · 50p limit per document.</span>}
            Generate to create the proposal and open the editor. A complete first draft will be
            written from the current Technical Report data for the selected versions.
          </p>
          {snapshotLoading && (
            <p className="text-sm text-[#8A8477] mb-6">Reading the published engineering result…</p>
          )}
          {!snapshotLoading && snapshotError && (
            <p className="text-sm text-[#7A2E10] mb-6">{snapshotError}</p>
          )}
          {!snapshotLoading && error && (
            <p role="alert" className="text-sm text-[#7A2E10] mb-6">{error}</p>
          )}
        </div>
      )}

      <footer className="mt-6 flex flex-wrap items-center gap-3 border-t border-[#d9d9d2] pt-5">
        {previousVisibleStep !== undefined && !(step===3 && direct) && (
          <button type="button" disabled={briefBusy} onClick={()=>setStep(previousVisibleStep)}
            className="rounded-lg border border-[#213428] px-4 py-2.5 text-sm font-bold text-[#213428]">Back</button>
        )}
        {onCancel && <button type="button" disabled={briefBusy} onClick={onCancel}
          className="px-2 py-2 text-sm font-semibold text-[#545953] hover:underline">Cancel</button>}
        <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
          {(step === STEPS.length - 1 || step===3) && generateBlockReason && (
            <span role="alert" className="text-sm text-[#7A2E10] max-w-md">
              {generateBlockReason}
              {step===3 && readinessReadError && !briefProblem && (
                <button type="button" className="ml-2 underline" onClick={retryDocumentReadiness}>Retry document check</button>
              )}
            </span>
          )}
          {step < STEPS.length - 1 && step!==3 && (
            <button type="button" onClick={handleNext} disabled={!canProceed[step] || (step === 2 && !readiness.ready)}
              className="rounded-lg bg-[#213428] text-white px-6 py-3 text-sm font-bold disabled:opacity-40 hover:bg-[#3E4349]">Next</button>
          )}
          {(step === STEPS.length - 1 || step===3) && (
            <button type="button" onClick={handleGenerate} disabled={!!generateBlockReason || briefBusy} aria-busy={briefBusy}
              className="rounded-lg bg-[#213428] text-white px-6 py-3 text-sm font-bold disabled:opacity-40 hover:bg-[#3E4349]">
              {briefBusy?'Preparing client brief…':'Create Proposal'}
            </button>
          )}
        </div>
      </footer>
    </div>
  );
}

function createRequestId() {
  return globalThis.crypto?.randomUUID?.()
    || `proposal-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/** A label with a stacked list of values — the versions the proposal covers. */
function ReviewList({ label, values = [], last }) {
  return (
    <div className={`flex items-start justify-between gap-6 py-3 ${last ? '' : 'border-b border-[#E5E1D8]'}`}>
      <span className="text-[11px] uppercase tracking-[0.12em] text-[#A79E8C] pt-0.5">{label}</span>
      <ul
        className="text-sm text-[#1B1A1A] text-right space-y-0.5"
        style={{ fontFamily: 'Didact Gothic, sans-serif' }}
      >
        {values.length > 0
          ? values.map((value) => <li key={value}>{value}</li>)
          : <li>—</li>}
      </ul>
    </div>
  );
}

function ReviewRow({ label, value, last }) {
  return (
    <div className={`flex items-center justify-between py-3 ${last ? '' : 'border-b border-[#E5E1D8]'}`}>
      <span className="text-[11px] uppercase tracking-[0.12em] text-[#A79E8C]">{label}</span>
      <span
        className="text-sm text-[#1B1A1A] text-right"
        style={{ fontFamily: 'Didact Gothic, sans-serif' }}
      >
        {value}
      </span>
    </div>
  );
}