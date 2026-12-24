import {serverOrigin} from '../../origin';
export const dynamic='force-dynamic';
// Admin browser requests stay on the website origin. Nest verifies every bearer token and role.
async function forward(req:Request){
 const {pathname,search}=new URL(req.url);
 const path=pathname.slice('/kb-api'.length);
 const failure=(message:string,status:number)=>Response.json({message},{status,headers:{'Cache-Control':'no-store'}});
 if(!/^\/(?:admin\/[\w-]+(?:\/[\w-]+)*|auth\/admin-access)$/.test(path))return failure('Unknown dashboard route',404);
 const authorization=req.headers.get('authorization');
 if(!authorization?.startsWith('Bearer '))return failure('Sign in required',401);
 try{
  const base=new URL(process.env.INTERNAL_API_URL||serverOrigin());
  if(!['http:','https:'].includes(base.protocol))throw Error();
  const upstream=await fetch(base.origin+path+search,{
   method:req.method,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000),
   headers:{authorization,'Content-Type':'application/json'},
   body:req.method==='GET'?undefined:await req.text()
  });
  if(upstream.status===204)return new Response(null,{status:204});
  if(!upstream.headers.get('content-type')?.includes('application/json'))return failure('Dashboard API returned an unexpected response. Check the API service URL.',502);
  return new Response(upstream.body,{status:upstream.status,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store'}});
 }catch{return failure('Dashboard API is unreachable. Check the API health endpoint and the website’s API host.',502);}
}
export {forward as GET,forward as PUT,forward as POST,forward as DELETE,forward as PATCH};
