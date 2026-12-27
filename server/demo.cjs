'use strict';
const fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const server=path.join(__dirname,'photoshop.cjs');
const layers=[],paper='#F9F4E6',ink='#122E43',reef='#036B76',red='#EB5530',sand='#FFC16A';
let strokes,random=187;
function rand(){random=random*16807%2147483647;return random/2147483647;}
function layer(name,savePaths=false){strokes=[];layers.push({name,strokes,savePaths});}
function mark(brush,color,size,points,extra={}){strokes.push({brush,color,size,points,...extra});}
function curve(brush,color,size,knots,extra={}){strokes.push({brush,color,size,knots,...extra});}
function dash(x,y,w,dy,color,size,brush='ink',extra={}){
 mark(brush,color,size,[[x,y,.08],[x+w*.21,y+dy*.56,.75],[x+w*.67,y-dy*.48,1],[x+w,y+dy,.08]],{taperStart:.15,taperEnd:.23,...extra});
}
layer('01   天光');
mark('soft','#FFCF7A',836,[[733,442]],{opacity:63});
for(let i=0;i<7;i++)dash(190+rand()*650,225+rand()*220,220+rand()*500,2,'#EDC991',10+rand()*13,'dry',{opacity:32,angle:-8});
layer('02   落日 · 闭合钢笔轮廓',true);
const cx=766,cy=409,r=222,h=r*.55228475;
mark('round',red,r*2,[[cx,cy]]);
curve('ink',red,3,[
 {anchor:[cx,cy-r],left:[cx-h,cy-r],right:[cx+h,cy-r],smooth:true},
 {anchor:[cx+r,cy],left:[cx+r,cy-h],right:[cx+r,cy+h],smooth:true},
 {anchor:[cx,cy+r],left:[cx+h,cy+r],right:[cx-h,cy+r],smooth:true},
 {anchor:[cx-r,cy],left:[cx-r,cy+h],right:[cx-r,cy-h],smooth:true}],{closed:true});
mark('soft','#FFAB40',419,[[cx,cy+13]],{opacity:95,hardness:.33});
mark('chalk','#F79445',423,[[cx,cy,1]],{opacity:19});
layer('03   云影');
for(const a of [[278,384,409,-2],[384,397,281,2],[876,304,280,2],[291,485,342,-4],[800,458,520,1],[550,537,560,0]]){
 dash(...a,paper,8,'bristle',{angle:0,opacity:86});dash(a[0]+7,a[1]-5,a[2]*.89,.5,paper,2);
}
layer('04   岬角');
mark('ink','#A0B7AF',156,[[-69,529,1],[157,533,.84],[354,566,.55],[598,596,.04]],{taperEnd:.2});
mark('ink','#7EA39E',171,[[721,586,.02],[1061,579,.3],[1344,533,.81],[1534,495,1]],{taperStart:.3});
mark('dry',reef,40,[[920,586,.1],[1050,569,.6],[1308,499,1],[1540,471,.4]],{angle:10,taperStart:.4,opacity:80});
mark('ink','#255664',270,[[-135,414,.8],[61,487,.93],[234,553,.47],[493,597,.012]],{taperEnd:.26});
mark('bristle',ink,42,[[-65,398,.8],[90,416,1],[198,489,.26],[348,543,.08]],{angle:35,taperEnd:.36});
mark('ink','#184659',174,[[1041,602,.015],[1285,568,.39],[1486,519,1]],{taperStart:.21});
layer('05   远海');
mark('round','#2B8789',584,[[-200,883],[1630,883]],{smoothing:0});
for(let i=0;i<8;i++)dash(-70+rand()*150,620+i*23,1250+rand()*310,9-15*rand(),i%2?'#185969':'#A6D1C0',18+rand()*32,'bristle',{angle:5,opacity:76});
layer('06   波浪与留白');
for(let i=0;i<26;i++){
 const y=691+i*17,s=i%3===0?'bristle':'ink';
 const x=-115+rand()*280;
 mark(s,[ink,'#16445D','#226374','#106171','#0F374E'][i%5],30+rand()*66,
 [[x-125,y+30,1],[x+140,y+rand()*16,.85],[x+503,y+34,.61],[x+899,y-9,.84],[x+1250,y+10,.98],[x+1680,y,1]],{angle:-3,taperEnd:.1});
}
for(let i=0;i<44;i++){
 const x=rand()*1400-55,y=613+rand()*453;
 dash(x,y,rand()*300+75,rand()*12-4,i%3?'#B4DAD0':paper,1.4+rand()*6,i%3?'ink':'bristle',{opacity:i%2?85:62});
}
layer('07   碎金');
for(let i=0;i<45;i++){
 const f=i/45,y=594+f*423;
 const width=(1-f)*490+62, w=(.07+rand()*.62)*width;
 const x=cx-w/2+(rand()-.5)*(140+120*f);
 dash(x,y,w,rand()*6-2,i%4===0?red:i%3===1?sand:paper,rand()*10+2,i%6?'ink':'bristle',{angle:-6});
}
layer('08   帆影');
for(const [x,d,color] of [[993,-110,'#FFE0A4'],[1011,68,'#E97046']]){
  for(let i=0;i<10;i++){
    const f=i/10,t=491+Math.abs(d)*f*.34;
    mark('ink',color,16,[[x,t,.1],[x+d*f*.46,t+85,.86],[x+d*f*.9,662,.94],[x+d*f,677,1]],{minSize:0});
  }
}
mark('round','#FFE0A4',9,[[894,680],[996,680]]);
mark('round','#E97046',9,[[1010,680],[1072,680]]);
mark('ink',paper,6,[[989,510,.1],[964,625,.9],[944,675,.1]]);
mark('ink','#FFFFEE',3,[[1015,525,.1],[1043,633,.8],[1051,675,.1]]);
mark('ink',ink,6,[[1002,467,.18],[1002,707,1]],{smoothing:0});
mark('ink',red,14,[[1000,478,1],[970,473,.08]]);
curve('ink',ink,28,[{anchor:[855,685],right:[910,709],pressure:0},{anchor:[991,708],left:[925,706],right:[1057,708],pressure:1},{anchor:[1124,688],left:[1066,702],pressure:0}],{minSize:0});
dash(859,723,260,2,paper,4);
for(let i=0;i<9;i++)dash(933+rand()*42,732+i*8,70+rand()*54,4,i%3===1?red:ink,5,'bristle');
layer('09   归鸟 · 贝塞尔曲线',true);
function bird(x,y,w){
 const p=(a,b)=>[x+w*a,y+w*b];
 curve('ink',ink,Math.max(5,w*.088),[
 {anchor:p(-.54,-.16),right:p(-.28,-.22),pressure:.03},
 {anchor:p(0,.06),left:p(-.12,-.09),right:p(.1,-.05),pressure:1},
 {anchor:p(.46,-.32),left:p(.22,-.26),pressure:.015}],{minSize:0,taperStart:.1,taperEnd:.11});
}
bird(337,275,128);bird(462,212,76);bird(244,193,53);bird(502,299,39);
const entries=[{id:1,method:'initialize',params:{protocolVersion:'2025-06-18'}},{id:2,method:'tools/list'},{id:3,method:'tools/call',params:{name:'photoshop_sketch',arguments:{width:1440,height:1080,background:paper,layers}}}];
const run=spawnSync(process.execPath,[server],{input:entries.map(m=>JSON.stringify({jsonrpc:'2.0',...m})).join('\n')+'\n',encoding:'utf8',maxBuffer:12*1024*1024,timeout:50000});
if(run.error||run.status)throw Error(run.error||run.stderr);
const [intro,list,sketch]=run.stdout.trim().split('\n').map(s=>JSON.parse(s).result);
console.log(intro.serverInfo,list.tools.length,'tools');
if(sketch.isError)throw Error(sketch.content[0].text);
const result=JSON.parse(sketch.content[0].text);
console.log(result);
console.log('PASS  PSD + PNG  /  '+result.layerCount+' layers  /  '+result.pathCount+' paths');
