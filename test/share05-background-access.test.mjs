import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { transformSync } from 'esbuild';
import React, { createContext, useState, useContext, useEffect, useRef } from 'react';
import { create, act } from 'react-test-renderer';
import * as recovery from '../src/lib/authRecovery.js';

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

test('mounted access provider keeps routine checks silent and failed checks blocked until verified', async () => {
  const listeners = new EventTarget();
  const visibility = new EventTarget();
  visibility.visibilityState = 'visible';
  const initial = deferred();
  let next = initial;
  let timer, timerDelay, view, snapshot, calls = 0, mounts = 0;
  const account = { id: 'test-user', role: 'user', account_id: 'test-account' };
  const allowed = { data: { allowed: true, user: account } };
  const fakeWindow = {
    location: { search: '', pathname: '/RoomDesigner', hash: '' },
    addEventListener: listeners.addEventListener.bind(listeners),
    removeEventListener: listeners.removeEventListener.bind(listeners),
    setInterval: (callback, delay) => { timer = callback; timerDelay = delay; return 1; },
    clearInterval: () => { timer = null; },
  };
  const source = readFileSync('src/lib/AuthContext.jsx', 'utf8')
    .replace(/^import[\s\S]*?;\n/gm, '').replace(/\bexport /g, '');
  const code = transformSync(source, { loader: 'jsx' }).code;
  const timers = new Map();
  const deps = {
    setTimeout: (fn, delay) => { timers.set(delay, fn); return delay; }, clearTimeout: id => timers.delete(id),
    ...recovery, React, createContext, useState, useContext, useEffect, useRef,
    window: fakeWindow, document: visibility,
    base44: {
      auth: { me: async () => account },
      functions: { invoke: name => {
        if (name !== 'getAccountAccessContext') return Promise.resolve({ data: { status: 'active' } });
        calls++;
        return next.promise;
      } },
    },
    portalLaunchRejectionMessage: () => '',
    buildPlatformAdminAccessContext: () => ({ allowed: true }),
    appParams: { serverUrl: 'https://example.invalid', appId: 'fixture', token: 'fixture' },
    clearAppParamAuthFallback: () => {},
    createAxiosClient: () => ({ get: async () => ({}) }),
    reportClientFailure: () => {},
    setExperienceContext: () => {},
    beginAccessJourney: () => null, journeyRequestFields: () => ({}), journeyStage: () => {},
    journeyActivationConsumed: () => {}, journeyServerHandled: () => {}, journeyFailed: () => {}, noteLoginRedirect: () => {},
  };
  const { AuthProvider, useAuth } = new Function(...Object.keys(deps),
    code + '\nreturn { AuthProvider, useAuth };')(...Object.values(deps));
  function Editor() {
    snapshot = useAuth();
    useEffect(() => { mounts++; }, []);
    return React.createElement('output', null, 'unsaved design');
  }
  const dialogs = () => view.root.findAllByProps({ role: 'dialog' });
  const blocked = () => view.root.findAllByType('div')[0].props.inert !== undefined;
  const now = Date.now;
  try {
    let time = now();
    Date.now = () => time;
    await act(async () => { view = create(React.createElement(AuthProvider, null, React.createElement(Editor))); });
    assert.equal(snapshot.isLoadingAuth, true);
    assert.equal(snapshot.isAuthenticated, false);
    await act(async () => initial.resolve(allowed));
    assert.equal(snapshot.isAuthenticated, true);
    assert.equal(snapshot.isLoadingAuth, false);
    assert.equal(timerDelay, 60_000);

    next = deferred();
    await act(async () => {
      timer();
      listeners.dispatchEvent(new Event('focus'));
      visibility.dispatchEvent(new Event('visibilitychange'));
      listeners.dispatchEvent(new Event('online'));
    });
    assert.equal(calls, 2, 'overlapping timer, focus, visibility and reconnect checks share one request');
    assert.equal(dialogs().length, 0);
    assert.equal(blocked(), false);
    await act(async () => next.resolve(allowed));

    next = deferred();
    time += 16_000;
    await act(async () => listeners.dispatchEvent(new Event('focus')));
    assert.equal(calls, 3);
    assert.equal(dialogs().length, 0);
    await act(async () => next.reject(Object.assign(new Error('Network unavailable'), { code: 'ERR_NETWORK' })));
    assert.equal(dialogs().length, 1);
    assert.equal(blocked(), true);
    assert.equal(view.root.findByType('output').children[0], 'unsaved design');
    assert.equal(mounts, 1);

    next = deferred();
    assert.equal(view.root.findByType('button').props.hidden, true);
    assert.throws(recovery.assertSessionWriteAllowed, {code:'ACCOUNT_CHECK_PENDING'});
    await act(async () => timers.get(1200)());
    assert.equal(view.root.findByProps({role:'status'}).children[0], 'Reconnecting…');
    await act(async () => timers.get(1400)());
    assert.equal(calls, 4);
    assert.equal(blocked(), true, 'a retry must not clear an unresolved failure');
    await act(async () => next.resolve(allowed));
    assert.equal(blocked(), false);
    assert.equal(mounts, 1);

    recovery.assertSessionWriteAllowed();
    next = deferred();
    await act(async () => listeners.dispatchEvent(new Event('online')));
    await act(async () => next.reject({response:{status:503, data:{retry_after:3}}}));
    next = deferred();
    await act(async () => timers.get(3000)());
    await act(async () => next.reject({response:{status:503}}));
    assert.equal(view.root.findByType('button').props.hidden, false);
    assert.equal(view.root.findByProps({role:'status'}).children[0], 'We couldn’t reconnect.');
    assert.equal(mounts, 1);
    next = deferred();
    await act(async () => { view.root.findByType('button').props.onClick(); });
    await act(async () => next.resolve({ data: { allowed: false, reason: 'ACCOUNT_SUSPENDED' } }));
    assert.equal(snapshot.isAuthenticated, false);
    assert.equal(snapshot.authError.type, 'account_suspended');
    assert.equal(timer, null);
  } finally {
    if (view) await act(async () => view.unmount());
    recovery.resetAccountAccessRequests();
    Date.now = now;
  }
});
test('account pause covers pending design, engineering, answer and proposal timers but allows renewal and release', async () => {
  const {protectSessionWrites} = await import('../src/lib/sessionWrites.js');
  let calls = 0;
  const client = protectSessionWrites({entities:{ProjectVersion:{update:()=>++calls}},functions:{invoke:()=>++calls}});
  recovery.setSessionCheckPending(true);
  try {
    for (const [name, body] of [['projectSharePilot',{action:'save'}],['sharedEngineeringPersistence',{op:'update_many'}],
      ['manageMonitoredOperation',{action:'report_record_put'}], ['saveDesignContext'], ['persistProposalSectionEdit'], ['transitionProposalStatus']]) {
      await assert.rejects(client.functions.invoke(name, body), {code:'ACCOUNT_CHECK_PENDING'});
    }
    await assert.rejects(client.entities.ProjectVersion.update(), {code:'ACCOUNT_CHECK_PENDING'});
    assert.equal(calls,0);
    for (const action of ['renew','release']) await client.functions.invoke('projectSharePilot',{action});
    assert.equal(calls,2);
  } finally { recovery.setSessionCheckPending(false); }
  await client.entities.ProjectVersion.update();
  assert.equal(calls,3);
});
