// Test-only entry: JSX/alias loader first, then the provider stubs on top of it.
import { register } from 'node:module';

register('./_mount-loader.mjs', import.meta.url);
register('./_ui-render-hooks.mjs', import.meta.url);