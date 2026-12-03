import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const pilotId = '6b0ff86fd92c4be615ed8710';
const sameAccount = { role: 'user', data: { account_id: 'dealer', access_level: 'FULL_ACCESS', soundproof_access_enabled: true } };
const outsider = { ...sameAccount, data: { ...sameAccount.data, account_id: 'other' } };
const admin = { role: 'admin' };

// Model supported predicate semantics locally. Hosted acceptance must verify actual RLS.
function matches(rule, context) {
  return Object.entries(rule).every(([key, value]) => {
    if (key === '$and') return value.every(branch => matches(branch, context));
    if (key === '$or') return value.some(branch => matches(branch, context));
    if (key === 'user_condition') return matches(value, context.user);
    const actual = key.split('.').reduce((record, part) => record?.[part], context);
    if (value?.$ne !== undefined) return actual !== value.$ne;
    if (value?.$nin) return !value.$nin.includes(actual);
    if (typeof value === 'string' && value.startsWith('{{user.')) {
      return matches({ [key]: context.user.data?.account_id }, context);
    }
    return actual === value;
  });
}

for (const name of ['Project', 'ProjectVersion']) {
  const schema = JSON.parse(readFileSync(new URL(`../base44/entities/${name}.jsonc`, import.meta.url)));
  test(`${name} preserves legacy access and denies direct writes on controlled records`, () => {
    for (const operation of ['update', 'delete']) {
      const rule = schema.rls[operation];
      for (const [user, allowed] of [[sameAccount, true], [outsider, false], [admin, true]]) {
        for (const flag of [{}, { controlled_save: false }]) {
          assert.equal(matches(rule, { user, data: { account_id: 'dealer', ...flag } }), allowed);
        }
        assert.equal(matches(rule, { user, data: { account_id: 'dealer', controlled_save: true } }), false);
      }
    }
  });

  test(`${name} defaults to ordinary creation and the flag is protected from app users and admins`, () => {
    const flag = schema.properties.controlled_save;
    assert.equal(flag.default, false);
    for (const user of [sameAccount, admin]) {
      assert.equal(matches(schema.rls.create, { user, data: { account_id: 'dealer', project_id: 'another-project' } }), name === 'ProjectVersion' || user === admin);
      for (const operation of ['create', 'update', 'write']) {
        assert.equal(matches(flag.rls[operation], { user, data: { controlled_save: true } }), false);
        assert.equal(matches(flag.rls[operation], { user, data: { controlled_save: false } }), false);
      }
      if (name === 'ProjectVersion') {
        assert.equal(matches(schema.rls.create, { user, data: { account_id: 'dealer', project_id: pilotId } }), false);
      }
    }
  });
}
