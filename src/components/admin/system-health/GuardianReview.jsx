import React, { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { assessOccurrence } from './guardianAssessment';

export default function GuardianReview({ current }) {
  const assessment = assessOccurrence(current);
  const [request, setRequest] = useState(0);
  const [review, setReview] = useState('');
  const [error, setError] = useState(false);
  const payload = JSON.stringify(assessment);
  useEffect(() => {
    if (!request) return;
    let active = true, timer;
    const stop = () => { active = false; clearTimeout(timer); };
    const fail = () => { if (active) setError(true); stop(); };
    const deadline = setTimeout(fail, 45000);
    async function run() {
      const api = base44.agents;
      const convo = await api.createConversation({agent_name:'adi_guardian', metadata:{name:'Guardian diagnostic review'}});
      if (!active) return;
      await api.addMessage(convo, {role:'user', content:'Review the evidence and suggest a distinguishing check. '+payload});
      async function read() {
        if (!active) return;
        const data = await api.getConversation(convo.id);
        if (!active) return;
        const answer = data.messages?.find(m => m.role === 'assistant' && typeof m.content === 'string' && m.content.trim());
        if (answer) {
          clearTimeout(deadline);
          setReview(answer.content);
          stop();
        } else timer = setTimeout(() => read().catch(fail), 2000);
      }
      await read();
    }
    run().catch(fail);
    return () => { clearTimeout(deadline); stop(); };
  }, [request, payload]);
  const busy = request > 0 && !review && !error;
  return <section aria-label="ADI Guardian" style={{background:'#f3f6f2',border:'1px solid #cddacf',borderRadius:12,padding:16,marginBottom:20,fontSize:13,lineHeight:1.5,color:'#213428'}}>
    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}><strong>ADI Guardian</strong><small>READ ONLY</small></div>
    <div style={{fontSize:16,margin:'10px 0',fontWeight:600}}>{assessment.finding}</div>
    <p>{assessment.evidence} {assessment.correction && assessment.correction+'.'}</p>
    <p style={{marginTop:6}}>{assessment.unknown}</p>
    <div style={{borderTop:'1px solid #cddacf',marginTop:12,paddingTop:10}}><strong>Next check</strong><p>{assessment.next}</p></div>
    <div aria-live="polite" style={{marginTop:12}}>
      {review ? <><strong>Agent opinion · unverified</strong><p>{review}</p></> :
        <><button type="button" disabled={busy} onClick={()=>{setError(false);setRequest(n=>n+1);}} style={{background:'#213428',color:'white',padding:'8px 14px',borderRadius:7}}>{busy?'Reviewing…':'Ask Guardian for a second opinion'}</button>
        <div style={{fontSize:12,marginTop:6}}>Starts a Base44 conversation with this assessment only.</div></>}
      {error && <p>Agent review unavailable. The evidence above is still available.</p>}
    </div>
  </section>;
}
