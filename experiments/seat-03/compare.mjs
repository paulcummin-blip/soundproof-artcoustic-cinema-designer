// Private SEAT-03 experiment. From the project root run
// node --import ./test/_alias-register.mjs experiments/seat-03/compare.mjs [room 1..6] [eight|three] [1|2|4]
// No project access. Writes summary JSON to stdout. Full maps are available via compare().
import { prepareStage1Context, evaluateCandidate, computeStage1SourceTransfer } from "@/components/room/bass/stage1/stage1CandidateEvaluation"
import { runStage1SearchForQuantity } from "@/components/room/bass/stage1/stage1PlacementEngine"
import { tuningFromElectronic } from "@/components/room/bass/stage1/stage1ElectronicCarryForward"
import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS as P } from "@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot"
import { computeNormalizedRoomTransfer } from "@/components/room/bass/normalizedRoomTransferEngine"
import { pathToFileURL } from 'node:url'
import { assessGrid,grader } from './grade.mjs'

const rooms = [
  {
    "room": {
      "id": "r1_small_rect",
      "label": "Small rectangular",
      "widthM": 4,
      "lengthM": 4.5,
      "heightM": 2.4
    },
    "listeners": [
      [
        2,
        2.61,
        1.2
      ],
      [
        0.8,
        2.07,
        1.2
      ],
      [
        1.6,
        2.07,
        1.2
      ],
      [
        2.4,
        2.07,
        1.2
      ],
      [
        3.2,
        2.07,
        1.2
      ],
      [
        0.8,
        3.15,
        1.35
      ],
      [
        1.6,
        3.15,
        1.35
      ],
      [
        2.4,
        3.15,
        1.35
      ],
      [
        3.2,
        3.15,
        1.35
      ]
    ]
  },
  {
    "room": {
      "id": "r2_small_square",
      "label": "Small near-square",
      "widthM": 4.5,
      "lengthM": 5,
      "heightM": 2.4
    },
    "listeners": [
      [
        2.25,
        2.9,
        1.2
      ],
      [
        0.9,
        2.3,
        1.2
      ],
      [
        1.8,
        2.3,
        1.2
      ],
      [
        2.7,
        2.3,
        1.2
      ],
      [
        3.6,
        2.3,
        1.2
      ],
      [
        0.9,
        3.5,
        1.35
      ],
      [
        1.8,
        3.5,
        1.35
      ],
      [
        2.7,
        3.5,
        1.35
      ],
      [
        3.6,
        3.5,
        1.35
      ]
    ]
  },
  {
    "room": {
      "id": "r3_medium_rect",
      "label": "Medium rectangular",
      "widthM": 5,
      "lengthM": 6,
      "heightM": 2.4
    },
    "listeners": [
      [
        2.5,
        3.48,
        1.2
      ],
      [
        1,
        2.76,
        1.2
      ],
      [
        2,
        2.76,
        1.2
      ],
      [
        3,
        2.76,
        1.2
      ],
      [
        4,
        2.76,
        1.2
      ],
      [
        1,
        4.2,
        1.35
      ],
      [
        2,
        4.2,
        1.35
      ],
      [
        3,
        4.2,
        1.35
      ],
      [
        4,
        4.2,
        1.35
      ]
    ]
  },
  {
    "room": {
      "id": "r4_yarm_like",
      "label": "Medium-large near-square / Yarm-like",
      "widthM": 6.01,
      "lengthM": 6.75,
      "heightM": 2.4
    },
    "listeners": [
      [
        3.01,
        3.91,
        1.2
      ],
      [
        1.2,
        3.11,
        1.2
      ],
      [
        2.4,
        3.11,
        1.2
      ],
      [
        3.61,
        3.11,
        1.2
      ],
      [
        4.81,
        3.11,
        1.2
      ],
      [
        1.2,
        4.72,
        1.35
      ],
      [
        2.4,
        4.72,
        1.35
      ],
      [
        3.61,
        4.72,
        1.35
      ],
      [
        4.81,
        4.72,
        1.35
      ]
    ]
  },
  {
    "room": {
      "id": "r5_long_tall",
      "label": "Longer taller room",
      "widthM": 5.5,
      "lengthM": 7.2,
      "heightM": 2.7
    },
    "listeners": [
      [
        2.75,
        4.18,
        1.2
      ],
      [
        1.1,
        3.31,
        1.2
      ],
      [
        2.2,
        3.31,
        1.2
      ],
      [
        3.3,
        3.31,
        1.2
      ],
      [
        4.4,
        3.31,
        1.2
      ],
      [
        1.1,
        5.04,
        1.35
      ],
      [
        2.2,
        5.04,
        1.35
      ],
      [
        3.3,
        5.04,
        1.35
      ],
      [
        4.4,
        5.04,
        1.35
      ]
    ]
  },
  {
    "room": {
      "id": "r6_large_tall",
      "label": "Large taller room",
      "widthM": 6.5,
      "lengthM": 8,
      "heightM": 2.7
    },
    "listeners": [
      [
        3.25,
        4.64,
        1.2
      ],
      [
        1.3,
        3.68,
        1.2
      ],
      [
        2.6,
        3.68,
        1.2
      ],
      [
        3.9,
        3.68,
        1.2
      ],
      [
        5.2,
        3.68,
        1.2
      ],
      [
        1.3,
        5.6,
        1.35
      ],
      [
        2.6,
        5.6,
        1.35
      ],
      [
        3.9,
        5.6,
        1.35
      ],
      [
        5.2,
        5.6,
        1.35
      ]
    ]
  }
]
export function fixture(n,plan) {
 const {room,listeners}=rooms[n-1]
 const [x,y,z]=listeners[0]
 const rsp={id:'rsp',x,y,z,__isSyntheticRsp:true}
 const xyz=plan==='three'?[-.9,0,.9].map(dx=>[+(x+dx).toFixed(3),y,z]):listeners.slice(1)
 const seats=xyz.map(([x,y,z],i)=>({
   id:'row'+(i<4?1:2)+'_'+(i%4+1),x,y,z,earHeightM:z,rowNumber:i<4?1:2,
   isPrimary:i<4,isSecondary:i>=4,priority:i<4?'primary':'secondary'
 }))
 return {room,seats:[rsp,...seats]}
}

export async function placement({room,seats},quantity) {
 const setup={roomDims:room,rspPosition:seats[0],seatingPositions:seats.slice(1),physicsOptions:P}
 const ctx=prepareStage1Context(setup)
 const pool={
   evaluate:async(c,o)=>evaluateCandidate(c,ctx,o),
   computeSource:async(s,o)=>computeStage1SourceTransfer(s,ctx,o.pointsPerOctave)
 }
 const r=await runStage1SearchForQuantity({...setup,quantity,generationId:null,pool,electronic:true})
 const f=[r.recommendationFinalist,...r.finalists].find(o=>o?.id&&o.id===r.recommendationId)
 if(!f?.qualification || r.status!=='complete' || r.refinementStats?.failed) throw Error('Incomplete ADI placement')
 const tuning=tuningFromElectronic(f.electronic,quantity)
 if(f.electronic?.applied&&!tuning) throw Error('Unverified electronic result')
 const sources=f.sources.map((s,i)=>({
   id:'sub-'+(i+1),x:s.xNorm*room.widthM,y:s.yNorm*room.lengthM,z:s.z,
   tuning:tuning?.[i]??{delayMs:0,gainDb:0,phaseControlDeg:0,polarity:1}
 }))
 // A best-available arrangement can fail. Preserve this independently of map coverage.
 return {room,seats,quantity,id:f.id,status:r.recommendationStatus,arrangements:r.uniqueArrangementCount,
   electronic:!!tuning,reason:f.electronic?.reason,sources,evidence:f.responseEvidence}
}

function simulate(c,positions,batch=true){
 const v=[];let f;
 for(let i=0;i<positions.length;i+=650){
 let seats=positions.slice(i,i+650);
 const o=computeNormalizedRoomTransfer({roomDims:c.room,rspPosition:c.seats[0],seatingPositions:seats,subsForSimulation:c.sources,physicsOptions:P,pointsPerOctave:96,useExactPreviewBatch:batch,listenerSelection:{mode:"all"}});
 if(o.status!=='complete'||o.seatCurves.length!==seats.length)throw Error(o.status+o.errorMessage);
 f=o.seatCurves[0].responseData.map(p=>p.frequency);
 for(let [j,s] of o.seatCurves.entries()){if(s.originalSeatId!==seats[j].id)throw Error('Seat order');let w=s.responseData.map(p=>p.spl);if(w.some(u=>!Number.isFinite(u)))throw Error('invalid');v.push(w)}
 }
 return {f,v};
}
function grid(c){
 const x=[],y=[],z=1.2;
 for(let i=2;i<=Math.floor(c.room.widthM*10)-2;i++)x.push(i/10);
 for(let j=2;j<=Math.floor(c.room.lengthM*10)-2;j++)y.push(j/10);
 const seats=y.flatMap(yy=>x.map(xx=>({id:xx+'_'+yy,x:xx,y:yy,z})));
 return {x,y,z,...simulate(c,seats)}
}
function confirm(c){
 const positions=[0,-.5,.5].flatMap(t=>c.seats.slice(1).map(s=>({...s,id:s.id+'_'+t,y:s.y+t})));
 const {f,v}=simulate(c,positions,false);
 let err=0;
 for(const [i,s] of c.evidence.seatCurves.entries())for(let p of s.responseData){
 let idx=f.findIndex(hz=>Math.abs(p.frequency-hz)<1e-5);if(idx<0)throw Error('freq mismatch');
 err=Math.max(err,Math.abs(v[i][idx]-p.spl))}
 return {positions,f,v,err}
}

export async function compare(input,quantity){
 const c=await placement(input,quantity)
 const check=confirm(c)
 if(!Number.isFinite(check.err)||check.err>1e-6)throw Error('ADI response mismatch')
 const g=grid(c)
 const map=assessGrid(g,seats=>simulate(c,seats).v)
 const grade=grader(check.f)
 const moves=check.positions.map((p,i)=>({...p,...grade(check.v[i])}))
 const {evidence,...metadata}=c
 return {...metadata,...map,moves,maxError:check.err}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [, ,room,plan,qty]=process.argv
 for(const n of room?[Number(room)]:[1,2,3,4,5,6]){
   for(const layout of plan?[plan]:['eight','three']){
     for(const q of qty?[Number(qty)]:[1,2,4]){
       if(![1,2,4].includes(q)||!['three','eight'].includes(layout))throw Error('Unknown comparison')
       const {id,status,stats,electronic,reason,maxError,arrangements}=await compare(fixture(n,layout),q)
       console.log(JSON.stringify({n,layout,q,id,status,stats,electronic,reason,maxError,arrangements}))
     }
   }
 }
}

