'use client';
import {useState} from 'react';
import type {MatchView} from '@krikbuzz/contracts';

export type TeamSummary={name:string;imageUrl?:string;scores:{score:string;overs?:string;innings?:number}[];batting?:boolean};
function Crest({name,url}:{name:string;url?:string}){
 const [failed,setFailed]=useState('');
 const initials=name.trim().split(/\s+/).map(s=>s[0]).slice(0,3).join('').toUpperCase();
 const safe=url?.startsWith('https://')&&failed!==url;
 return <span className="match-crest">{safe?<img src={url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={()=>setFailed(url!)}/>:<span aria-hidden="true">{initials||'?'}</span>}</span>;
}
export function getTeamSummaries(m:MatchView):[TeamSummary,TeamSummary]{
 const s=m.score;
 return [m.teamA,m.teamB].map(name=>{
   const rows=(s.lineage||[]).filter(i=>i.team===name).sort((a,b)=>a.innings-b.innings);
   // Use the current authoritative snapshot only if a matching innings is absent.
   if(s.scoreAvailable!==false&&s.batting===name&&!rows.some(i=>i.innings===s.innings)&&s.status!=='UPCOMING'&&!(m.source==='demo'&&m.startsAt&&Date.parse(m.startsAt)>Date.now()))rows.push({team:name,innings:s.innings,runs:s.runs,wickets:s.wickets,overs:Math.floor(s.legalBalls/6)+'.'+s.legalBalls%6});
   return {name,imageUrl:s.teamImages?.[name],scores:rows.map(i=>({score:i.runs+'/'+i.wickets,overs:i.overs,innings:i.innings})),batting:s.status==='LIVE'&&s.batting===name};
 }) as [TeamSummary,TeamSummary];
}
export function TwoTeamScore({teams,status,result,compact=false,upcoming=false}:{teams:TeamSummary[];status?:string;result?:string;compact?:boolean;upcoming?:boolean}){
 return <div className={'dual-score '+(compact?'dual-compact':'')}>
  <div className="dual-teams">{teams.map((t,i)=><div key={i} className={'dual-team '+(t.batting?'at-bat':'')}>
   <div className="dual-team-name"><Crest name={t.name} url={t.imageUrl}/><strong>{t.name}</strong></div>
   <div className="dual-innings">{t.scores.length?t.scores.map((s,j)=><div className="dual-innings-row" key={j}>{t.scores.length>1&&<small>Innings {s.innings??j+1}</small>}<b>{s.score}</b>{s.overs!==undefined&&<small className="dual-overs">{s.overs} ov</small>}</div>):<span className="muted dual-empty">{upcoming?'Not started':'Score unavailable'}</span>}</div>
   {t.batting&&<span className="dual-batting"><i/> Batting</span>}
  </div>)}</div>
  {(result||status)&&<div className="dual-result">{result&&<strong>{result}</strong>}{status&&status!==result&&<small>{status}</small>}</div>}
 </div>;
}
export function MatchSummary({match,compact=false}:{match:MatchView;compact?:boolean}){
 const s=match.score, upcoming=s.status==='UPCOMING'||!!(match.startsAt&&Date.parse(match.startsAt)>Date.now()&&match.source==='demo');
 const status=upcoming?(match.startsAt?new Date(match.startsAt).toLocaleString():'Upcoming'):match.providerState||s.providerStatus||(s.status==='COMPLETE'?'Completed':s.status==='LIVE'?'Live':s.status==='UNKNOWN'?'Status unavailable':s.status);
 const detail=[status,s.format,s.target&&s.status==='LIVE'?'Target '+s.target:null].filter(Boolean).join(' · ');
 return <TwoTeamScore teams={getTeamSummaries(match)} status={detail} result={s.note} compact={compact} upcoming={upcoming}/>;
}
