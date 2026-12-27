'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const assert=require('node:assert/strict');
const srv=require('./photoshop.cjs');
const {check}=require('./catalog.cjs');
const br=require('./brush.cjs');
const mark={brush:'ink',color:'#104553',size:11,points:[[14,23,.2],[60,32,1],[100,85,.4]]};
const image=JSON.parse(srv.call('photoshop_brush_preview',{width:110,height:100,strokes:[mark]}).content[0].text).preview;
const id={documentId:7},layer={...id,layerId:9},box={x:10,y:15,width:320,height:200};
const params={
  sketch:{width:160,height:128,layers:[{name:'测试',strokes:[mark]}]},
  pen:{...id,name:'测试路径',subpaths:[{closed:false,knots:[{anchor:[3,3],right:[7,0]},{anchor:[22,14],left:[17,33]}]}]},
  curve:{...id,name:'Curve',points:[[10,29],[20,69],[20,100]]},
  paths:{...id,pathName:'Curve'},path_action:{...id,action:'brush',pathName:'Curve',simulatePressure:true},
  brushes:{},brush:{...id,strokes:[mark]},brush_preview:{width:200,height:150,strokes:[mark]},
  status:{},document:{limit:7},create:{title:'测试标题 🎨'},fonts:{query:'YaHei'},canvas:{background:'transparent'},
  copy:{path:image},text:{...id,x:10,y:12,text:'春天\nSpring "design"\\\u2028ABC',size:21,align:'center'},
  shape:{...id,...box,color:'#FF5533'},gradient:{...id,x1:0,y1:1,x2:0,y2:630,from:'#0A2832',to:'CAF59E'},
  place:{...id,...box,path:image},layer:{...layer,visible:false,opacity:0},group:{...id,name:'1',layerIds:[4,8]},
  transform:{...layer,angle:42},mask:{...layer,source:'rectangle',...box},
  adjust:{...layer,desaturate:true},style:{...layer,effect:'stroke',size:19},preview:{...id},export:{...id,formats:['psd','jpg','png']},
  undo:{...id},compose:{width:640,height:780,items:[{kind:'text',x:4,y:8,text:'abc'},{kind:'shape',...box,color:'000000'},{kind:'place',...box,path:image},{kind:'gradient',from:'#000000',to:'ffffff',x1:4,y1:15,x2:40,y2:15}]}
};
assert.equal(srv.tools.length,28);
assert.equal(new Set(srv.tools.map(t=>t.name)).size,28);
assert.deepEqual(JSON.parse(JSON.stringify(srv.tools.slice(0,20))),require('./test-legacy.json'));
for(const t of srv.tools){
  const arg=params[t.name.slice(10)];
  assert.ok(arg);
  const {jsx}=srv.build(t.name,arg);
  assert.ok(!/[^\x00-\x7f]/.test(jsx));
  new vm.Script(jsx);
  const invalid={...arg,unsupportedOption:true};
  assert.throws(()=>check(t.name,invalid));
}
const bad=[
 ['pen',{...id,name:'x',subpaths:[]}],['pen',{...id,name:'x',subpaths:[{knots:[{anchor:[0,1]},{anchor:[0,1]}]}]}],
 ['pen',{...id,name:'x',subpaths:[{knots:[{anchor:[1,2]},{anchor:[1,3],left:[1]}]}]}],
 ['curve',{...id,name:'x',closed:true,points:[[0,0],[10,10]]}],['curve',{...params.curve,smoothing:1.01}],
 ['paths',{...params.paths,offset:1}],['path_action',{...params.path_action,action:'mask'}],
 ['path_action',{...params.path_action,feather:4}],['path_action',{...params.path_action,layerId:2}],
 ['path_action',{...params.path_action,action:'fill'}],['brush',{...id}],['brush',{...params.brush,pathName:'x'}],
 ['brush',{...id,pathBrush:{size:2},strokes:[mark]}],['brush',{...id,strokes:[{...mark,size:0}]}],
 ['brush',{...id,strokes:[{...mark,points:[[0,2,1.1]]}]}],['brush',{...id,strokes:[{...mark,points:[[0,2,-.1]]}]}],
 ['brush',{...id,strokes:[{...mark,points:[[0,Infinity]]}]}],['brush',{...id,strokes:[{...mark,points:[[0,2,1,2]]}]}],
 ['brush',{...id,strokes:[{...mark,brush:'unknown'}]}],['brush',{...id,strokes:[{...mark,knots:params.pen.subpaths[0].knots}]}],
 ['brush',{...id,strokes:[{}]}],['brush',{...id,strokes:Array(401).fill(mark)}],
 ['brush',{...id,inkFile:'C:/unwanted.png',strokes:[mark]}],['brush_preview',{...params.brush_preview,width:8192}],
 ['canvas',{width:12000}],['text',{...id,text:'x'}],['layer',{...layer}],['transform',{...layer,scaleX:0}],
 ['place',{...params.place,path:'https://example.com/test.jpg'}],['copy',{path:'\\\\server\\photo.psd'}],['copy',{path:'C:\\nothing.txt'}],
 ['mask',{...layer,source:'ellipse'}],['shape',{...params.shape,color:'00000'}],
 ['export',{...id,formats:['psd','psd']}],['compose',{items:[{kind:'script',text:'none'}]}],
 ['compose',{items:[{kind:'place',path:'test.tmp',...box}]}],['undo',{}],['adjust',{...layer,brightness:0}],
 ['text',{...id,text:'\u0000',x:0,y:90}],['text',{...id,text:'\ud800',x:3,y:55}],['copy',{...id,path:image}],
 ['group',{...id,name:'type',layerIds:[2,2]}],['status',null],['status',JSON.parse('{"__proto__":1}')],
 ['gradient',{...params.gradient,y2:1}],['style',{...params.style,angle:100}],
 ['layer',{...layer,position:'before',relativeTo:9}],['text',{...layer,opacity:101}]
];
for(const [k,p] of bad)assert.throws(()=>check('photoshop_'+k,p),k);
const env={app:{version:'28.0',documents:[],displayDialogs:'ALL',preferences:{rulerUnits:'INCHES'},fonts:[{family:'微软雅黑',postScriptName:'MicrosoftYaHei',name:'微软雅黑常规'}]},charIDToTypeID:x=>x,stringIDToTypeID:x=>x,Units:{PIXELS:'px'},DialogModes:{NO:'NO'}};
function runJSX(name,args,ctx=env){
  const {jsx}=srv.build('photoshop_'+name,args);
  return JSON.parse(vm.runInNewContext(jsx,ctx,{timeout:3000}));
}
assert.equal(runJSX('status',{}).result.version,'28.0');
assert.equal(runJSX('fonts',{query:'雅黑'}).result.fonts[0].font,'MicrosoftYaHei');
assert.match(runJSX('undo',id).error,/No open document/);
assert.equal(env.app.preferences.rulerUnits,'INCHES');assert.equal(env.app.displayDialogs,'ALL');
const fakeDoc={id:20,name:'标题 "A"',width:{as:()=>600},height:{as:()=>800},resolution:72,activeLayer:{id:2},layers:[]};
env.app.documents.push(fakeDoc);env.app.activeDocument=fakeDoc;
assert.equal(runJSX('document',{}).result.name,fakeDoc.name);
for(const [name,p] of Object.entries(params))if(p.documentId)assert.match(runJSX(name,p).error,/Document changed/);
const step={name:'User edit'};
fakeDoc.historyStates=[{name:'first'},step];fakeDoc.activeHistoryState=step;
assert.match(runJSX('undo',{documentId:20}).error,/Nothing was undone/);
assert.equal(fakeDoc.activeHistoryState,step);
assert.equal(srv.handle('oops').error.code,-32700);
assert.equal(srv.handle('{"jsonrpc":"2.0","method":"notifications/initialized"}'),undefined);
assert.equal(srv.request({jsonrpc:'2.0',id:2,method:'tools/list'}).result.tools.length,28);
assert.equal(srv.request({jsonrpc:'2.0',id:2,method:'tools/call',params:{name:'nonexistent'}}).error.code,-32602);
assert.equal(srv.request({jsonrpc:'2.0',id:2,method:'tools/call',params:{name:'photoshop_canvas',arguments:{height:-9}}}).result.isError,true);
assert.throws(()=>srv.call('photoshop_preview',{documentId:20},()=>({preview:image})),/Unexpected output/);
assert.equal(Object.keys(JSON.parse(srv.call('photoshop_brushes',{}).content[0].text).brushes).length,10);
for(const brush of Object.keys(br.presets)){
  const marks=[{...mark,brush,points:[[100,80,.1],[114,100,.7],[135,115,1],[185,130,.4]],size:16}];
  for(const opts of [{},{mirrorX:190}]){
    const full=br.render(400,260,marks,opts),partial=br.renderRegion(400,260,marks,opts);
    assert.deepEqual(partial.inkBounds,full.bounds,brush);
    assert.deepEqual(br.png(partial,true),br.png(full,true),brush);
  }
}
assert.throws(()=>br.render(100,100,[{...mark,opacity:0}]),/visible/);
assert.throws(()=>br.renderRegion(200,200,[{points:[[-100,-100]]}]),/visible/);
assert.throws(()=>br.renderRegion(8000,8000,[{points:[[0,0],[8000,8000]]}]),/megapixels/);
assert.throws(()=>br.render(300,200,[mark],{maxOps:20}),/Split/);
assert.equal(br.renderRegion(30000,30000,[{points:[[22500,28888]],size:10}]).width,14);
const pressure=br.render(200,100,[{points:[[20,50,.05],[180,50,1]],size:36,minSize:0}]);
function weight(x){let sum=0;for(let y=0;y<100;y++)sum+=pressure.pixels[(y*200+x)*4+3];return sum}
assert.ok(weight(150)>weight(40)*3);
let temp;
const fakeExec=(jsx)=>{
  const job=JSON.parse(jsx.slice(jsx.lastIndexOf('\n})(')+4,-2));
  if(job.key==='document')return {...id,width:250,height:200};
  if(job.key==='paths')return {...id,width:250,height:200,path:{subpaths:params.pen.subpaths}};
  assert.equal(job.key,'brush');assert.ok(!job.args.strokes);
  temp=job.args.inkFile;assert.ok(fs.existsSync(temp));
  assert.deepEqual(Array.from(fs.readFileSync(temp).subarray(0,4)),[137,80,78,71]);
  return {...id,layer:{layerId:8}};
};
for(const brush of [params.brush,{...id,pathName:'test',pathBrush:{brush:'soft',size:12}}]){
  const result=JSON.parse(srv.call('photoshop_brush',brush,fakeExec).content[0].text);
  assert.equal(result.strokeCount,1);assert.ok(!fs.existsSync(temp));
}
assert.throws(()=>srv.call('photoshop_brush',params.brush,()=>({documentId:9})),/changed/);
assert.throws(()=>srv.call('photoshop_brush',params.brush,jsx=>{
  const result=fakeExec(jsx);if(result.layer)throw Error('Simulated failure');return result;
}),/Simulated failure/);
assert.ok(!fs.existsSync(temp));
fs.unlinkSync(image);
const proof=JSON.parse(srv.call('photoshop_sketch',params.sketch).content[0].text);
assert.equal(proof.layerCount,2);assert.equal(proof.pathCount,1);
const buf=fs.readFileSync(proof.files.psd);
assert.equal(buf.toString('ascii',0,4),'8BPS');
assert.equal(buf.readUInt32BE(14),128);assert.equal(buf.readUInt32BE(18),160);
assert.equal(buf.readUInt16BE(38),2000);
assert.ok(buf.includes(Buffer.from('测试','utf16le').swap16()));
fs.unlinkSync(proof.files.psd);fs.unlinkSync(proof.preview);
console.log('PASS: 28 scripts, 20 unchanged tool schemas, 28 unknown-field checks, '+bad.length+' invalid inputs, 10 presets x 2 mirror modes pixel-exact, pressure & memory bounds, PSD resources, temporary image cleanup, JSON-RPC, Unicode, document guards.');
