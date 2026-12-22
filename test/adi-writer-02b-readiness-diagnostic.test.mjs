/**
 * ADI-WRITER-02B.1 — readiness diagnostics and access resolution.
 *
 * These tests exercise the diagnostic that now reports a rejected readiness check, and
 * they protect the access rule the function applies. Nothing here makes a provider
 * request, opens a round or touches a live project.
 *
 * The five response shapes the interface must survive are covered: a successful
 * readiness check, an explicit administrator refusal issued by the function, a generic
 * platform-level HTTP 403, an authentication failure and an unavailable function.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  BACKEND_REFUSAL_CODE,
  describeEvaluationRequestFailure,
} from '../src/components/adiWriter/evaluationRequestDiagnostic.js';

const frontendAdmin = { isMasterAdmin: true, basis: 'session_role_admin' };
const frontendDealer = { isMasterAdmin: false, basis: 'none' };

/** The shape the SDK's response interceptor actually produces. */
function base44Error({ status, data, message = `Request failed with status code ${status}` }) {
  return { name: 'Base44Error', message, status, code: undefined, data };
}

test('a successful readiness check produces no diagnostic at all', () => {
  assert.equal(describeEvaluationRequestFailure({ operation: 'Readiness check', action: 'plan', error: null }), null);
  assert.equal(describeEvaluationRequestFailure({ operation: 'Readiness check', action: 'plan', error: undefined }), null);
});

test('an explicit administrator refusal is reported from the function, not from the status text', () => {
  const error = base44Error({
    status: 403,
    data: {
      ok: false,
      error: 'Master administrator access is required to run the writer comparison.',
      code: BACKEND_REFUSAL_CODE,
      access_reason: 'ACCOUNT_NOT_LINKED',
      resolved_access_level: null,
      correlation_id: '9f4c1d0e-1111-4a2b-8c3d-0123456789ab',
    },
  });

  const diagnostic = describeEvaluationRequestFailure({
    operation: 'Readiness check',
    action: 'plan',
    error,
    frontend: frontendDealer,
  });

  assert.equal(diagnostic.classification, 'backend_refusal');
  assert.equal(diagnostic.status, 403);
  assert.equal(diagnostic.backendCode, BACKEND_REFUSAL_CODE);
  assert.equal(
    diagnostic.backendMessage,
    'Master administrator access is required to run the writer comparison.',
  );
  assert.equal(diagnostic.accessReason, 'ACCOUNT_NOT_LINKED');
  assert.match(diagnostic.statement, /refused the request/);
  assert.match(diagnostic.statement, /not linked to a Sound Proof account/);
  assert.equal(diagnostic.requestId, '9f4c1d0e-1111-4a2b-8c3d-0123456789ab');
  assert.equal(diagnostic.requestIdSource, 'function');
  assert.equal(diagnostic.frontendMasterAdmin, false);
  // The generic SDK sentence must never be the explanation when the function stated one.
  assert.doesNotMatch(diagnostic.statement, /Request failed with status code/);
});

test('a refusal is still reported as a refusal when the browser believes it is an administrator', () => {
  const diagnostic = describeEvaluationRequestFailure({
    operation: 'Readiness check',
    error: base44Error({ status: 403, data: { error: 'Refused.', code: BACKEND_REFUSAL_CODE } }),
    frontend: frontendAdmin,
  });
  assert.equal(diagnostic.classification, 'backend_refusal');
  assert.equal(diagnostic.frontendMasterAdmin, true);
  assert.equal(diagnostic.frontendMasterAdminBasis, 'session_role_admin');
  // No reason was returned, so none is invented.
  assert.equal(diagnostic.accessReason, null);
  assert.match(diagnostic.statement, /without stating a further reason/);
});

test('a generic platform 403 does not claim the function refused the request', () => {
  const error = {
    name: 'Base44Error',
    message: 'Request failed with status code 403',
    status: 403,
    data: '<html><body>Forbidden</body></html>',
    originalError: { config: { requestId: '3f9a1b2c-4d5e-4f60-8a71-9b2c3d4e5f60' } },
  };

  const diagnostic = describeEvaluationRequestFailure({
    operation: 'Readiness check',
    action: 'plan',
    error,
    frontend: frontendAdmin,
  });

  assert.equal(diagnostic.classification, 'platform_rejection');
  assert.equal(diagnostic.status, 403);
  assert.equal(diagnostic.backendCode, null);
  assert.equal(diagnostic.backendMessage, null);
  assert.match(diagnostic.statement, /does not establish/);
  assert.doesNotMatch(diagnostic.statement, /refused the request/);
  assert.equal(diagnostic.requestId, '3f9a1b2c-4d5e-4f60-8a71-9b2c3d4e5f60');
  assert.equal(diagnostic.requestIdSource, 'browser_request');
});

test('an authentication failure is distinguished from a permission refusal', () => {
  const diagnostic = describeEvaluationRequestFailure({
    operation: 'Readiness check',
    error: base44Error({ status: 401, data: { error: 'Unauthorized' } }),
    frontend: frontendAdmin,
  });
  assert.equal(diagnostic.classification, 'authentication_failure');
  assert.match(diagnostic.statement, /not authenticated/);
});

test('an unavailable function is distinguished from a refusal', () => {
  const missing = describeEvaluationRequestFailure({
    operation: 'Readiness check',
    error: base44Error({ status: 404, data: { error: 'Not found' } }),
  });
  assert.equal(missing.classification, 'function_unavailable');
  assert.match(missing.statement, /may not be deployed in this environment/);

  const gateway = describeEvaluationRequestFailure({
    operation: 'Readiness check',
    error: base44Error({ status: 502, data: 'Bad gateway' }),
  });
  assert.equal(gateway.classification, 'platform_unavailable');
});

test('a request that never reached the platform is not reported as a permission decision', () => {
  const diagnostic = describeEvaluationRequestFailure({
    operation: 'Readiness check',
    error: { name: 'Error', message: 'Network Error' },
  });
  assert.equal(diagnostic.classification, 'network_failure');
  assert.equal(diagnostic.status, null);
  assert.match(diagnostic.statement, /connection failure/);
});

test('the diagnostic carries no credential, header set, email address or raw body', () => {
  const error = {
    name: 'Base44Error',
    message: 'Request failed with status code 403',
    status: 403,
    data: {
      error: 'Master administrator access is required to run the writer comparison.',
      code: BACKEND_REFUSAL_CODE,
      authorization: 'Bearer sk-live-should-never-appear',
      email: 'someone@example.com',
      stack: 'Error: at handler (/app/entry.ts:1:1)',
    },
    config: { headers: { authorization: 'Bearer sk-live-should-never-appear' } },
    originalError: { config: { headers: { authorization: 'Bearer sk-live-should-never-appear' } } },
  };

  const diagnostic = describeEvaluationRequestFailure({ operation: 'Readiness check', error });
  const serialised = JSON.stringify(diagnostic);

  assert.doesNotMatch(serialised, /sk-live-should-never-appear/);
  assert.doesNotMatch(serialised, /someone@example\.com/);
  assert.doesNotMatch(serialised, /Bearer/);
  assert.doesNotMatch(serialised, /entry\.ts/);
  assert.equal(diagnostic.environment !== undefined, true);
});

test('the client configuration this build is calling with is reported', () => {
  const diagnostic = describeEvaluationRequestFailure({
    operation: 'Readiness check',
    error: base44Error({ status: 404, data: { error: 'Not found' } }),
    client: { functionsVersion: 'fver_9c1d2e3f', backendHost: 'preview.example.internal' },
  });
  assert.equal(diagnostic.functionVersion, 'fver_9c1d2e3f');
  assert.equal(diagnostic.backendHost, 'preview.example.internal');
});

test('the access rule and the non-chargeable readiness path are still in place', () => {
  const entry = readFileSync(new URL('../base44/functions/runWriterEvaluation/entry.ts', import.meta.url), 'utf8');
  // The one access rule still decides, and it still returns its own refusal.
  assert.match(entry, /evaluationAccess\(accessContext\)/);
  assert.match(entry, /if \(!access\.allowed\)/);
  assert.match(entry, /code: 'MASTER_ADMIN_REQUIRED'/);
  // No alternative administrator identity or bypass was introduced.
  assert.doesNotMatch(entry, /role === 'admin'/);
  assert.doesNotMatch(entry, /bypass/i);
  // Readiness stays free of chargeable work.
  assert.match(entry, /chargeable_requests_made: 0/);

  const hook = readFileSync(new URL('../src/components/adiWriter/useWriterEvaluation.js', import.meta.url), 'utf8');
  // Retry repeats the readiness action alone: it never starts a round or a version.
  assert.match(hook, /invoke\(\{ action: "plan" \}\)/);
  assert.match(hook, /setPlanDiagnostic\(null\)/);
});