// Mock for @/api/base44Client. useProjectLoader calls:
//   base44.functions.invoke('migrateProjectVersions', {...})
//   base44.entities.ProjectVersion.update(versionId, {...})
//   base44.entities.ProjectVersion.list(...)
// All are recorded so the test can assert on them; all resolve immediately.

const functionInvocations = [];
const versionUpdates = [];
const versionListCalls = [];

import { projectUpdates } from './projectEntityMock.mjs';

const userUpdates = [];
const projectRecords = new Map();
const profile = { default_measurement_unit: undefined };

const base44 = {
  functions: {
    invoke: async (name, payload) => {
      functionInvocations.push({ name, payload });
      // migrateProjectVersions returns the version records it touched.
      if (name === 'migrateProjectVersions') {
        return { data: payload?.versionIds?.map((id) => ({ id, version_number: 1 })) || [] };
      }
      return { data: {} };
    },
  },
  entities: {
    ProjectVersion: {
      update: async (versionId, data) => {
        versionUpdates.push({ versionId, data });
        return { id: versionId, ...data };
      },
      list: async (opts) => {
        versionListCalls.push(opts);
        return [];
      },
    },
    // Stateful stand-in for the stored Project records: update merges the
    // supplied fields into the stored record and returns it; filter({id}) reads it.
    Project: {
      update: async (id, data) => {
        projectUpdates.push({ id, data }); // shared write log (see projectEntityMock)
        const stored = { ...(projectRecords.get(id) || { id }), ...data };
        projectRecords.set(id, stored);
        return { ...stored };
      },
      filter: async (query) => {
        const rec = projectRecords.get(query?.id);
        return rec ? [{ ...rec }] : [];
      },
    },
  },
  auth: {
    me: async () => ({ id: 'test-user', email: 'test@test', role: 'admin', ...profile }),
    updateMe: async (data) => {
      userUpdates.push(data);
      Object.assign(profile, data);
      return { id: 'test-user', ...profile };
    },
  },
};

export { projectRecords, userUpdates, profile, base44, functionInvocations, versionUpdates, versionListCalls };