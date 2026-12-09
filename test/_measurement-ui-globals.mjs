// Side-effect module: installs minimal browser globals before UI modules load.
import { installBrowserGlobals } from '../src/test/mocks/browserGlobals.mjs';
installBrowserGlobals();