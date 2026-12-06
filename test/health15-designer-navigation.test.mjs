import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createRequire } from 'node:module';
import { act, create } from 'react-test-renderer';

function makeBrowser(path) {
  const browser = new EventTarget();
  browser.location = new URL(path, 'https://soundproof.example');
  browser.history = {
    state: null,
    replaceState(state, _title, url) {
      this.state = state;
      if (url) browser.location = new URL(url, browser.location);
    },
    pushState(state, title, url) {
      this.replaceState(state, title, url);
    },
  };
  return browser;
}

test('leaving the designer commits the destination even while transition work is held', async () => {
  const app = await readFile(new URL('../src/App.jsx', import.meta.url), 'utf8');
  const configuredTransitions = /<Router\s+unstable_useTransitions=\{false\}>/.test(app) ? false : undefined;
  const require = createRequire(import.meta.url);
  const React = require('react');
  const { createElement: h, useEffect } = React;
  const transitions = [];
  const actualStartTransition = React.startTransition;
  React.startTransition = (work) => transitions.push(work);

  try {
    const { BrowserRouter, Link, Route, Routes } = require('react-router-dom');
    for (const project of ['?project=owned', '?project=shared&shared=1']) {
      const browser = makeBrowser('/RoomDesigner' + project);
      const lifecycle = [];
      function Designer() {
        useEffect(() => {
          lifecycle.push('designer mounted');
          return () => lifecycle.push('designer unmounted');
        }, []);
        return h(Link, { to: '/Projects' }, 'Projects');
      }
      function Projects() {
        useEffect(() => { lifecycle.push('projects mounted'); }, []);
        return h(Link, { to: '/RoomDesigner' + project }, 'Reopen');
      }

      let root;
      try {
        await act(async () => {
          root = create(h(BrowserRouter, { window: browser, unstable_useTransitions: configuredTransitions },
            h(Routes, null,
              h(Route, { path: '/RoomDesigner', element: h(Designer) }),
              h(Route, { path: '/Projects', element: h(Projects) }))));
        });

        async function chooseLink() {
          await act(async () => {
            root.root.findByType('a').props.onClick({
              button: 0,
              preventDefault() {},
            });
          });
        }

        for (let cycle = 0; cycle < 3; cycle += 1) {
          await chooseLink();
          assert.equal(browser.location.pathname, '/Projects');
          assert.equal(root.root.findByType('a').props.children, 'Reopen');
          assert.deepEqual(lifecycle.slice(-2), ['designer unmounted', 'projects mounted']);
          await chooseLink();
          assert.equal(browser.location.pathname, '/RoomDesigner');
          assert.equal(browser.location.search, project);
          assert.equal(root.root.findByType('a').props.children, 'Projects');
        }
      } finally {
        if (root) await act(async () => root.unmount());
      }
    }
    assert.equal(transitions.length, 0);
  } finally {
    React.startTransition = actualStartTransition;
  }
});
