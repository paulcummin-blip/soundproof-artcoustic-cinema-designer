import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

// Synthetic users only. No network, SDK or persistence. The evaluator below
// understands exactly the rule vocabulary the shared Sound Proof access rules use
// for entities that carry no per-record account id: $and / $or / user_condition.
const load = (name) => JSON.parse(readFileSync(new URL(`../base44/entities/${name}.jsonc`, import.meta.url), 'utf8'));

const lookup = (user, path) => path.split('.').reduce((v, k) => (v == null ? v : v[k]), user);
const allows = (rule, user, record = {}) => {
  if (rule === undefined || rule === true) return true;
  if (!rule || rule === false) return false;
  if (rule.user_condition) {
    if (!user) return false;
    return Object.entries(rule.user_condition).every(([k, v]) => lookup(user, k) === v);
  }
  if (rule.$or) return rule.$or.some((r) => allows(r, user, record));
  if (rule.$and) return rule.$and.every((r) => allows(r, user, record));
  // Plain record-field condition, e.g. "data.published": true
  const entries = Object.entries(rule);
  if (entries.length === 1 && typeof entries[0][1] !== 'object') {
    return lookup({ data: record }, entries[0][0]) === entries[0][1];
  }
  throw new Error(`Unsupported rule shape: ${JSON.stringify(rule)}`);
};

const account = (access_level, enabled) => ({ role: 'user', data: { access_level, soundproof_access_enabled: enabled } });
const personas = {
  anonymous: null,
  fullAccess: account('FULL_ACCESS', true),
  soundProofOnly: account('SOUND_PROOF_ONLY', true),
  priceListOnly: account('PRICE_LIST_ONLY', false),
  // Demoted from Full Access: the projection can still read true until reconciled.
  demotedStaleFlag: account('PRICE_LIST_ONLY', true),
  suspendedOrExpired: account('FULL_ACCESS', false),
  invitedNoAccess: { role: 'user', data: {} },
  admin: { role: 'admin', data: {} },
};
const PROTECTED_CATALOGUES = ['Speaker', 'CompetitorSpeaker'];

for (const entity of PROTECTED_CATALOGUES) {
  test(`${entity}: only authorised Sound Proof users and administrators can read`, () => {
    const { read } = load(entity).rls;
    assert.equal(allows(read, personas.fullAccess), true);
    assert.equal(allows(read, personas.soundProofOnly), true);
    assert.equal(allows(read, personas.admin), true);
    for (const denied of ['anonymous', 'priceListOnly', 'demotedStaleFlag', 'suspendedOrExpired', 'invitedNoAccess']) {
      assert.equal(allows(read, personas[denied]), false, `${entity} must deny ${denied}`);
    }
  });

  test(`${entity}: catalogue management is administrator-only`, () => {
    const { rls } = load(entity);
    for (const op of ['create', 'update', 'delete']) {
      assert.equal(allows(rls[op], personas.admin), true);
      for (const name of ['anonymous', 'fullAccess', 'soundProofOnly', 'priceListOnly', 'invitedNoAccess']) {
        assert.equal(allows(rls[op], personas[name]), false, `${entity}.${op} must deny ${name}`);
      }
    }
  });
}

test('Speaker keeps its field-level pricing restriction', () => {
  const price = load('Speaker').properties.price.rls;
  assert.equal(allows(price.read, personas.admin), true);
  assert.equal(allows(price.write, personas.admin), true);
  assert.equal(allows(price.write, personas.fullAccess), false);
  assert.equal(price.read.$or.length, 3);
});

test('no Sound Proof data entity is left without a protected rule for every operation', () => {
  const dir = new URL('../base44/entities/', import.meta.url);
  // Deliberate, reviewed exceptions: User is platform-governed.
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.jsonc') && f !== 'User.jsonc')) {
    const { rls } = JSON.parse(readFileSync(new URL(file, dir), 'utf8'));
    assert.ok(rls, `${file} has no entity-level rls`);
    for (const op of ['read', 'create', 'update', 'delete']) {
      const covered = rls[op] !== undefined || (op !== 'read' && rls.write !== undefined);
      assert.ok(covered, `${file} leaves ${op} open`);
    }
  }
});

test('EducationDocument: published content is readable only by authorised Sound Proof users and administrators', () => {
  const { read } = load('EducationDocument').rls;
  const published = { published: true };
  const draft = { published: false };
  for (const ok of ['fullAccess', 'soundProofOnly', 'admin']) {
    assert.equal(allows(read, personas[ok], published), true, `${ok} reads published`);
  }
  for (const denied of ['anonymous', 'priceListOnly', 'demotedStaleFlag', 'suspendedOrExpired', 'invitedNoAccess']) {
    assert.equal(allows(read, personas[denied], published), false, `${denied} must be denied published content`);
  }
  assert.equal(allows(read, personas.admin, draft), true, 'admin still sees drafts');
  assert.equal(allows(read, personas.fullAccess, draft), false, 'drafts stay hidden from users');
  assert.equal(allows(read, personas.soundProofOnly, draft), false);
});

test('EducationDocument: management stays administrator-only', () => {
  const { rls } = load('EducationDocument');
  for (const op of ['create', 'update', 'delete']) {
    assert.equal(allows(rls[op], personas.admin), true);
    for (const name of ['anonymous', 'fullAccess', 'soundProofOnly', 'priceListOnly', 'invitedNoAccess']) {
      assert.equal(allows(rls[op], personas[name]), false, `${op} must deny ${name}`);
    }
  }
});

test('Education navigation and route use the Sound Proof capability', () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const layout = read('../src/Layout.jsx');
  const item = layout.split('\n').find((l) => l.includes('title: "Education"'));
  assert.ok(item.includes('capability: "soundProof"'));
  assert.ok(!item.includes('alwaysVisible'));
  const app = read('../src/App.jsx');
  const route = app.split('\n').find((l) => l.includes('path="/Education"'));
  assert.match(route, /<AccessGate capability="soundProof"><Education \/><\/AccessGate>/);
  const hook = read('../src/components/education/useEducationNewContent.js');
  assert.match(hook, /hasCapability\(user, 'soundProof'\)/);
  const adminRoute = app.split('\n').find((l) => l.includes('path="/admin/education"'));
  assert.match(adminRoute, /AccessGate masterAdmin/);
});

test('no read rule admits every signed-in user by role alone', () => {
  const dir = new URL('../base44/entities/', import.meta.url);
  const reviewedPublic = new Set();
  const rolesOf = (rule) => JSON.stringify(rule).includes('"role":"user"');
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.jsonc') && f !== 'User.jsonc')) {
    if (reviewedPublic.has(file)) continue;
    const { rls } = JSON.parse(readFileSync(new URL(file, dir), 'utf8'));
    const read = rls.read;
    assert.ok(read && read !== true && Object.keys(read).length > 0, `${file} read is open`);
    assert.equal(rolesOf(read), false, `${file} read admits any signed-in user by role`);
  }
});