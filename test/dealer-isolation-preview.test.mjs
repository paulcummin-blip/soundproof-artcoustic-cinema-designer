import {test} from 'node:test';
import assert from 'node:assert/strict';
  const {readFileSync}=await import('node:fs');
  function allows(rule,account,row){
    if(typeof rule==='boolean')return rule;
    if(rule.$and)return rule.$and.every(r=>allows(r,account,row));
    if(rule.$or)return rule.$or.some(r=>allows(r,account,row));
    if(rule.user_condition)return Object.entries(rule.user_condition).every(([k,v])=>account[k]===v);
    return Object.entries(rule).every(([k,v])=>{
      if(v==='{{user.data.account_id}}')return row[k]===account['data.account_id'];
      if(v?.$nin)return !v.$nin.includes(row[k]);
      if(v && Object.hasOwn(v,'$ne'))return row[k]!==v.$ne;
      throw Error('Unmodelled condition '+k);
    });
  }
for(const name of ['Project','ProjectVersion','Proposal','ProposalAsset','ProposalSection','ProposalGeneration','ReportSnapshot','ProjectAssetExport','AdiTranslationRevision']){
  const {rls}=JSON.parse(readFileSync('base44/entities/'+name+'.jsonc','utf8'));
  for(const [mine,theirs,level] of [['a','b','FULL_ACCESS'],['b','a','SOUND_PROOF_ONLY']]){
    test(name+' dealer '+mine+' own and foreign records',()=>{
      const user={role:'user','data.account_id':mine,'data.access_level':level,'data.soundproof_access_enabled':true};
      const row=id=>({'data.account_id':id,'data.controlled_save':false});
      assert.equal(allows(rls.read,user,row(mine)),name!=='AdiTranslationRevision');
      for(const op of ['read','update','delete'])assert.equal(allows(rls[op],user,row(theirs)),false,op);
    });
  }
}
