import { artcousticHouseCurveOffsetAt } from '@/components/utils/artcousticHouseCurve';
import { ELECTRONIC_LIMITS } from './stage1ElectronicSearch';

// A score referred to the NEW RSP can conceal destructive cancellation. Compare
// absolute pressure before EQ on the original drive scale instead. An excessive
// peak can be cut to the original target for free. Never demand a boost to
// repair an existing dip. Evaluate the entire placement band without weights.
const side = 2 ** (1 / 6);
const power = db => 10 ** (db / 10);
const db = p => 10 * Math.log10(Math.max(p,1e-30));
const invalid = () => ({passed:false, reason:'unverified_local_pressure'});
const {bandStartHz,bandEndHz,maxOutputSacrificeDb:limitDb} = ELECTRONIC_LIMITS;

export function assessLocalOutput(before, after, anchorDb, seatCount = before?.length) {
  if (!Number.isFinite(anchorDb) || !before?.length || before.length !== seatCount || before.length !== after?.length) return invalid();
  const compare = new Map(after.map(s=>[s.seatId,s.responseData]));
  if (compare.size !== before.length) return invalid();
  let primary=null, secondary=null, worst=null;
  for (const seat of before) {
    const a=seat.responseData, b=compare.get(seat.seatId);
    if (!seat.seatId || !compare.delete(seat.seatId) || !a?.length || a.length !== b?.length) return invalid();
    let left=0,right=0,n=0,local=null;
    const neutral=new Float64Array(a.length), tuned=new Float64Array(a.length);
    const target=new Float64Array(a.length);
    for(let k=0;k<a.length;k++){
      const f=a[k]?.frequency;
      if (!Number.isFinite(f) || f<=0 || f!==b[k]?.frequency || (k && f<=a[k-1].frequency)
          || !Number.isFinite(a[k].spl) || !Number.isFinite(b[k].spl)) return invalid();
      target[k]=power(anchorDb+artcousticHouseCurveOffsetAt(f));
      neutral[k]=power(a[k].spl);
      tuned[k]=power(b[k].spl);
    }
    if (a[0].frequency>bandStartHz*side || a.at(-1).frequency<bandEndHz/side) return invalid();
    for (const {frequency:hz} of a) {
      if (hz<bandStartHz || hz>bandEndHz) continue;
      while(left<a.length && a[left].frequency<hz/side) left++;
      while(right<a.length && a[right].frequency<=hz*side) right++;
      // Cap each bin before integrating. A narrow peak must not mask a
      // neighbouring hole, nor make an appropriate peak cut look wasteful.
      let p=0,q=0,baseline=0,candidate=0;
      for(let k=left;k<right;k++){
        p+=neutral[k];q+=tuned[k];
        baseline+=Math.min(neutral[k],target[k]);
        candidate+=Math.min(tuned[k],target[k]);
      }
      const beforeDb=db(p/(right-left)), afterDb=db(q/(right-left));
      const targetDb=anchorDb+artcousticHouseCurveOffsetAt(hz);
      const lossDb=Math.max(0,db(baseline)-db(candidate));
      if(!Number.isFinite(lossDb))return invalid();
      if (!local || lossDb>local.lossDb) local={seatId:seat.seatId,priority:seat.isPrimary?'primary':'secondary',
        hz,fromHz:a[left].frequency,toHz:a[right-1].frequency,beforeDb,afterDb,targetDb,lossDb};
      n++;
    }
    if (!n) return invalid();
    if (seat.isPrimary && (!primary || local.lossDb>primary.lossDb)) primary=local;
    if (!seat.isPrimary && (!secondary || local.lossDb>secondary.lossDb)) secondary=local;
    if (!worst || local.lossDb>worst.lossDb) worst=local;
  }
  // The same existing energy budget applies at each occupied seat. Explicit
  // listener priorities remain in the qualification and ranking authorities.
  return {passed:worst.lossDb<=limitDb,limitDb,primary,secondary,worst};
}
