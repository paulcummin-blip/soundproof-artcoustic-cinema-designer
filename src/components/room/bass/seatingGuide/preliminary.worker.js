import { preliminaryPlacement } from '@/components/room/bass/seatingGuide/preliminaryPlacement';

// One worker per room, listeners and physics. It searches every requested job,
// sharing source transfers; the selected one goes first and the others wait
// between evaluations until it has finished. A job is a quantity, or
// "quantity|location|front|rear" for a chosen layout.
const transfers = new Map();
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
  const fresh = data.quantities.filter(job => !pending.has(job));
  fresh.forEach(job => pending.add(job));
  release();
  fresh.forEach(job => {
    const [quantity, location, front, rear] = String(job).split('|');
    const selection = location === undefined ? null : {location, front, rear};
    preliminaryPlacement({...data.input, quantity: Number(quantity), selection}, {transfers, turn: () => turn(job)})
      .catch(() => null)
      .then(plan => {
        pending.delete(job);
        release();
        self.postMessage({quantity: job, plan: plan ?? null});
      });
  });
};