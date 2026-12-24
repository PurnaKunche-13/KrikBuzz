import type {Prisma} from '@prisma/client';
import type {Score} from '@krikbuzz/contracts';
import {prefixKey,practiceResult,validDeliveries, type ObservedDelivery} from './practice-rules';
// Invoked only from the provider's durable match transaction. No changes to User.points or Ledger.
export async function updatePractice(tx:Prisma.TransactionClient,mid:string,current:Score,rows:ObservedDelivery[]|null,receivedAt:number,correctedIds:string[]){
 if(rows&&validDeliveries(rows,current.legalBalls)){
  const key=prefixKey(rows.map(r=>r.id));
  const prior=await tx.practiceCursor.findUnique({where:{matchId:mid}});
  if(prior?.innings===current.innings){const before=new Map((prior.deliveries as unknown as ObservedDelivery[]).map(r=>[r.id,r.outcome]));for(const r of rows)if(before.has(r.id)&&before.get(r.id)!==r.outcome)correctedIds.push(r.id);}
  await tx.practiceCursor.upsert({where:{matchId:mid},create:{matchId:mid,innings:current.innings,key,deliveries:rows,legalBalls:current.legalBalls,runs:current.runs,wickets:current.wickets,updatedAt:new Date(receivedAt)},update:{innings:current.innings,key,deliveries:rows,legalBalls:current.legalBalls,runs:current.runs,wickets:current.wickets,updatedAt:new Date(receivedAt)}});
  // Group by anchor and outcome to avoid one update per connected fan.
  const where:Prisma.PracticePredictionWhereInput={matchId:mid,innings:current.innings,OR:[{status:'PENDING'},...(correctedIds.length?[{targetBallId:{in:[...new Set(correctedIds)]}}]:[])]};
  const groups=await tx.practicePrediction.groupBy({by:['anchorKey','anchorCount','outcome'],where});
  for(const group of groups){
   const result=practiceResult(group,rows);
   if(result)await tx.practicePrediction.updateMany({where:{...where,anchorKey:group.anchorKey,anchorCount:group.anchorCount,outcome:group.outcome},data:{...result,settledAt:new Date(receivedAt)}});
  }
 }else if(rows){await tx.practiceCursor.deleteMany({where:{matchId:mid}});}
 // Never allow a pick to carry into a new innings; a terminal score with missing detail is void.
 await tx.practicePrediction.updateMany({where:{matchId:mid,status:'PENDING',OR:[{innings:{lt:current.innings}},...(current.status==='COMPLETE'?[{innings:current.innings}]:[])]},data:{status:'VOID',actual:'VOID',points:0,settledAt:new Date(receivedAt)}});
}
