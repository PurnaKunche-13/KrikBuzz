export const API=(process.env.NEXT_PUBLIC_API_URL||'http://localhost:4000').replace(/\/+$/,'');
export async function readResponse<T>(response:Response,path:string):Promise<T>{
 const raw=(await response.text()).trim();
 let data:any;
 if(raw)try{data=JSON.parse(raw);}catch{
  throw Object.assign(new Error('Invalid response from '+path.split('?')[0]+' (HTTP '+response.status+'). Check the API address and service logs.'),{status:response.status});
 }
 if(!response.ok){
  const message=Array.isArray(data?.message)?data.message.join(', '):data?.message;
  throw Object.assign(new Error(message||'Request failed (HTTP '+response.status+').'),{status:response.status});
 }
 if(data==null){
  if(path==='/community/profile'||response.status===204)return null as T;
  throw new Error('Empty response from '+path.split('?')[0]+'. Please retry.');
 }
 return data as T;
}
export async function request<T=any>(path:string,token='',method='GET',body?:unknown):Promise<T>{
 const admin=path.startsWith('/admin/')||path==='/auth/admin-access';
 const base=admin?'/kb-api':API;
 let response:Response;
 try{
  response=await fetch(base+path,{method,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(25000),
   headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},
   ...(body!==undefined?{body:JSON.stringify(body)}:{})});
 }catch{
  throw new Error(admin?'The dashboard could not reach the website. Check the web service and retry.':'Cannot reach the API. Check your connection, API URL and allowed website origin.');
 }
 return readResponse<T>(response,path);
}
