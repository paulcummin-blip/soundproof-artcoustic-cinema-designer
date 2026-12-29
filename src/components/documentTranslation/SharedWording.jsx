import React,{useEffect,useState} from 'react';

export default function SharedWording({t,name}){
  const [data,setData]=useState(null),[active,setActive]=useState(null);
  const [edit,setEdit]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
  useEffect(()=>{
    let live=true;
    t.library().then(value=>{if(live)setData(value)}).catch(e=>{if(live)setMessage(e.message)});
    return ()=>{live=false};
  },[t.language]);
  const update=async(withdraw=false)=>{
    if(withdraw && !window.confirm('Withdraw this wording for everyone? The next request will prepare a replacement.'))return;
    setBusy(true);setMessage('');
    try{
      await t.amend({key:active.key,version:active.version,glossary:data.revision,withdraw,text:edit});
      setActive(null);setData(await t.library());
      setMessage(withdraw?'Wording withdrawn.':'The replacement passed its checks.');
    }catch(e){setMessage(e.message)}finally{setBusy(false)}
  };
  const selected=data?.entries.filter(i=>i.text)||[];
  return <section className="rounded-xl border bg-white p-4 text-sm">
    <h3 className="font-bold">{name} shared wording</h3>
    <p className="my-2">Only standard Sound Proof wording appears here. Changes apply to all installers after checking. Keep customer and project details out of this library. Issued PDFs stay as they are.</p>
    {data&&<p>{selected.length} entries in this document · Language costs for this terminology version {data.total==null?'unconfirmed':data.total+'p'}</p>}
    {message&&<p className="my-2" role="status">{message}</p>}
    {active ? <div className="my-3 space-y-3">
      <p>{active.english}</p>
      <textarea aria-label="Shared translation" className="w-full rounded-lg border p-3" rows={5} value={edit} disabled={busy} onChange={e=>setEdit(e.target.value)}/>
      <div className="flex flex-wrap gap-4">
        <button type="button" className="rounded-lg bg-[#213428] px-4 py-3 text-white disabled:opacity-50" disabled={busy||!edit.trim()||edit===active.text} onClick={()=>update()}>Check and save for everyone</button>
        <button type="button" disabled={busy} onClick={()=>update(true)}>Withdraw</button>
        <button type="button" disabled={busy} onClick={()=>setActive(null)}>Cancel</button>
      </div>
    </div> : selected.map(entry=><button key={entry.key} type="button" className="block w-full border-b py-3 text-left" onClick={()=>{setMessage('');setActive(entry);setEdit(entry.text)}}>
      <span className="block text-[#625143]">{entry.english}</span>{entry.text}</button>)}
  </section>;
}
