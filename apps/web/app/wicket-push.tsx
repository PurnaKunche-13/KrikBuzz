'use client';
import { useState } from 'react';
import { request } from './http';
export function WicketPush({token,onSignIn}:{token:string;onSignIn:()=>void}) {
 const [status,setStatus]=useState(''),[busy,setBusy]=useState(false);
 async function change(enable:boolean){
  if(!token){onSignIn();return;} setBusy(true);setStatus('');
  try{
   if(!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window))throw Error('Push is not supported in this browser.');
   const reg=await navigator.serviceWorker.getRegistration();if(!reg?.active)throw Error('Service worker is not ready. Reload the page.');
   const old=await reg.pushManager.getSubscription();
   if(!enable){if(old){await request('/notifications/unsubscribe',token,'POST',{endpoint:old.endpoint});await old.unsubscribe();}setStatus('Wicket notifications disabled.');return;}
   const {publicKey}=await request<{publicKey:string|null}>('/notifications/push-key',token);if(!publicKey)throw Error('Push keys are not configured.');
   if(await Notification.requestPermission()!=='granted')throw Error('Notification permission denied.');
   const raw=atob(publicKey.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(publicKey.length/4)*4,'='));
   const sub=old||await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:Uint8Array.from(raw,c=>c.charCodeAt(0))});
   await request('/notifications/subscribe',token,'POST',sub.toJSON());setStatus('Wicket notifications enabled.');
  }catch(e){setStatus(e instanceof Error?e.message:String(e));}finally{setBusy(false);}
 }
 return <section className="panel inner"><h2>Wicket notifications and offline access</h2><p>Install from your browser menu where supported. The last scorecard is saved on this device.</p><button className="secondary" disabled={busy} onClick={()=>void change(true)}>Enable wicket notifications</button> <button className="secondary" disabled={busy} onClick={()=>void change(false)}>Disable notifications</button><p role="status">{status}</p></section>;
}
