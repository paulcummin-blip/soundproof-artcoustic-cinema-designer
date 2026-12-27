import test from 'node:test'
import assert from 'node:assert/strict'
import {grader,assessGrid} from './grade.mjs'
import {fixture,compare} from './compare.mjs'
const f=Array.from({length:360},(_,i)=>Math.min(200,15*2**(i/96)))
const flat=f.map(()=>0)
const dip=hz=>f.map(h=>Math.abs(Math.log2(h/hz))<.08?-16:0)
const sample=v=>probes=>probes.map(()=>v)
const a=[.2,.3,.4,.5,.6]
const grid=v=>({x:a,y:a,z:1.2,f,v:Array(25).fill(v)})
test('30–60 Hz trough stays red, 95 Hz cancellation suppresses green',()=>{
 assert.equal(assessGrid(grid(dip(45)),sample(flat)).stats.avoid,9)
 assert.equal(assessGrid(grid(dip(95)),sample(flat)).stats.neutral,9)
 assert.equal(assessGrid(grid(flat),sample(flat)).stats.prefer,9)
 assert.equal(assessGrid(grid(flat),sample(dip(95))).stats.prefer,0)
 assert.throws(()=>grader(f)([NaN]))
 assert.throws(()=>assessGrid(grid(flat),()=>[]))
})
test('fixed seats, two rows, single source carries no tuning or false endorsement',async()=>{
 const c=await compare(fixture(1,'eight'),1)
 assert.equal(c.status,'not_recommended')
 assert.equal(c.electronic,false)
 assert.equal(c.stats.avoid,878)
 assert.equal(c.moves.length,24)
 assert.equal(c.moves[4].z,1.35)
 assert.ok(c.maxError<1e-6)
})
test('three seats, four sources, verified electronic settings and fixed coverage',async()=>{
 const c=await compare(fixture(1,'three'),4)
 assert.equal(c.status,'recommended')
 assert.equal(c.electronic,true)
 assert.equal(c.stats.positions,1400)
 assert.equal(c.stats.avoid,20)
 assert.equal(c.stats.prefer,129)
 assert.equal(c.stats.neutral,1251)
 assert.ok(c.rows.every(p=>p.zone!==1||(p.guard<8&&p.near<10)))
 assert.ok(c.rows.every(p=>p.zone===0?p.opacity===0:p.opacity>=.2&&p.opacity<=.8))
 assert.ok(c.maxError<1e-6)
 assert.equal(c.moves.length,9)
 for(let i=0;i<3;i++)for(let j=1;j<3;j++){
   assert.equal(c.moves[i].x,c.moves[3*j+i].x)
   assert.ok(Math.abs(c.moves[3*j+i].y-c.moves[i].y-(j===1?-.5:.5))<1e-6)
 }
})

