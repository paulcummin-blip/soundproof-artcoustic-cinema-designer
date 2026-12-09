// Loader hooks (resolve only) used by _ui-render-loader.mjs. Replaces just the
// providers the real RoomDimensions panel reads, with fixed fixtures.
import { pathToFileURL } from 'node:url';
import { resolve as pathResolve } from 'node:path';

const STUBS = {
  '@/components/AppStateProvider': 'uiStubAppState.mjs',
  '@/components/room/useRotateRoom': 'uiStubRotateRoom.mjs',
  '@/components/state/project-session': 'uiStubProjectSession.mjs',
  '@/components/ui/dialog': 'uiStubDialog.mjs',
  'react-router-dom': 'uiStubRouter.mjs',
  '@/lib/AuthContext': 'uiStubAuth.mjs',
  '@/components/projects/useProjectStatuses': 'uiStubProjectStatuses.mjs',
};

export function resolve(specifier, context, nextResolve) {
  if (STUBS[specifier]) {
    const file = pathResolve(process.cwd(), 'test/fixtures', STUBS[specifier]);
    return nextResolve(pathToFileURL(file).href, context);
  }
  return nextResolve(specifier, context);
}