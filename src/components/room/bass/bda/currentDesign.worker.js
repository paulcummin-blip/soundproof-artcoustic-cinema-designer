import { evaluateCurrentDesign } from './currentDesignEvaluation';
self.onmessage = ({data}) => {
  try { self.postMessage(evaluateCurrentDesign(data)); }
  catch { self.postMessage(null); }
};
