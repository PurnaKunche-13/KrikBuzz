import './globals.css';
import type { Metadata } from 'next';
export const metadata:Metadata={title:'Krikbuzz Live — Cricket never stops',description:'A cricket social platform in development',manifest:'/manifest.webmanifest',applicationName:'Krikbuzz Live'};
export default function Layout({children}:{children:React.ReactNode}){
 const origins=[process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.NEXT_PUBLIC_API_URL].flatMap(value=>{try{return value?[new URL(value).origin]:[]}catch{return []}});
 return <html lang="en"><head>{[...new Set(origins)].map(origin=><link key={origin} rel="preconnect" href={origin} crossOrigin="anonymous"/>)}</head><body>{children}</body></html>
}
