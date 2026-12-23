// ADI-POS-01B. Loads the REAL System Designer placement path in Node: the real
// SpeakerPlacement panel, its real surround and overhead model handlers, the
// real plan-view placement effects and the real RP22 engine. Only visual leaves,
// the network client and the app-state provider are stubbed.
import { register } from 'node:module';

const PASS = 'export default ({children}) => children ?? null;';
const named = (...names) => names.map((n) => `export const ${n} = ({children}) => children ?? null;`).join('\n');
const STUBS = {
  '@/components/AppStateProvider': 'export const useAppState = () => globalThis.__app;',
  '@/api/base44Client': 'export const base44 = {};',
  '@/components/products/useProductMaster': 'export const useProductRoleOptions = () => ({ options: [], models: [], choices: [] }); export default () => ({});',
  '@/components/systemHealth/speakerRoleDiagnostics': 'export const recordMissingSpeakerRoles = () => {};',
  '@/components/room/hooks/useSeatResponses': 'export const useSeatResponses = () => [];',
  '@/components/hooks/useMeasurementUnit': 'export default () => ({ unit: "m", fmtPrecise: String });',
  '@/components/state/speakerSelectionStore': 'export const useSpeakerSelection = () => ({}); export const setSpeakerSelection = () => {};',
  '@/components/ui/select': named('Select', 'SelectContent', 'SelectItem', 'SelectTrigger', 'SelectValue'),
  '@/components/ui/label': named('Label'),
  '@/components/ui/switch': 'export const Switch = () => null;',
  '@/components/ui/button': named('Button'),
  '@/components/ui/input': 'export const Input = () => null;',
  '@/components/ui/CollapsiblePanel': named('CollapsiblePanel'),
  '@/components/ui/RP22LabelledLevelPill': 'export default () => null;',
  '@/components/speakers/MedianAngleReset': 'export default () => null;',
  '@/components/speakers/SurroundSplStrip': 'export default () => null;',
  '@/components/speakers/OverheadSplStrip': 'export default () => null;',
  '@/components/speakers/OverheadChannelSelector': 'export default (p) => { globalThis.__ui.overhead = p; return null; };',
  '../speakers/SurroundsSelector': 'export default (p) => { globalThis.__ui.surround = p; return null; };',
  './surrounds/AcousticCentreHeightField': 'export default () => null;',
  './loudspeakerGroups/LoudspeakerGroupLayout': 'export default ({left, right}) => [left, right];',
  '@/components/room/loudspeakerGroups/LoudspeakerGroupLayout': 'export default ({left, right}) => [left, right];',
  './loudspeakerGroups/AcousticCentreDisclosure': PASS,
  './loudspeakerGroups/AmplifierPowerField': 'export default () => null;',
  './loudspeakerGroups/Rp22ResultControl': 'export default () => null;',
  '@/components/room/loudspeakerGroups/AmplifierPowerField': 'export default () => null;',
  '@/components/room/loudspeakerGroups/Rp22ResultControl': 'export default () => null;',
  './SevenLayoutSwitcher': 'export default (p) => { globalThis.__ui.seven = p; return null; };',
  './LCRPanel': 'export default () => null;',
};

const hooks = `
const STUBS = ${JSON.stringify(STUBS)};
export function resolve(specifier, context, next) {
  if (Object.hasOwn(STUBS, specifier)) return { url: 'stub:' + specifier, shortCircuit: true };
  return next(specifier, context);
}
export async function load(url, context, next) {
  // globalThis.__placementOff replays the earlier behaviour for a true before and after.
  if (url.endsWith('/placement/useInitialPlacement.js')) {
    const r = await next(url, context);
    const source = String(r.source).replace('if (!newlyInstalledRoles', 'if (globalThis.__placementOff || !newlyInstalledRoles');
    return { ...r, source };
  }
  if (url.startsWith('stub:')) return { format: 'module', source: STUBS[url.slice(5)], shortCircuit: true };
  return next(url, context);
}`;
register('./_alias-loader.mjs', import.meta.url);
register('data:text/javascript,' + encodeURIComponent(hooks));