import { getCapacityLedgerEntries } from './capacityAuthority.js';

export async function readRsAllocations(service, masterId, storeId) {
  const entries = await getCapacityLedgerEntries(service, storeId);
  const allocations = new Map();
  for (const entry of entries) {
    if (entry.transaction_type !== 'RICHER_SOUNDS_TRANSFER' || entry.delta <= 0) continue;
    if (entry.source_ref?.source_account_id !== masterId || entry.source_ref?.reversal_of) continue;
    const id = entry.transfer_id;
    const rows = await service.entities.CreditTransfer.filter({ transfer_id: id });
    if (rows.length !== 1) throw new Error('RS_ALLOCATION_RECORD_UNVERIFIED');
    const operation = rows[0];
    if (operation.state !== 'completed') continue;
    if (operation.direction !== 'forward' || operation.destination_account_id !== storeId ||
        operation.source_account_id !== masterId || operation.amount !== entry.delta || allocations.has(id)) {
      throw new Error('RS_ALLOCATION_RECORD_MISMATCH');
    }
    allocations.set(id, { id, available: entry.delta, date: operation.created_at || '' });
  }
  const attributed = new Map();
  for (const entry of entries) {
    if (entry.transaction_type === 'PROJECT_ACTIVATION') {
      const allocation = allocations.get(entry.source_ref?.rs_allocation_id);
      if (!allocation) throw new Error('RS_LEGACY_CONSUMPTION_REQUIRES_RECONCILIATION');
      allocation.available += entry.delta;
      attributed.set(entry.id, allocation);
    } else if (entry.transaction_type === 'RICHER_SOUNDS_TRANSFER' && entry.delta < 0 && entry.source_ref?.reversal_of) {
      const allocation = allocations.get(entry.source_ref.reversal_of);
      if (!allocation) throw new Error('RS_RECLAIM_RECORD_UNVERIFIED');
      allocation.available += entry.delta;
    }
  }
  for (const entry of entries) {
    if (entry.transaction_type === 'REVERSAL' && attributed.has(entry.reversal_of)) {
      attributed.get(entry.reversal_of).available += entry.delta;
    }
  }
  const result = [...allocations.values()].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  if (result.some(a => a.available < 0)) throw new Error('RS_ALLOCATION_BALANCE_INVALID');
  return result;
}

export async function hasPendingStoreCharge(service, accountId, ownRequestId = null) {
  const rows = await service.entities.ProjectCreationReceipt.filter({ account_id: accountId, status: 'PENDING' });
  return rows.some(row => row.request_id !== ownRequestId && row.creation_path !== 'promotion');
}

export function rsCentralPosition(entries) {
  const targets = new Map();
  const earned = new Map();
  let balance = 0;
  for (const entry of entries) {
    balance += entry.delta;
    const ref = entry.source_ref;
    if (ref?.reward_program !== 'UK_TURNOVER_REWARD_COLLECTIVE_RS') continue;
    const year = Number(ref.calendar_year);
    if (entry.delta === 0 && Number.isSafeInteger(ref.verified_entitlement)) {
      const old = targets.get(year);
      if (!old || ref.entitlement_calculated_at > old.entitlement_calculated_at) targets.set(year, ref);
    } else earned.set(year, (earned.get(year) ?? 0) + entry.delta);
  }
  const outstanding = [...targets].reduce((n, [year, ref]) =>
    n + Math.max(0, (earned.get(year) ?? 0) - ref.verified_entitlement), 0);
  return { balance, outstanding, spendable: Math.max(0, balance - outstanding) };
}
