import {register} from 'node:module'
import assert from 'node:assert/strict'
import test from 'node:test'
register('./_mount-loader.mjs',import.meta.url)
const {installBrowserGlobals}=await import('../src/test/mocks/browserGlobals.mjs')
installBrowserGlobals()
const memory=new Map()
window.sessionStorage={getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)}
const React=await import('react')
const {default:Renderer,act}=await import('react-test-renderer')
const {default:Notes}=await import('../src/components/proposal/wizard/DesignNotes.jsx')
const {readWizardDraft}=await import('../src/components/proposal/wizard/proposalWizardDraft.js')
const {useProposalPreparation}=await import('../src/components/proposal/wizard/useProposalPreparation.js')
const scope={projectId:'fixture',versionId:'version'}
function Step(){
 const [text,update]=React.useState(()=>readWizardDraft(scope)?.designRationale||'')
 useProposalPreparation({projectId:scope.projectId,selectedVersionIds:[scope.versionId],step:3,finalStep:5,designRationale:text})
 return React.createElement(Notes,{rationale:text,noteProblem:'',onChange:update})
}
test('optional note survives step remount, stays scoped, updates and clears',()=>{
 let tree
 const mount=()=>act(()=>{tree=Renderer.create(React.createElement(Step))})
 const value=()=>tree.root.findByType('textarea').props
 const enter=s=>act(()=>{value().onChange({target:{value:s}})})
 const leave=()=>act(()=>tree.unmount())
 mount()
 assert.equal(value().value,'')
 const t=performance.now()
 enter('Keep the side aisle clear.')
 const saved=performance.now()-t
 assert.equal(readWizardDraft(scope).designRationale,'Keep the side aisle clear.')
 assert.equal(readWizardDraft({...scope,projectId:'different'}),null)
 assert.equal(readWizardDraft({...scope,versionId:'different'}),null)
 leave()
 const start=performance.now()
 mount()
 const restored=performance.now()-start
 assert.equal(value().value,'Keep the side aisle clear.')
 enter('Seats clear of the doorway.')
 assert.equal(readWizardDraft(scope).designRationale,'Seats clear of the doorway.')
 enter('');leave();mount()
 assert.equal(value().value,'')
 assert.equal(readWizardDraft(scope).pendingGenerate,false)
 leave()
 console.log('Isolated React and in-memory session, ms',JSON.stringify({saved,restored}))
})
