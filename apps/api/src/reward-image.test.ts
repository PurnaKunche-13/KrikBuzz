import {test} from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {optimizeRewardImage} from './reward-image';
test('converts PNG to bounded WebP',async()=>{const input=await sharp({create:{width:1500,height:750,channels:3,background:'red'}}).png().toBuffer();const output=await optimizeRewardImage(input);const meta=await sharp(output).metadata();assert.equal(meta.format,'webp');assert.equal(meta.width,1200);assert.equal(meta.height,600);});
test('rejects corrupted and oversized uploads',async()=>{await assert.rejects(optimizeRewardImage(Buffer.from('not an image')));await assert.rejects(optimizeRewardImage(Buffer.alloc(10*1024*1024+1)));});
