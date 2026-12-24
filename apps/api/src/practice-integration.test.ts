import 'reflect-metadata';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PredictionController} from './fans';
import {updatePractice} from './practice';
import {prefixKey,type ObservedDelivery} from './practice-rules';
import type {Score} from '@krikbuzz/contracts';
const row=(id:string,outcome:ObservedDelivery['outcome']='DOT',legal=true):ObservedDelivery=>({id,outcome,legal});
test('real-match practice confirmation, duplicate lock, settlement, replay and correction using transaction doubles',async t=>{
 const priorMode=process.env.CRICKET_DATA_MODE;process.env.CRICKET_DATA_MODE='real';t.after(()=>{if(priorMode===undefined)delete process.env.CRICKET_DATA_MODE;else process.env.CRICKET_DATA_MODE=priorMode;});
 const initial=[row('1'),row('2'),row('3')],key=prefixKey(initial.map(r=>r.id));
 let cursor:any={matchId:'sm-1',innings:1,key,deliveries:initial,legalBalls:3,runs:0,wickets:0,updatedAt:new Date()};
 const score={status:'LIVE',providerStatus:'1st Innings',innings:1,legalBalls:3,runs:0,wickets:0,scoreAvailable:true} as Score;
 const match={source:'sportmonks',paused:false,completedAt:null,score};
 const picks:any[]=[];
 const db:any={$queryRaw:async()=>[],match:{findUnique:async()=>match},practiceCursor:{findUnique:async()=>cursor,upsert:async({update}:any)=>{cursor={...cursor,...update};}},practicePrediction:{
  findUnique:async({where}:any)=>picks.find(p=>Object.entries(where.userId_matchId_innings_anchorCount).every(([k,v])=>p[k]===v)),
  create:async({data}:any)=>{const p={id:'p'+picks.length,status:'PENDING',points:null,actual:null,...data};picks.push(p);return p;},
  findMany:async()=>picks,groupBy:async({where}:any)=>Array.from(new Map<string,any>(picks.filter(p=>p.innings===where.innings&&where.OR.some((o:any)=>o.status===p.status||o.targetBallId?.in?.includes(p.targetBallId))).map(p=>[p.anchorKey+':'+p.anchorCount+':'+p.outcome,{anchorKey:p.anchorKey,anchorCount:p.anchorCount,outcome:p.outcome}])).values()),
  updateMany:async({where,data}:any)=>{if(where.anchorKey){const rows=picks.filter(p=>p.anchorKey===where.anchorKey&&p.anchorCount===where.anchorCount&&p.outcome===where.outcome&&where.OR.some((o:any)=>o.status===p.status||o.targetBallId?.in?.includes(p.targetBallId)));for(const r of rows)Object.assign(r,data);return {count:rows.length};}return {count:0};},aggregate:async()=>({_sum:{points:picks.reduce((n,p)=>n+(p.points||0),0)}})}};
 db.$transaction=async(fn:any)=>fn(db);
 const c=new PredictionController(db),req={user:{id:'u'}} as any;
 const body={key,innings:1,count:3,outcome:'FOUR'};
 assert.equal((await c.practiceState(req,'sm-1')).open,true);
 const p=await c.practicePick(req,'sm-1',body);
 assert.equal((await c.practicePick(req,'sm-1',body)).id,p.id);
 await assert.rejects(c.practicePick(req,'sm-1',{...body,outcome:'SIX'}),/locked/);
 const req2={user:{id:'other'}} as any;
 await assert.rejects(c.practicePick(req2,'sm-1',{...body,key:'a'.repeat(64)}),/changed/);
 const next=[...initial,row('4','WIDE',false),row('5'),row('6','FOUR')];
 const sc={...score,legalBalls:5,runs:5};
 await updatePractice(db,'sm-1',sc,next,Date.now(),[]);
 assert.equal(p.points,30);assert.equal(p.status,'CORRECT');
 await updatePractice(db,'sm-1',sc,next,Date.now(),[]);assert.equal(p.points,30);
 await updatePractice(db,'sm-1',{...sc,runs:7},[...next.slice(0,-1),row('6','SIX')],Date.now(),['6']);
 assert.equal(p.points,0);assert.equal(p.status,'INCORRECT');
 assert.equal((await c.practiceState(req,'sm-1')).points,0);
 // No wallet or ledger adapter exists in this test; accidental crediting would throw.
});
