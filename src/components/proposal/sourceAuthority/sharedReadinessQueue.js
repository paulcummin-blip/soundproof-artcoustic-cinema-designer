// Share only in-flight reads. Each new visit gets fresh authorisation.
const pending = new Map();
export function forgetReadiness(projectId,versionId,context){
  pending.delete(JSON.stringify([context.generation,projectId,versionId]));
}
export function requestReadiness(projectId, versionId, context, read) {
  const start = context();
  const key = JSON.stringify([start.generation,projectId,versionId]);
  if (pending.has(key)) return pending.get(key);
  const operation = Promise.resolve().then(read).then(data=>{
    if (pending.get(key)!==operation || context() !== start || data?.project?.id !== projectId || data.version?.id !== versionId ||
        data.version.project_id !== projectId || !Array.isArray(data.snapshots) || !Array.isArray(data.items)) {
      throw new Error('The design changed. Reopen the project.');
    }
    return {...data,documents:data.items.map(record=>({...record,sharedLibraryRecord:true}))};
  }).finally(()=>{if(pending.get(key)===operation)pending.delete(key);});
  pending.set(key,operation);
  return operation;
}

// Bound all selected versions together, retaining the canonical input order.
export function readingQueue(stillCurrent, limit=2) {
  const queue=[];
  let running=0;
  function drain(){
    while (running<limit && queue.length) {
      const {work,resolve,reject}=queue.shift();
      if(!stillCurrent()){reject(new Error('Project changed.'));continue;}
      running++;
      Promise.resolve().then(work).then(resolve,reject).finally(()=>{running--;drain();});
    }
  }
  return work=>new Promise((resolve,reject)=>{queue.push({work,resolve,reject});drain();});
}
