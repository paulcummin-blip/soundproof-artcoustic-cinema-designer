import { preliminaryPlacement } from '@/components/room/bass/seatingGuide/preliminaryPlacement';

self.onmessage = ({data}) => {
  preliminaryPlacement(data).then(
    plan => self.postMessage(plan?.sources ?? null),
    () => self.postMessage(null),
  );
};