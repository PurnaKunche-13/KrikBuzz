import test from 'node:test';
import assert from 'node:assert/strict';
import {readResponse} from './http';
test('legacy empty profile and no-content success do not invoke a JSON parser',async()=>{
 assert.equal(await readResponse(new Response(''),'/community/profile'),null);
 assert.equal(await readResponse(new Response(null,{status:204}),'/notifications/1'),null);
});
test('non-JSON gateway errors and missing dashboard payloads remain failures',async()=>{
 await assert.rejects(readResponse(new Response('<html>',{status:502}),'/admin/overview'),/HTTP 502/);
 await assert.rejects(readResponse(new Response(''),'/admin/overview'),/Empty response/);
 await assert.rejects(readResponse(Response.json({message:'Forbidden'},{status:403}),'/admin/overview'),{status:403,message:'Forbidden'});
});
