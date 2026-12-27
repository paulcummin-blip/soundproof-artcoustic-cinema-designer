import { prepareGuide } from '@/components/room/bass/seatingGuide/guideField';

// A plain point evaluator: the field service runs several side by side.
const prepared = new Map();

self.onmessage = ({data: {id, setupKey, points}}) => {
  try {
    let evaluate = prepared.get(setupKey);
    if (!evaluate) {
      evaluate = prepareGuide(JSON.parse(setupKey));
      if (prepared.size >= 3) prepared.delete(prepared.keys().next().value);
      prepared.set(setupKey, evaluate);
    }
    self.postMessage({id, values: evaluate(points)});
  } catch {
    self.postMessage({id, values: null});
  }
};