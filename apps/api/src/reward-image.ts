import {BadRequestException, ServiceUnavailableException} from '@nestjs/common';
import {randomUUID} from 'node:crypto';
import sharp from 'sharp';
export const MAX_IMAGE_BYTES=10*1024*1024;
export async function optimizeRewardImage(input:Buffer){
 if(!input.length||input.length>MAX_IMAGE_BYTES)throw new BadRequestException('Choose an image up to 10 MB');
 try{
  const image=sharp(input,{limitInputPixels:25_000_000,failOn:'warning'});
  const meta=await image.metadata();
  if(!['jpeg','png','webp'].includes(meta.format||'')||(meta.pages||1)>1)throw Error('Unsupported format');
  return await image.rotate().resize({width:1200,height:1200,fit:'inside',withoutEnlargement:true}).webp({quality:80}).toBuffer();
 }catch{throw new BadRequestException('Invalid image. Use a static JPG, PNG or WebP image up to 25 megapixels.');}
}
export async function storeRewardImage(input:Buffer){
 const url=process.env.SUPABASE_URL?.replace(/\/$/,'');
 const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!url||!key)throw new ServiceUnavailableException('Reward image storage is not configured');
 const bytes=await optimizeRewardImage(input);
 const path='reward-images/'+randomUUID()+'.webp';
 let response:Response;
 try{response=await fetch(url+'/storage/v1/object/'+path,{method:'POST',headers:{apikey:key,...(key.startsWith('sb_secret_')?{}:{Authorization:'Bearer '+key}),'Content-Type':'image/webp','Cache-Control':'31536000','x-upsert':'false'},body:new Uint8Array(bytes),signal:AbortSignal.timeout(20000)});}catch{throw new ServiceUnavailableException('Image storage unavailable; retry later');}
 if(!response.ok)throw new ServiceUnavailableException('Image storage rejected the upload. Check the reward-images bucket and server credentials.');
 return {imageUrl:url+'/storage/v1/object/public/'+path,bytes:bytes.length};
}
