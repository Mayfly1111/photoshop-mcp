'use strict';
// Reproducible, pressure-sensitive stroke engine. Coordinates and diameters use document pixels.
const zlib=require('node:zlib');
const clamp=(x,lo=0,hi=1)=>Math.max(lo,Math.min(x,hi));
const lerp=(a,b,t)=>a+(b-a)*t;
const presets={
  ink:       {label:'勾线钢笔',hardness:1,grain:0,minSize:.05,flow:1,aspect:1},
  round:     {label:'硬圆平涂',hardness:1,grain:0,minSize:1,flow:1,aspect:1},
  pencil:    {label:'石墨铅笔',hardness:.75,grain:.84,minSize:.24,flow:.81,aspect:.82},
  chalk:     {label:'粉笔',hardness:.90,grain:.72,minSize:.58,flow:.92,aspect:.75},
  dry:       {label:'干刷',hardness:.85,grain:.34,minSize:.46,flow:.93,aspect:.43},
  soft:      {label:'柔边喷枪',hardness:0,grain:0,minSize:.42,flow:.7,aspect:1},
  wash:      {label:'水彩薄涂',hardness:.55,grain:.12,minSize:.55,flow:.45,aspect:1},
  marker:    {label:'扁头马克笔',hardness:.97,grain:0,minSize:.58,flow:.78,aspect:.34},
  bristle:   {label:'排笔',hardness:.9,grain:.18,minSize:.32,flow:.95,aspect:.6},
  calligraphy:{label:'书法尖笔',hardness:1,grain:0,minSize:.025,flow:1,aspect:.25}
};
function random2(x,y,seed){
  let h=(Math.imul(x,0x1f1f1f1f)^Math.imul(y,0x7f4a7c15)^seed)>>>0;
  h=Math.imul(h^(h>>>16),0x45d9f3b);
  h=Math.imul(h^(h>>>16),0x45d9f3b);
  return ((h^(h>>>16))>>>0)/4294967296;
}
function noise(x,y,seed){
  const u=Math.floor(x),v=Math.floor(y),a=x-u,b=y-v;
  return lerp(lerp(random2(u,v,seed),random2(u+1,v,seed),a),lerp(random2(u,v+1,seed),random2(u+1,v+1,seed),a),b);
}
function toKnots(points,smooth=.82,closed=false){
  const n=points.length;
  return points.map((p,i)=>{
    const anchor=p.slice(0,2);
    const prev=points[i>0?i-1:closed?n-1:0],next=points[i+1<n?i+1:closed?0:n-1];
    const left=Math.hypot(p[0]-prev[0],p[1]-prev[1]),right=Math.hypot(next[0]-p[0],next[1]-p[1]);
    const q=smooth/(3*(left+right||1));
    const dx=(next[0]-prev[0])*q,dy=(next[1]-prev[1])*q;
    return {anchor,left:[anchor[0]-dx*left,anchor[1]-dy*left],right:[anchor[0]+dx*right,anchor[1]+dy*right],smooth:smooth>0,pressure:p[2]??1};
  });
}
function sample(stroke){
  const knots=stroke.knots||toKnots(stroke.points,stroke.smoothing??.85,stroke.closed);
  const pts=[],n=knots.length;
  const push=(p,pressure)=>pts.push([p[0],p[1],pressure]);
  push(knots[0].anchor,knots[0].pressure??1);
  function divide(a,b,c,d,p0,p1,depth){
    const dx=d[0]-a[0],dy=d[1]-a[1];
    const cbx=b[0]-a[0],cby=b[1]-a[1],ccx=c[0]-a[0],ccy=c[1]-a[1];
    // Bound curvature in document pixels, including collinear folds.
    const flat=Math.max(Math.abs(3*cbx-dx),Math.abs(3*cby-dy),Math.abs(3*ccx-2*dx),Math.abs(3*ccy-2*dy));
    if(flat<.45||depth>=11){push(d,p1);return;}
    const mid=(x,y)=>[(x[0]+y[0])*.5,(x[1]+y[1])*.5];
    const ab=mid(a,b),bc=mid(b,c),cd=mid(c,d),abc=mid(ab,bc),bcd=mid(bc,cd),m=mid(abc,bcd);
    divide(a,ab,abc,m,p0,(p0+p1)*.5,depth+1);
    divide(m,bcd,cd,d,(p0+p1)*.5,p1,depth+1);
  }
  for(let i=1;i<n+(stroke.closed?1:0);i++){
    const u=knots[i-1],v=knots[i%n];
    if(!u.right&&!v.left)push(v.anchor,v.pressure??1);
    else divide(u.anchor,u.right||u.anchor,v.left||v.anchor,v.anchor,u.pressure??1,v.pressure??1,0);
    if(pts.length>100000)throw Error('Stroke has too many segments. Split the stroke.');
  }
  return pts;
}
function hex(h){const n=parseInt(h.replace('#',''),16);return [(n>>16)&255,(n>>8)&255,n&255];}
function angleOf(s){
  return s.angle??({calligraphy:-42,marker:-32,dry:-16}[s.brush]??0);
}
function prepare(s){
  const br=s.brush||'ink',p=presets[br];
  if(!p)throw Error('Unknown brush');
  const angle=angleOf(s)*Math.PI/180;
  const pts=sample(s);
  let length=0;
  for(let i=0;i<pts.length;i++){
    const a=pts[i],b=pts[i-1];
    if(b)length+=Math.hypot(a[0]-b[0],a[1]-b[1]);
    a[3]=length;
  }
  return {...p,...s,brush:br,pts,length,size:s.size??8,seed:s.seed??84231,rgb:hex(s.color||'#241A35'),
    cos:Math.cos(angle),sin:Math.sin(angle),opacity:(s.opacity??100)/100,
    flow:s.flow===undefined?p.flow:s.flow/100};
}
function drawStroke(buffer,width,height,mask,s,lim){
  const points=s.pts,r=s.size*.5,stretch=1/s.aspect,seed=s.seed;
  let xmin=width,xmax=-1,ymin=height,ymax=-1;
  const texture=s.brush==='dry'||s.brush==='bristle';
  const wet=s.brush==='wash';
  const nearest=wet||texture?lim.nearest||(lim.nearest=new Float32Array(width*height)):null;
  const taper=(t)=>Math.min(1,s.taperStart?clamp(t/s.taperStart):1,s.taperEnd?clamp((1-t)/s.taperEnd):1);
  for(let i=0;i<Math.max(1,points.length-1);i++){
    const a=points[i],b=points[i+1]||a;
    const dx=b[0]-a[0],dy=b[1]-a[1];
    const ux=s.cos*dx+s.sin*dy,uy=(s.cos*dy-s.sin*dx)*stretch;
    const len2=ux*ux+uy*uy||1,dr=r+1.5;
    const x0=Math.max(0,Math.floor(Math.min(a[0],b[0])-dr)),y0=Math.max(0,Math.floor(Math.min(a[1],b[1])-dr));
    const x1=Math.min(width-1,Math.ceil(Math.max(a[0],b[0])+dr)),y1=Math.min(height-1,Math.ceil(Math.max(a[1],b[1])+dr));
    if(x1<x0||y1<y0)continue;
    xmin=Math.min(xmin,x0);xmax=Math.max(xmax,x1);ymin=Math.min(ymin,y0);ymax=Math.max(ymax,y1);
    lim.ops+=(x1-x0+1)*(y1-y0+1);
    if(lim.ops>lim.max)throw Error('Split long or large strokes into smaller calls.');
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
      const rx=x+.5-a[0],ry=y+.5-a[1];
      const px=rx*s.cos+ry*s.sin,py=(ry*s.cos-rx*s.sin)*stretch;
      const t=clamp((ux*px+uy*py)/len2);
      const u=px-ux*t,v=py-uy*t;
      const dist=Math.sqrt(u*u+v*v);
      if(dist>dr)continue;
      let p=lerp(a[2],b[2],t);
      if(s.pressureCurve!==undefined)p=Math.pow(p,s.pressureCurve);
      const mul=taper(lerp(a[3],b[3],t)/(s.length||1));
      const radius=r*(s.minSize+(1-s.minSize)*p)*mul;
      if(radius<=0)continue;
      const fringe=0.5*Math.sqrt((u*u+v*v*stretch*stretch)/(u*u+v*v||1))||.5;
      const coverage=clamp((radius+fringe-dist)/(2*fringe))*Math.min(1,radius/fringe);
      if(coverage<=0)continue;
      const j=y*width+x;
      if(nearest){
        const inside=1+radius-dist;
        if(nearest[j]&&nearest[j]>inside)continue;
        nearest[j]=Math.max(.00001,inside);
      }
      let amount=coverage;
      if(s.hardness<1){
        const edge=clamp((1-dist/radius)/(1-s.hardness));
        amount*=s.brush==='soft'?Math.pow(edge,1.8):edge*edge*(3-2*edge);
      }
      if(wet){
        const z=dist/radius;
        amount=coverage*(.58+.14*noise((x+lim.x)/26,(y+lim.y)/26,seed)+.32*Math.exp(-Math.pow((z-.88)*16,2)))*clamp((1-z)*17);
      }
      if(texture){
        const side=(ux*v-uy*u)/Math.sqrt(len2);
        const strand=side*.98+noise((x+lim.x)/30,(y+lim.y)/30,seed)*.52;
        const alpha=noise(strand,lerp(a[3],b[3],t)/60,seed+7);
        amount*=s.brush==='dry'?clamp((alpha-.29)*2.1):.28+alpha*.72;
      }
      if(s.grain){
        const grain=random2(x+lim.x,y+lim.y,seed);
        amount*=clamp((1-s.grain)+1.4*s.grain*grain);
      }
      const pd=s.pressureOpacity??(s.brush==='pencil'||s.brush==='wash'||s.brush==='dry');
      amount*=pd?(.06+.94*p):1;
      if(nearest||amount>mask[j])mask[j]=amount;
    }
  }
  if(xmin>xmax||ymin>ymax)return;
  lim.ops+=(xmax-xmin+1)*(ymax-ymin+1);
  if(lim.ops>lim.max)throw Error('Split this painting across more than one tool call.');
  const [red,green,blue]=s.rgb;
  for(let y=ymin;y<=ymax;y++)for(let x=xmin;x<=xmax;x++){
    const idx=y*width+x,st=mask[idx];
    if(nearest)nearest[idx]=0;
    if(!st)continue;
    mask[idx]=0;
    const i=idx*4,alpha=st*s.flow*s.opacity;
    const bottom=(1-alpha)*buffer[i+3]/255,out=alpha+bottom;
    if(out<=0)continue;
    buffer[i]=Math.round((red*alpha+buffer[i]*bottom)/out);
    buffer[i+1]=Math.round((green*alpha+buffer[i+1]*bottom)/out);
    buffer[i+2]=Math.round((blue*alpha+buffer[i+2]*bottom)/out);
    buffer[i+3]=Math.min(255,Math.round(out*255));
  }
}
function render(width,height,strokes,opts={}){
  if(!(Number.isInteger(width)&&Number.isInteger(height)&&width>0&&height>0&&width*height<=33554432))throw Error('Expected an image of at most 32 megapixels.');
  const pixels=Buffer.alloc(width*height*4),mask=new Float32Array(width*height);
  const lim={ops:0,max:opts.maxOps??180000000,x:opts.x??0,y:opts.y??0};
  function draw(stroke){
    const prepared=prepare(stroke);
    for(const p of prepared.pts){p[0]-=lim.x;p[1]-=lim.y;}
    drawStroke(pixels,width,height,mask,prepared,lim);
  }
  for(const s of strokes){
    draw(s);
    if(opts.mirrorX!==undefined){
      const reflect=p=>[2*opts.mirrorX-p[0],...p.slice(1)];
      const reversed={...s,angle:-angleOf(s)};
      if(s.points)reversed.points=s.points.map(reflect);
      if(s.knots)reversed.knots=s.knots.map(k=>({...k,anchor:reflect(k.anchor),left:k.left&&reflect(k.left),right:k.right&&reflect(k.right)}));
      draw(reversed);
    }
  }
  let x0=width,y0=height,x1=-1,y1=-1;
  for(let j=3;j<pixels.length;j+=4){
    if(!pixels[j])continue;
    const i=(j-3)/4,x=i%width,y=(i-x)/width;
    if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;
  }
  if(x1===-1)throw Error('No visible marks on the canvas. Check pressure, width, opacity and coordinates.');
  return {pixels,width,height,bounds:[x0,y0,x1+1,y1+1],ops:lim.ops};
}
// The cubic curve stays inside the hull of its anchors and handles. Bound the
// scratch buffers to that region without changing the document's texture grid.
function renderRegion(width,height,strokes,opts={}){
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1)throw Error('Invalid document dimensions.');
  let left=width,top=height,right=0,bottom=0;
  for(const s of strokes){
    const margin=(s.size??8)*.5+2;
    const knots=s.knots||toKnots(s.points,s.smoothing??.85,s.closed);
    for(const k of knots)for(const p of [k.anchor,k.left,k.right]){
      if(!p)continue;
      const [x,y]=p,m=opts.mirrorX===undefined?x:2*opts.mirrorX-x;
      if(!Number.isFinite(x)||!Number.isFinite(y))throw Error('Invalid path coordinates.');
      left=Math.min(left,x-margin,m-margin);right=Math.max(right,x+margin,m+margin);
      top=Math.min(top,y-margin);bottom=Math.max(bottom,y+margin);
    }
  }
  const x=Math.max(0,Math.floor(left)),y=Math.max(0,Math.floor(top));
  const w=Math.min(width,Math.ceil(right))-x,h=Math.min(height,Math.ceil(bottom))-y;
  if(w<=0||h<=0)throw Error('No visible marks on the canvas. Check coordinates.');
  if(w*h>33554432)throw Error('Brush area exceeds 32 megapixels. Paint smaller regions separately.');
  const result=render(w,h,strokes,{...opts,x,y});
  result.inkBounds=result.bounds.map((n,i)=>n+(i%2?y:x));
  return result;
}
function png(result,crop=false){
  const {pixels,width,height}=result;
  const [left,top,right,bottom]=crop?result.bounds:[0,0,width,height];
  const w=right-left,h=bottom-top,header=Buffer.alloc(13),rows=Buffer.alloc((w*4+1)*h);
  header.writeUInt32BE(w);header.writeUInt32BE(h,4);header[8]=8;header[9]=6;
  for(let y=0;y<h;y++)pixels.copy(rows,1+y*(w*4+1),((y+top)*width+left)*4,((y+top)*width+right)*4);
  function chunk(name,data){
    const packed=Buffer.alloc(data.length+12);
    packed.writeUInt32BE(data.length);packed.write(name,4,'ascii');data.copy(packed,8);
    packed.writeUInt32BE(zlib.crc32(packed.subarray(4,-4)),packed.length-4);
    return packed;
  }
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),chunk('IDAT',zlib.deflateSync(rows,{level:4})),chunk('IEND',Buffer.alloc(0))]);
}
module.exports={presets,toKnots,sample,render,renderRegion,png};
