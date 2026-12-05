import assert from 'node:assert/strict';
import { readSharePilotEnabled, readSharePilotConfiguration, SHARE_PILOT_FLAG_FIELD, sharePilotFlagPayload } from '../base44/shared/pilotShareFlag.js';

function mockSystemConfig(rows) {
  let callCount = 0;
  return {
    SystemConfig: {
      filter: async (_query, _opts) => {
        callCount += 1;
        if (rows instanceof Error) throw rows;
        return Array.isArray(rows) ? rows : { items: rows ? [rows] : [] };
      },
    },
    _callCount: () => callCount,
  };
}

async function run() {
  // Missing record (empty) -> disabled
  assert.equal(await readSharePilotEnabled(mockSystemConfig([])), false, 'missing record denies');

  // Field false -> disabled
  assert.equal(await readSharePilotEnabled(mockSystemConfig({ id: '1', [SHARE_PILOT_FLAG_FIELD]: false })), false, 'false field denies');

  // Field missing -> disabled
  assert.equal(await readSharePilotEnabled(mockSystemConfig({ id: '1' })), false, 'missing field denies');

  // Field non-true -> disabled
  assert.equal(await readSharePilotEnabled(mockSystemConfig({ id: '1', [SHARE_PILOT_FLAG_FIELD]: 'true' })), false, 'non-true denies');

  // Field true -> enabled
  assert.equal(await readSharePilotEnabled(mockSystemConfig({ id: '1', [SHARE_PILOT_FLAG_FIELD]: true })), true, 'true permits');

  // Read error -> fail closed
  assert.equal(await readSharePilotEnabled(mockSystemConfig(new Error('boom'))), false, 'read error fails closed');

  assert.deepEqual(await readSharePilotConfiguration(mockSystemConfig([{ share_pilot_enabled: true }])), { status: 'enabled' });
  assert.deepEqual(await readSharePilotConfiguration(mockSystemConfig([{ share_pilot_enabled: false }])), { status: 'disabled' });
  for (const rows of [[], [{}], [{ share_pilot_enabled: 'true' }], [{}, {}], new Error('read failed')]) {
    assert.equal((await readSharePilotConfiguration(mockSystemConfig(rows))).status, 'unavailable');
  }

  // Payload normalisation
  const payload = sharePilotFlagPayload({ enabled: 'yes', updatedBy: 'p', updatedAt: 't' });
  assert.equal(payload[SHARE_PILOT_FLAG_FIELD], false, 'payload coerces non-boolean to false');
  assert.equal(payload.share_pilot_updated_by, 'p');
  const on = sharePilotFlagPayload({ enabled: true, updatedBy: 'p', updatedAt: 't' });
  assert.equal(on[SHARE_PILOT_FLAG_FIELD], true, 'payload true preserved');

  console.log('share-pilot-enablement: all assertions passed');
}

run().catch((err) => { console.error(err); process.exit(1); });