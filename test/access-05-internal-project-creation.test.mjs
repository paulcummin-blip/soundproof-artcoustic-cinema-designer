/**
 * ACCESS-05 — Internal Artcoustic project creation regression tests.
 *
 * Validates that createProfessionalProject restores the supported internal
 * account creation path without weakening external dealer requirements.
 *
 * These tests use source inspection (matching the existing safeguards test
 * pattern) to verify the function's structure without executing it against
 * a live database.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const entryPath = fileURLToPath(new URL('../base44/functions/createProfessionalProject/entry.ts', import.meta.url));
const entry = readFileSync(entryPath, 'utf8');

// ── Internal account bypass ──────────────────────────────────────────

test('internal account classification is resolved from the server-side Account record', () => {
  // The internal determination must read the Account entity via the service
  // role, not from the client request body, email or frontend flag.
  assert.match(entry, /base44\.asServiceRole\.entities\.Account\.filter\(\s*\{\s*id:\s*accountId\s*\}\s*\)/);
  assert.match(entry, /resolvedAccount/);
});

test('internal classification checks both account_type and dealer_group', () => {
  // Must check account_type === 'internal' OR dealer_group === 'INTERNAL'
  assert.match(entry, /account_type\s*===\s*['"]internal['"]/);
  assert.match(entry, /dealer_group\s*===\s*['"]INTERNAL['"]/);
});

test('isInternalAccount is scoped to non-admin users', () => {
  assert.match(entry, /const isInternalAccount = !isAdmin && Boolean\(/);
});

test('the dealer identity check is skipped for server-resolved INTERNAL accounts', () => {
  // The associateMemberDealerIdentityCore call must be guarded by !isInternalAccount
  assert.match(entry, /if \(!accessContext\.isMasterAdmin && !isInternalAccount\)\s*\{[\s\S]*?associateMemberDealerIdentityCore/);
});

test('the dealerAccountId requirement is skipped for INTERNAL accounts', () => {
  // The dealerAccountId existence check must include !isInternalAccount
  assert.match(entry, /if \(!isAdmin && !isInternalAccount && \(!dealerAccountId/);
});

test('internal accounts do not require a blanket admin bypass', () => {
  // The admin bypass must remain separate (isAdmin only), not extended to
  // internal accounts. The admin bypass block must NOT reference isInternalAccount.
  const adminBypassMatch = entry.match(/if \(isAdmin\)\s*\{[\s\S]*?commercial_tier:\s*['"]INTERNAL['"]/);
  assert.ok(adminBypassMatch, 'admin bypass with INTERNAL commercial_tier must exist');
  assert.doesNotMatch(adminBypassMatch[0], /isInternalAccount/);
});

// ── External dealer requirements preserved ───────────────────────────

test('external dealers still require dealer identity resolution', () => {
  // The associateMemberDealerIdentityCore call and DEALER_NOT_LINKED rejection
  // must remain for non-internal, non-admin users.
  assert.match(entry, /associateMemberDealerIdentityCore\(base44, user\.id, accessContext\)/);
  assert.match(entry, /status:\s*['"]DEALER_NOT_LINKED['"]/);
});

test('external dealers with missing dealerAccountId are still rejected', () => {
  assert.match(entry, /if \(!isAdmin && !isInternalAccount && \(!dealerAccountId \|\| dealerAccountId === ''\)\)/);
});

test('the dealer identity rejection message is preserved', () => {
  assert.match(entry, /Your Sound Proof membership could not be matched to its verified dealer company/);
});

// ── Promotion and commercial rules ───────────────────────────────────

test('the promotion path is unchanged for internal accounts', () => {
  // Internal accounts go through the same promotion/capacity paths as
  // external dealers. The promotion path must still exist.
  assert.match(entry, /creationPath === 'promotion'/);
  assert.match(entry, /PromotionUsage\.create/);
  assert.match(entry, /UNLIMITED_PRO_PROJECTS/);
});

test('the capacity path is unchanged for internal accounts', () => {
  assert.match(entry, /OUT_OF_CAPACITY/);
  assert.match(entry, /PROJECT_ACTIVATION/);
  assert.match(entry, /delta:\s*-1/);
});

test('project ownership uses the authenticated user accountId for internal accounts', () => {
  // account_id must be set from accountId (the authenticated user's account),
  // not from a client-supplied value.
  assert.match(entry, /account_id:\s*accountId/);
});

// ── Safeguards preserved ─────────────────────────────────────────────

test('authentication and capability checks are unchanged', () => {
  assert.match(entry, /base44\.auth\.me\(\)/);
  assert.match(entry, /assertCapability\(accessContext,\s*['"]soundProof['"]\)/);
});

test('account lookup failure still fails closed', () => {
  assert.match(entry, /catch \(acctErr\)[\s\S]*?ELIGIBILITY_CHECK_FAILED/);
});

test('per-account creation lock is still acquired', () => {
  assert.match(entry, /acquireCreationLock\(service, accountId/);
  assert.match(entry, /finally\s*\{[\s\S]*?releaseCreationLock\(service, accountId, lock\.token\)/);
});

test('idempotency and recovery are unchanged', () => {
  assert.match(entry, /findExistingReceipt/);
  assert.match(entry, /createPendingReceipt/);
  assert.match(entry, /completeReceipt/);
  assert.match(entry, /reconcilePendingReceipt/);
});

test('no automatic refund or project deletion on failure', () => {
  assert.doesNotMatch(entry, /Project\.delete\(project\.id\)/);
  assert.doesNotMatch(entry, /Project\.delete\(promoProject\.id\)/);
});

test('the resolvedAccount is reused for eligibility to avoid a duplicate query', () => {
  assert.match(entry, /let account = resolvedAccount \|\| null/);
});

// ── No client-supplied bypass ────────────────────────────────────────

test('the internal classification does not read from the request body', () => {
  // The isInternalAccount determination must not reference body.* fields
  const isInternalBlock = entry.match(/const isInternalAccount[\s\S]*?;/);
  assert.ok(isInternalBlock, 'isInternalAccount declaration must exist');
  assert.doesNotMatch(isInternalBlock[0], /body\./);
});

test('the internal classification does not rely on email addresses', () => {
  const isInternalBlock = entry.match(/const isInternalAccount[\s\S]*?;/);
  assert.ok(isInternalBlock);
  assert.doesNotMatch(isInternalBlock[0], /email/i);
});