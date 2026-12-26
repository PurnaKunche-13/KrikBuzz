'use client';
import { useEffect, useState } from 'react';
import type { User } from '@krikbuzz/contracts';
import { DemoCentre } from './demo-centre';
import { EmailLogin } from './email-login';
import { request } from './http';
import { setEmailSession } from './supabase-auth';
import { WicketPush } from './wicket-push';
export default function Home() {
  const [token,setToken]=useState(''), [user,setUser]=useState<User|null>(null), [login,setLogin]=useState(false), [error,setError]=useState('');
  useEffect(()=>{
    const read=()=>setToken(sessionStorage.getItem('kb:email-session')||'');
    read(); window.addEventListener('kb:email-session',read);
    if ('serviceWorker' in navigator && process.env.NODE_ENV==='production') void navigator.serviceWorker.register('/sw.js').catch(()=>{});
    return ()=>window.removeEventListener('kb:email-session',read);
  },[]);
  useEffect(()=>{
    let active=true; setUser(null); setError('');
    if(token) void request<User>('/auth/me',token).then(u=>{if(active){setUser(u);setLogin(false);}}).catch(e=>{if(active){setError(String(e.message||e));if(e.status===401)setEmailSession('');}});
    return ()=>{active=false;};
  },[token]);
  const signIn=()=>{setLogin(true);requestAnimationFrame(()=>document.getElementById('account')?.scrollIntoView({block:'start'}));};
  return <main className="evaluation-shell">
    <header className="top"><div><p className="eyebrow">KRIKBUZZ LIVE</p><h1>Live cricket</h1></div><div>{user?<><span>{user.name} </span><button className="secondary" onClick={()=>setEmailSession('')}>Sign out</button></>:<button className="primary" onClick={signIn}>Sign in</button>}</div></header>
    {error&&<p role="alert">{error}</p>}
    {login&&!user&&<section className="panel inner" id="account"><EmailLogin/><button className="secondary" onClick={()=>setLogin(false)}>Close sign in</button></section>}
    <DemoCentre token={user?token:''} userId={user?.id} onSignIn={signIn}/>
    <WicketPush token={user?token:''} onSignIn={signIn}/>
    {user?.role==='ADMIN'&&<section className="panel inner"><h2>Administration</h2><a href="/admin">Simulator controls</a></section>}
  </main>;
}
