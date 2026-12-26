const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const read=p=>fs.readFileSync(p,'utf8');
test('homepage mounts mandatory centre and no legacy widgets',()=>{const s=read('apps/web/app/page.tsx');assert.match(s,/<DemoCentre/);assert.doesNotMatch(s,/RewardStore|LivePractice|DreamXI|Sidebar|socket.io-client/);});
test('active controllers exclude optional modules',()=>{const s=read('apps/api/src/main.ts');const controllers=s.match(/controllers: \[([^\]]+)\]/)[1];assert.match(controllers,/MatchContractController/);assert.doesNotMatch(controllers,/RewardsController|CommunityController|CricketAdminController|PredictionController/);assert.match(s,/process.env.CRICKET_DATA_MODE = 'demo'/);});
test('worker queues only demo events',()=>{const s=read('apps/api/src/live.ts');assert.match(s,/settledAt: null, matchId: 'demo'/);assert.match(s,/publishedAt: null,\s*matchId: 'demo'/);});
