import { register } from 'node:module';
import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { act, create } from 'react-test-renderer';

register('./_mount-loader.mjs', import.meta.url);
const { base44 } = await import('../src/test/mocks/base44ClientMock.mjs');
const { default: Pilot } = await import('../src/components/projects/ProjectSharePilot.jsx');
const owner = '6a830b2bf5c2a90e258e4ba5';
const recipient = '6b08826467dcc0a46e0305e5';
const denial = status => { throw Object.assign(new Error(), { response: { status } }); };

for (const [label, id, action, respond, expected] of [
  ['disabled', owner, 'status', () => denial(404), []],
  ['authorised owner', owner, 'status', () => ({ active: false }), ['Check sharing', 'Share test project', 'Stop sharing']],
  ['authorised recipient without an active grant', recipient, 'list', () => ({ projects: [] }), ['Shared with Me']],
  ['unrelated user', 'unrelated', null, () => assert.fail('Unexpected request'), []],
  ['unverified pilot identity', recipient, 'list', () => denial(403), []],
  ['server unavailable', owner, 'status', () => denial(503), []],
  ['malformed response', recipient, 'list', () => ({}), []],
]) {
  test(label, async () => {
    const calls = [];
    base44.functions.invoke = async (name, payload) => {
      calls.push([name, payload]);
      return { data: respond() };
    };
    let tree;
    await act(async () => { tree = create(React.createElement(Pilot, { user: { id } })); });
    assert.deepEqual(tree.root.findAllByType('button').map(button => button.props.children), expected);
    assert.deepEqual(calls, action === null ? [] : [['projectSharePilot', {
      action, ...(action === 'status' ? { project_id: '6b0f16007eeae8b7d6170648' } : {}),
    }]]);
    await act(async () => tree.unmount());
  });
}
