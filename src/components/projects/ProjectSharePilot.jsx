import SharedPilotPlan from './SharedPilotPlan.jsx';
import React, { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';

const projectId = '6b0f16007eeae8b7d6170648';
const ownerId = '6a830b2bf5c2a90e258e4ba5';
const recipientId = '6b08826467dcc0a46e0305e5';

export default function ProjectSharePilot({ user }) {
  if (user?.id !== ownerId && user?.id !== recipientId) return null;
  return <PilotControls key={user.id} isOwner={user.id === ownerId} />;
}

function invokePilot(action) {
  return base44.functions.invoke('projectSharePilot', {
    action, ...(action === 'list' ? {} : { project_id: projectId }),
  });
}

function PilotControls({ isOwner }) {
  const [available, setAvailable] = useState(false);
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let current = true;
    async function checkAvailability() {
      try {
        const { data } = await invokePilot(isOwner ? 'status' : 'list');
        if (current) {
          setAvailable(isOwner ? typeof data?.active === 'boolean' : Array.isArray(data?.projects));
        }
      } catch {
        if (current) setAvailable(false);
      }
    }
    checkAvailability();
    return () => { current = false; };
  }, [isOwner]);

  if (!available) return null;

  async function run(action) {
    setBusy(true);
    setData(null);
    try {
      const result = await invokePilot(action);
      setData(result.data);
    } catch (error) {
      // A stale generation is a conflict, not a loss of authorisation.
      if (error?.response?.status !== 409) setAvailable(false);
    } finally {
      setBusy(false);
    }
  }
  return <section aria-label="Read-only sharing pilot">
    {isOwner ? <>
      <button disabled={busy} onClick={() => run('status')}>Check sharing</button>
      <button disabled={busy} onClick={() => run('grant')}>Share test project</button>
      <button disabled={busy} onClick={() => run('revoke')}>Stop sharing</button>
      {data && <p role="status">{data.active ? 'Shared for pilot' : 'Sharing off'}</p>}
    </> : <>
      <button disabled={busy} onClick={() => run('list')}>Shared with Me</button>
      {data?.projects?.length === 0 && <p role="status">No shared projects</p>}
      {data?.projects?.map(project => <div key={project.id}>
        <p>{project.name} · {project.originating_account} · Read-only</p>
        <button disabled={busy} onClick={() => run('open')}>Open shared project</button>
      </div>)}
      {data?.project && <article>
        <h2>{data.project.name}</h2>
        <p>{data.project.originating_account} · Read-only</p>
        <p>Active design version {data.version.number} · {data.version.name}</p>
        <SharedPilotPlan design={data.design} />
      </article>}
    </>}
  </section>;
}
