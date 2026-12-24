import type { Prisma } from '@prisma/client';
import type { Outcome } from '@krikbuzz/contracts';
import { predictionPoints, OUTCOMES } from './engine';
// Caller must hold the match row lock and execute within a database transaction.
export async function settleDelivery(tx: Prisma.TransactionClient, matchId:string, sequence:number, actual:Outcome) {
  if (!OUTCOMES.includes(actual as typeof OUTCOMES[number])) return 0;
  const pending = await tx.prediction.findMany({where:{matchId,sequence,points:null},orderBy:{userId:'asc'}});
  let settled=0;
  for (const p of pending) {
    const delta=predictionPoints(p.outcome as Outcome,actual);
    const claim=await tx.prediction.updateMany({where:{id:p.id,points:null},data:{actual,points:delta}});
    if(claim.count!==1) continue;
    await tx.ledger.create({data:{userId:p.userId,kind:'PREDICTION',reference:'prediction:'+p.id,delta}});
    await tx.user.update({where:{id:p.userId},data:{points:{increment:delta}}});
    settled++;
  }
  return settled;
}
