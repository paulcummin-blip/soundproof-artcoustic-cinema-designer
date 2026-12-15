import { assertSessionWriteAllowed } from './authRecovery.js';

// Keep reads, renewal, release and account verification available. A rejected
// background check must also pause timers that run outside the mounted editor.
const engineeringWrites = new Set(['update', 'create', 'update_many', 'delete_many']);
const mutations = new Set([
  'saveDesignContext', 'saveSharedReportSnapshot', 'commitReportDesignIntent', 'generateReportDesignIntent',
  'generateProposal', 'generateProposalCopy', 'regenerateProposalSection', 'persistProposalSectionEdit',
  'appendProposalEdit', 'approveProposalSection', 'transitionProposalStatus', 'duplicateProposal',
  'deleteProposals', 'publishEngineering', 'manageProjectAnalysisCache', 'setProjectCommercialOutcome',
]);
const entityWrites = new Set(['create', 'update', 'delete', 'bulkCreate', 'bulkDelete', 'updateMany', 'deleteMany', 'importEntities']);
export function protectSessionWrites(client) {
  const functions = new Proxy(client.functions, { get(target, key) {
    if (key !== 'invoke' && key !== 'invokeOptional') return Reflect.get(target, key);
    return (name, body, ...rest) => {
      if (mutations.has(name) ||
          (name === 'manageMonitoredOperation' && (body?.operation_type === 'report_export' ||
            ['report_upload_prepare','report_upload_put','report_upload_recover','report_record_put'].includes(body?.action))) ||
          (name === 'projectSharePilot' && body?.action === 'save') ||
          (name === 'sharedEngineeringPersistence' && engineeringWrites.has(body?.op))) {
        try { assertSessionWriteAllowed(); } catch (error) { return Promise.reject(error); }
      }
      return target[key](name, body, ...rest);
    };
  } });
  const entities = new Proxy(client.entities, { get(target, key) {
    const api = Reflect.get(target, key);
    if (!api || typeof api !== 'object') return api;
    return new Proxy(api, { get(owner, method) {
      if (!entityWrites.has(method)) return Reflect.get(owner, method);
      return async (...args) => {
        assertSessionWriteAllowed();
        return owner[method](...args);
      };
    } });
  } });
  return new Proxy(client, { get(target, key) {
    if (key === 'functions') return functions;
    if (key === 'entities') return entities;
    return Reflect.get(target, key);
  } });
}
