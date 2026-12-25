'use client';
import {useEffect,useRef,useState} from 'react';
import type {MatchView} from '@krikbuzz/contracts';
import {API,request} from './http';
type Pick={id:string;game:number;innings:number;over:number;bucket:string;actual?:string;points?:number|null};
type Market={game:number;innings:number;over:number;open:boolean;deadline:string};
type Chat={id:string;name:string;text:string;createdAt:string};
type Rank={rank:number;name:string;points:number;userId:string};
export function ContractCentre({match,token,onSignIn}:{match:MatchView;token:string;onSignIn:()=>void}){
 const [market,setMarket]=useState<Market|null>(null),[picks,setPicks]=useState<Pick[]>([]),[rank,setRank]=useState<Rank[]>([]),[chat,setChat]=useState<Chat[]>([]),[text,setText]=useState(''),[question,setQuestion]=useState(''),[answer,setAnswer]=useState(''),[highlights,setHighlights]=useState<string[]>([]),[summarySource,setSummarySource]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(''),[loading,setLoading]=useState(true),[clock,setClock]=useState(Date.now()),[connected,setConnected]=useState(false);
 const seq=useRef(match.score.sequence),refreshRef=useRef<()=>void>(()=>{});
 const base='/matches/'+match.id;
 const refresh=async()=>{try{
  const [r,c,p]=await Promise.all([request<Rank[]>(base+'/leaderboard'),request<Chat[]>(base+'/chat'),token?request<{market:Market,predictions:Pick[]}>(base+'/predictions',token):Promise.resolve(null)]);
  setRank(r);setChat(old=>{const merged=new Map([...old,...c].map(x=>[x.id,x]));return [...merged.values()].sort((a,b)=>a.createdAt.localeCompare(b.createdAt)).slice(-50)});
  if(p){setMarket(p.market);setPicks(p.predictions);}else{setMarket(null);setPicks([]);}
 }catch(e){setError(e instanceof Error?e.message:String(e))}finally{setLoading(false)}};
 refreshRef.current=()=>void refresh();
 useEffect(()=>{let active=true,ws:WebSocket|undefined,retry:ReturnType<typeof setTimeout>|undefined,interval:ReturnType<typeof setInterval>|undefined;
  function connect(){if(!active||!API)return;const url=new URL(API==='/api'?location.origin:API,location.origin);url.protocol=url.protocol==='https:'?'wss:':'ws:';url.pathname='/ws';url.search='?matchId='+encodeURIComponent(match.id)+'&since='+seq.current;
   ws=new WebSocket(url);ws.onopen=()=>{if(active){setConnected(true);refreshRef.current();}};
   ws.onmessage=e=>{if(!active)return;try{const v=JSON.parse(e.data);if(v.type==='ball'&&v.seq>seq.current){seq.current=v.seq;if(v.score?.completedOver||v.score?.overDeliveries===1||v.score?.status==='COMPLETE')refreshRef.current();}else if(v.type==='chat'&&v.message){setChat(old=>old.some(x=>x.id===v.message.id)?old:[...old,v.message].slice(-50));}}catch{}};
   ws.onclose=()=>{if(active){setConnected(false);retry=setTimeout(connect,1500+Math.random()*1000);}};ws.onerror=()=>ws?.close();
  }
  connect();interval=setInterval(()=>{if(!document.hidden)refreshRef.current()},10000);
  const timer=setInterval(()=>setClock(Date.now()),150);return()=>{active=false;clearTimeout(retry);clearInterval(interval);clearInterval(timer);ws?.close()};
 },[match.id]);
 useEffect(()=>{setLoading(true);void refresh()},[token,match.id]);
 useEffect(()=>{let active=true;
 if(match.source==='demo')void request<{highlights:string[],source:string}>(base+'/innings-summary').then(r=>{if(active){setHighlights(r.highlights);setSummarySource(r.source)}}).catch(()=>{});
 return()=>{active=false};
 },[match.id,match.score.completedOver?.innings,match.score.status]);
 useEffect(()=>{if(match.score.completedOver||match.score.overDeliveries===1)refreshRef.current()},[match.score.sequence]);
 async function action(key:string,work:()=>Promise<void>){if(busy)return;setBusy(key);setError('');try{await work()}catch(e){setError(e instanceof Error?e.message:String(e))}finally{setBusy('')}}
 const chosen=picks.find(p=>p.game===market?.game&&p.innings===market?.innings&&p.over===market?.over);
 const open=!!market?.open&&Date.parse(market.deadline)>clock&&!chosen;
 return <div className="contract-centre">
 <section className="panel inner"><p className="eyebrow">NEXT OVER · MATCH POINTS</p><h3>Predict the runs</h3>
 {match.source==='demo'?<><p className="muted">10 points for an exact bucket, 3 for the adjacent bucket. Separate match leaderboard points.</p>
 {!token?<button className="secondary wide" onClick={onSignIn}>Sign in to predict</button>:<><p role="status">{chosen?'Locked: '+chosen.bucket:open?'Innings '+market?.innings+' · Over '+market?.over+' · '+Math.max(0,(Date.parse(market!.deadline)-clock)/1000).toFixed(1)+'s':'Waiting for the next over'} </p>
 <div className="contract-buckets">{['0-5','6-10','11+'].map(b=><button key={b} className={chosen?.bucket===b?'primary':'secondary'} disabled={!open||!!busy} onClick={()=>void action('pick',async()=>{await request(base+'/predictions',token,'POST',{innings:market!.innings,over:market!.over,bucket:b});await refresh()})}>{b} runs</button>)}</div>
 {picks[0]?.points!=null&&<p>Last settled: +{picks[0].points} pts · Actual {picks[0].actual}</p>}
 {picks.length>0&&<details><summary>My over predictions</summary>{picks.slice(0,10).map(p=><div key={p.id} className="contract-row"><span>Game {p.game} · I{p.innings} O{p.over} · {p.bucket}</span><strong>{p.points==null?'Pending':p.points+' pts'}</strong></div>)}</details>}</>}</>:<p className="muted">Requires a verified pre-over cutoff for real matches.</p>}
 </section>
 <section className="panel inner"><h3>Match leaderboard</h3>{loading?<p>Loading rankings…</p>:rank.length?rank.map(r=><div className="contract-row" key={r.userId}><span>{r.rank}. {r.name}</span><strong>{r.points} pts</strong></div>):<p className="muted">No settled predictions yet.</p>}</section>
 <section className="panel inner"><h3>Fan chat <small className="muted">{connected?'Live':'Reconnecting'}</small></h3>
 <div className="contract-chat" aria-live="polite">{chat.length?chat.map(m=><p key={m.id}><strong>{m.name}</strong> {m.text}</p>):<p className="muted">Start the conversation.</p>}</div>
 {token?<form onSubmit={e=>{e.preventDefault();void action('chat',async()=>{const row=await request<Chat>(base+'/chat',token,'POST',{text});setChat(old=>old.some(x=>x.id===row.id)?old:[...old,row].slice(-50));setText('')})}}><label>Message<input value={text} onChange={e=>setText(e.target.value)} maxLength={500} required /></label><button disabled={!!busy||!text.trim()} className="primary">Send</button></form>:<button className="secondary" onClick={onSignIn}>Sign in to chat</button>}</section>
 <section className="panel inner"><h3>Ask the match</h3><form onSubmit={e=>{e.preventDefault();void action('ask',async()=>{const a=await request<{answer:string}>(base+'/ask',token,'POST',{question});setAnswer(a.answer)})}}><label>Your question<input placeholder="Who is the top scorer?" value={question} onChange={e=>setQuestion(e.target.value)} maxLength={500} required /></label><button className="primary" disabled={!!busy||!question.trim()}>{busy==='ask'?'Checking scorecard…':'Ask'}</button><button type="button" className="secondary" onClick={()=>{const Speech=(window as any).SpeechRecognition||(window as any).webkitSpeechRecognition;if(!Speech){setError('Voice input is not available in this browser. Type your question instead.');return;}try{const r=new Speech();r.lang='en-IN';r.onresult=(e:any)=>setQuestion(e.results[0][0].transcript);r.onerror=()=>setError('Voice recognition failed. Check microphone permission.');r.start();}catch{setError('Microphone unavailable.');}}}>Voice question</button></form>{answer&&<p role="status">{answer}</p>}</section>
 {highlights.length>0&&<section className="panel inner"><h3>Innings highlights</h3><small className="muted">{summarySource}</small><ul>{highlights.map((h,i)=><li key={i}>{h}</li>)}</ul></section>}
 {error&&<p className="panel" role="alert">{error}</p>}
 </div>
}
