import {discover} from './discoverySearch';
self.onmessage=({data})=>{
  try {
    const result=discover(data, progress=>self.postMessage(progress));
    self.postMessage({phase:'complete',...result});
  } catch (error) {
    self.postMessage({phase:'failed',reason:error.message});
  }
};
