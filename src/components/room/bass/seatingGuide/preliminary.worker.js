import { preliminaryPlacement } from '@/components/room/bass/seatingGuide/preliminaryPlacement';

// One worker per room, listeners and physics. It searches every requested
// quantity, sharing source transfers; the selected quantity goes first and the
// others wait between evaluations until it has finished.
const transfers = new Map();
const started = new Set();
const pending = new Set();
let priority;
let waiting = [];
const release = () => waiting.splice(0).forEach(resume => resume());

// A real task boundary, so a changed selection is received mid-search.
const tick = () => new Promise(resolve => {
  const channel = new MessageChannel();
  channel.port1.onmessage = () => { channel.port1.close(); resolve(); };
  channel.port2.postMessage(0);
});
async function turn(quantity) {
  await tick();
  while (quantity !== priority && pending.has(priority)) await new Promise(resume => waiting.push(resume));
}

self.onmessage = ({data}) => {
  priority = data.priority;
  const fresh = data.quantities.filter(q => !started.has(q));
  fresh.forEach(q => { started.add(q); pending.add(q); });
  release();
  fresh.forEach(quantity => {
    preliminaryPlacement({...data.input, quantity}, {transfers, turn: () => turn(quantity)})
      .catch(() => null)
      .then(plan => {
        pending.delete(quantity);
        release();
        self.postMessage({quantity, plan: plan ?? null});
      });
  });
};