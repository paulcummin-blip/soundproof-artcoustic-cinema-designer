import { rsCommercialReleaseOpen, rsCommercialReleaseBlocked } from '../../shared/richerSoundsCommercialRelease.js';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { resolveRicherSoundsAdminContext, RICHER_SOUNDS_DEALER_GROUP } from '../../shared/richerSoundsAdminAuthority.js';
import { getCapacityLedgerEntries } from '../../shared/capacityAuthority.js';
import { acquireCreationLock, releaseCreationLock } from '../../shared/projectCreationLock.js';
import { hasPendingStoreCharge, readRsAllocations, rsCentralPosition } from '../../shared/rsAllocationLedger.js';

const fail = (error, status = 409) => Response.json({ error }, { status });
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

async function findOperation(service, id) {
  const rows = await service.entities.CreditTransfer.filter({ transfer_id: id });
  if (rows.length > 1) throw new Error('RS_TRANSFER_ID_AMBIGUOUS');
  return rows[0];
}

async function findLeg(service, operation, side) {
  const key = 'rs_transfer:' + operation.transfer_id + ':' + side;
  const rows = await service.entities.CapacityLedger.filter({ idempotency_key: key });
  const source = side === 'SOURCE';
  const payload = {
    account_id: source ? operation.source_account_id : operation.destination_account_id,
    delta: (source ? -1 : 1) * operation.amount,
    transaction_type: 'RICHER_SOUNDS_TRANSFER',
    idempotency_key: key,
    transfer_id: operation.transfer_id,
    source_system: 'SOUND_PROOF',
    source_ref: {
      transfer_id: operation.transfer_id,
      source_account_id: operation.source_account_id,
      destination_account_id: operation.destination_account_id,
      ...(operation.reversal_of ? { reversal_of: operation.reversal_of } : {}),
    },
    reason: operation.reversal_of ? 'Richer Sounds unused token reclaim' : 'Richer Sounds token allocation',
  };
  if (rows.length > 1 || rows.some(row => row.account_id !== payload.account_id || row.delta !== payload.delta ||
    row.transfer_id !== payload.transfer_id || row.transaction_type !== payload.transaction_type)) {
    throw new Error('RS_TRANSFER_LEG_MISMATCH');
  }
  return { row: rows[0], payload };
}

async function writeLeg(service, operation, side, setUncertain) {
  const existing = await findLeg(service, operation, side);
  if (existing.row) return existing.row;
  setUncertain(true);
  try {
    const written = await service.entities.CapacityLedger.create(existing.payload);
    if (written?.id) {
      setUncertain(false);
      return written;
    }
  } catch { /* Read back by deterministic identity before reporting an uncertain write. */ }
  const confirmed = await findLeg(service, operation, side);
  if (!confirmed.row?.id) throw new Error('RS_TRANSFER_LEG_UNCONFIRMED');
  setUncertain(false);
  return confirmed.row;
}

export default async function(req) {
  const client = createClientFromRequest(req);
  const service = client.asServiceRole;
  const locks = [];
  let uncertain = false;
  const setUncertain = value => { uncertain = value; };
  try {
    const user = await client.auth.me();
    if (!user) return fail('UNAUTHENTICATED', 401);
    const ctx = await resolveRicherSoundsAdminContext(client, user);
    if (!ctx.allowed) return fail(ctx.reason || 'FORBIDDEN', 403);
    if (!rsCommercialReleaseOpen) return rsCommercialReleaseBlocked();
    const body = await req.json();
    const operationId = String(body.request_id ?? '').toLowerCase();
    const amount = body.amount;
    if (!uuid.test(operationId) || !Number.isSafeInteger(amount) || amount < 1) return fail('INVALID_REQUEST_OR_AMOUNT', 400);
    const reverse = body.action === 'reverse';
    if (!reverse && body.action !== 'transfer') return fail('INVALID_ACTION', 400);
    const masterId = ctx.masterAccountId;
    if (!masterId) return fail('MASTER_NOT_FOUND');
    const original = reverse ? await findOperation(service, body.transfer_id) : null;
    if (reverse && (!original || original.direction !== 'forward' || original.state !== 'completed' ||
        original.source_account_id !== masterId)) return fail('ALLOCATION_NOT_FOUND', 404);
    const branchId = reverse ? original.destination_account_id : String(body.destination_account_id ?? '');
    if (!branchId || branchId === masterId) return fail('INVALID_BRANCH', 400);
    for (const accountId of [masterId, branchId]) {
      const lock = await acquireCreationLock(service, accountId);
      if (!lock.acquired) return fail('RS_CAPACITY_BUSY');
      locks.push({ accountId, token: lock.token });
    }
    const [branch] = await service.entities.Account.filter({ id: branchId });
    if (!branch || branch.dealer_group !== RICHER_SOUNDS_DEALER_GROUP) return fail('NOT_RICHER_SOUNDS', 400);
    let operation = await findOperation(service, operationId);
    const sourceId = reverse ? branchId : masterId;
    const destinationId = reverse ? masterId : branchId;
    if (operation && (operation.source_account_id !== sourceId || operation.destination_account_id !== destinationId ||
        operation.direction !== (reverse ? 'reverse' : 'forward') || operation.amount !== amount ||
        (operation.reversal_of ?? null) !== (original?.transfer_id ?? null))) return fail('RS_REQUEST_ID_CONFLICT');
    const before = operation && await findLeg(service, operation, 'SOURCE');
    if (!before?.row) {
      if (reverse) {
        if (await hasPendingStoreCharge(service, branchId)) return fail('RS_STORE_CHARGE_PENDING');
        const allocations = await readRsAllocations(service, masterId, branchId);
        if ((allocations.find(a => a.id === original.transfer_id)?.available ?? 0) < amount) return fail('INSUFFICIENT_UNUSED_ALLOCATION');
      } else {
        if (branch.soundproof_eligible !== true) return fail('BRANCH_NOT_ELIGIBLE');
        if (await hasPendingStoreCharge(service, masterId)) return fail('RS_CENTRAL_CHARGE_PENDING');
        const ledger = await getCapacityLedgerEntries(service, masterId);
        if (rsCentralPosition(ledger).spendable < amount) return fail('INSUFFICIENT_CREDITS');
      }
    }
    if (!operation) {
      setUncertain(true);
      operation = await service.entities.CreditTransfer.create({
        transfer_id: operationId, direction: reverse ? 'reverse' : 'forward',
        source_account_id: sourceId, destination_account_id: destinationId,
        source_account_name: reverse ? branch.name : ctx.masterAccount.name,
        destination_account_name: reverse ? ctx.masterAccount.name : branch.name,
        actor_user_id: ctx.actorUser.id, actor_email: ctx.actorUser.email,
        actor_is_master_admin: ctx.isMasterAdmin,
        amount, reversal_of: original?.transfer_id ?? null,
        note: typeof body.note === 'string' ? body.note.slice(0, 280) : null,
        state: 'pending', created_at: new Date().toISOString(),
      });
      if (!operation?.id) throw new Error('RS_TRANSFER_RECEIPT_UNCONFIRMED');
      setUncertain(false);
    }
    if (operation.state !== 'completed') {
      const debit = await writeLeg(service, operation, 'SOURCE', setUncertain);
      await service.entities.CreditTransfer.update(operation.id, { source_leg_id: debit.id, state: 'partial' });
      const credit = await writeLeg(service, operation, 'TARGET', setUncertain);
      operation = await service.entities.CreditTransfer.update(operation.id, {
        destination_leg_id: credit.id, state: 'completed', completed_at: new Date().toISOString(),
      });
    }
    return Response.json({ transfer_id: operationId, state: operation.state, amount,
      source_account_id: sourceId, destination_account_id: destinationId });
  } catch (error) {
    return Response.json({ error: 'TRANSFER_RECONCILIATION_REQUIRED', message: error?.message }, { status: 409 });
  } finally {
    if (!uncertain) for (const lock of locks.reverse()) await releaseCreationLock(service, lock.accountId, lock.token);
  }
}
