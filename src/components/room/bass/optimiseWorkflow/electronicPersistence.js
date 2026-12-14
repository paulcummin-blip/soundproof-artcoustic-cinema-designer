import { beginSaveMeasurement } from '../../../systemHealth/saveReliabilityMonitor.js';

// Registered by the hydrated project save owner. All writes stay with that owner.
const owners = new Map();
const key = (projectId, versionId) => projectId + "::" + versionId;

export function registerElectronicPersistence(projectId, versionId, handler) {
  const scope = key(projectId, versionId);
  owners.set(scope, handler);
  return () => { if (owners.get(scope) === handler) owners.delete(scope); };
}

export function withElectronicPersistence(projectId, versionId, work, options) {
  console.info("[SP timed] "+Math.round(performance.now())+" save enter");const finish = beginSaveMeasurement(projectId, versionId, 'electronic');
  try {
    const owner = owners.get(key(projectId, versionId));
    if (!owner) throw new Error("The current project is not ready to save ADI settings.");
    return Promise.resolve(owner(work, options, finish)).then(result => {
      console.info("[SP timed] "+Math.round(performance.now())+" save ok");finish(true);
      return result;
    }, error => {
      console.info("[SP timed] "+Math.round(performance.now())+" save error");finish(false, error);
      throw error;
    });
  } catch (error) {
    console.info("[SP timed] "+Math.round(performance.now())+" save error");finish(false, error);
    throw error;
  }
}
