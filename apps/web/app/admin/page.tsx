'use client';
import { useEffect,useState } from 'react';
import { EmailLogin } from '../email-login';
import { request } from '../http';
import { setEmailSession } from '../supabase-auth';
import type { User } from '@krikbuzz/contracts';
export default function Admin(){
 const [token,setToken]=useState(''),[user,setUser]=useState<User|null>(null),[status,setStatus]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{const read=()=>setToken(sessionStorage.getItem('kb:email-session')||'');read();window.addEventListener('kb:email-session',read);return()=>window.removeEventListener('kb:email-session',read);},[]);
 useEffect(()=>{let active=true;setUser(null);if(token)void request<User>('/auth/me',token).then(u=>{if(active)setUser(u);}).catch(e=>{if(active)setStatus(String(e.message||e));});return()=>{active=false;};},[token]);
 return <main className="evaluation-shell"><a href="/">Back to match</a><h1>Simulator administration</h1>{!token?<EmailLogin/>:<><button className="secondary" onClick={()=>setEmailSession('')}>Sign out</button>{user?.role==='ADMIN'?<button className="primary" disabled={busy} onClick={async()=>{setBusy(true);try{await request('/matches/demo/simulate',token,'POST');setStatus('Simulation request accepted.');}catch(e){setStatus(e instanceof Error?e.message:String(e));}finally{setBusy(false);}}}>Simulate delivery</button>:<p>{user?'Administrator access required.':'Checking account…'}</p>}</>}<p role="status">{status}</p></main>;
}
