'use strict';
// PSD v1, RGB/8, uncompressed planar channels, Unicode pixel layers and named
// paths. This exporter only creates new sketches; it never parses user files.
const {renderRegion,toKnots,png}=require('./brush.cjs');
const cat=(...parts)=>Buffer.concat(parts);
const ascii=s=>Buffer.from(s,'ascii');
function short(n){const b=Buffer.alloc(2);b.writeUInt16BE(n&0xffff);return b;}
function long(n){const b=Buffer.alloc(4);b.writeUInt32BE(n>>>0);return b;}
const pad=(b,step)=>cat(b,Buffer.alloc((step-b.length%step)%step));
const block=b=>cat(long(b.length),b);
function pascal(name,step){
  const b=ascii(name.replace(/[^\x20-\x7e]/g,'_').slice(0,255));
  return pad(cat(Buffer.from([b.length]),b),step);
}
function layerRecord(name,x,y,w,h,data){
  const channels=data.map(([id,buf])=>cat(short(id),long(buf.length+2)));
  const unicode=pad(cat(long(name.length),Buffer.from(name,'utf16le').swap16()),4);
  const extra=cat(long(0),long(0),pascal(name,4),ascii('8BIMluni'),block(unicode));
  return cat(long(y),long(x),long(y+h),long(x+w),short(data.length),...channels,
    ascii('8BIMnorm'),Buffer.from([255,0,8,0]),block(extra));
}
function pathResource(id,stroke,mirrorX,width,height){
  const knots=stroke.knots||toKnots(stroke.points,stroke.smoothing??.85,stroke.closed);
  if(knots.length<2)return null;
  // PSD path records are 26 bytes. Coordinates are vertical first, signed 8.24.
  const records=[short(6),Buffer.alloc(24)];
  const closed=!!stroke.closed;
  function fixed(x){
    if(!Number.isFinite(x)||x< -16||x>=16)throw Error('A path control is outside the Photoshop path range. Bring it closer to the canvas.');
    return long(Math.round(x*16777216));
  }
  for(const mirrored of (mirrorX===undefined?[false]:[false,true])){
    const point=([x,y])=>cat(fixed(y/height),fixed((mirrored?2*mirrorX-x:x)/width));
    records.push(short(closed?0:3),short(knots.length),short(1),Buffer.alloc(20));
    for(const k of knots){
      records.push(short((closed?1:4)+(k.smooth?0:1)),
        point(k.left||k.anchor),point(k.anchor),point(k.right||k.anchor));
    }
  }
  const name='Pen '+String(id-1999).padStart(3,'0');
  return cat(ascii('8BIM'),short(id),pascal(name,2),block(cat(...records)));
}
function createSketch({width,height,background='#FFFFFF',layers}){
  const n=width*height;
  const rgb=Buffer.from(background.replace(/^#/,''),'hex');
  const composite=Array.from(rgb,b=>Buffer.alloc(n,b));
  const resources=[],records=[],raw=[];
  function addLayer(name,x,y,w,h,planes){
    records.push(layerRecord(name,x,y,w,h,planes));
    for(const [,data] of planes)raw.push(short(0),data);
  }
  addLayer('Paper',0,0,width,height,Array.from(rgb,(b,c)=>[c,Buffer.alloc(n,b)]));
  let ops=180000000,layerPixels=0;
  for(const layer of layers){
    const result=renderRegion(width,height,layer.strokes,{mirrorX:layer.mirrorX,maxOps:ops});
    ops-=result.ops;
    const [x,y,endX,endY]=result.inkBounds;
    const w=endX-x,h=endY-y;
    layerPixels+=w*h;
    if(layerPixels>24000000)throw Error('Split this sketch into smaller layer sets (24M painted pixels per PSD).');
    const planes=[-1,0,1,2].map(id=>[id,Buffer.alloc(w*h)]);
    const [left,top]=result.bounds;
    for(let row=0;row<h;row++){
      let j=((top+row)*result.width+left)*4,dst=(y+row)*width+x;
      for(let i=row*w;i<(row+1)*w;i++,j+=4,dst++){
        const alpha=planes[0][1][i]=result.pixels[j+3];
        for(let c=0;c<3;c++){
          const src=planes[c+1][1][i]=result.pixels[j+c];
          composite[c][dst]=Math.round((alpha*src+(255-alpha)*composite[c][dst])/255);
        }
      }
    }
    addLayer(layer.name,x,y,w,h,planes);
    if(layer.savePaths===false)continue;
    for(const stroke of layer.strokes){
      const path=pathResource(2000+resources.length,stroke,layer.mirrorX,width,height);
      if(path)resources.push(path);
    }
  }
  const pixels=Buffer.alloc(n*4,255);
  for(let i=0,j=0;i<n;i++,j+=4){
    pixels[j]=composite[0][i];pixels[j+1]=composite[1][i];pixels[j+2]=composite[2][i];
  }
  const preview=png({width,height,pixels});
  const header=cat(ascii('8BPS'),short(1),Buffer.alloc(6),short(3),long(height),long(width),short(8),short(3));
  const layersSize=2+[...records,...raw].reduce((sum,v)=>sum+v.length,0);
  const aligned=layersSize+(layersSize%2);
  const psd=cat(header,long(0),block(cat(...resources)),long(4+aligned+4),long(aligned),
    short(records.length),...records,...raw,Buffer.alloc(aligned-layersSize),long(0),short(0),...composite);
  return {psd,preview,pathCount:resources.length};
}
module.exports={createSketch};
