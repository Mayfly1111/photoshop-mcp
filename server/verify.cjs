'use strict';
// Desktop-only integration check. Every edit is locked to a newly created test document.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const mcp=require('./photoshop.cjs'),{randomUUID}=require('node:crypto');
const drawingOnly=process.argv.includes('--drawing');
const reportFile=path.join(__dirname,drawingOnly?'ps-test-drawing.json':'ps-test-28.json');
const tag='MCP-'+randomUUID().slice(0,8);
const report={started:new Date().toISOString(),name:tag,checked:[],errors:[],outputs:[],finished:false};
const ids=new Set();
let seq=1;
function flush(){
  report.successCount=new Set(report.checked).size;
  fs.writeFileSync(reportFile,JSON.stringify(report,null,2));
}
function test(key,params={},verify=()=>{}){
  const name='photoshop_'+key;
  if(params.documentId&&!ids.has(params.documentId))throw new Error('Not a disposable document.');
  const r=mcp.request({jsonrpc:'2.0',method:'tools/call',id:seq++,params:{name,arguments:params}});
  if(r.error||r.result?.isError)throw Error(r.error?.message||r.result.content[0].text);
  const v=JSON.parse(r.result.content[0].text);
  verify(v,r.result.content);
  if(v.files)report.outputs.push(v.files);
  if(v.preview)report.outputs.push({preview:v.preview});
  if(!report.checked.includes(key))report.checked.push(key);
  console.log('  OK   '+name);flush();
  return v;
}
function logError(key,e){
  report.errors.push({step:key,error:e.message});
  console.log('  FAIL '+key+' - '+e.message);flush();
}
function attempt(key,fn){
  try{return fn();}catch(e){logError(key,e);return null;}
}
function newDocument(key,params){
  const d=test(key,params,v=>{assert.ok(Number.isInteger(v.documentId)&&v.documentId>0);assert.equal(v.name,params.name);});
  ids.add(d.documentId);return d.documentId;
}
function testDrawing(){
  const strokes=[{brush:'ink',size:18,color:'#14635F',points:[[38,45,.1],[125,24,.9],[218,52,1],[291,24,.15]]}];
  test('brushes',{},r=>assert.equal(Object.keys(r.brushes).length,10));
  test('brush_preview',{width:340,height:210,strokes},(v,parts)=>assert.equal(parts[1].type,'image'));
  test('sketch',{width:340,height:210,layers:[{name:'Test',strokes}]},v=>{assert.equal(v.pathCount,1);assert.ok(v.files.psd);});
  const id=newDocument('canvas',{name:tag+' Drawing',width:340,height:210,dpi:144,background:'#FFFAF2'});
  const doc={documentId:id};
  const inspect=()=>test('document',{},r=>assert.equal(r.documentId,id));
  inspect();
  const edit=(key,opts,verify)=>test(key,{...doc,...opts},v=>{assert.equal(v.documentId,id);if(verify)verify(v);});
  const knots=[{anchor:[34,156],right:[75,50]},{anchor:[215,117],left:[135,50],right:[187,183]},{anchor:[34,179]}];
  edit('pen',{name:'Petal',subpaths:[{closed:true,knots}]},v=>assert.equal(v.path.anchorCount,3));
  edit('paths',{pathName:'Petal'},v=>{
    const sub=v.path.subpaths[0];assert.equal(sub.closed,true);
    assert.deepEqual(sub.knots[0].anchor,[34,156]);assert.deepEqual(sub.knots[0].right,[75,50]);
  });
  edit('path_action',{pathName:'Petal',action:'fill',color:'#EF9059'},v=>assert.ok(v.layer.layerId));
  edit('curve',{name:'Stem',points:[[170,145],[246,119],[311,76]]});
  edit('paths',{},v=>assert.equal(v.paths.length,2));
  edit('brush',{name:'Pressure',strokes},v=>{
    assert.ok(v.layer.layerId);assert.equal(v.strokeCount,1);
    v.layer.bounds.forEach((b,i)=>assert.ok(Math.abs(b-v.inkBounds[i])<=1,'Pixel location mismatch'));
  });
  const traced=edit('brush',{pathName:'Stem',pathBrush:{brush:'round',size:5,color:'#14635F'}});
  edit('undo',{},r=>assert.match(r.undone,/brush/));
  assert.ok(!inspect().layers.some(l=>l.layerId===traced.layer.layerId));
  edit('path_action',{pathName:'Stem',action:'brush',color:'#14635F',simulatePressure:true},r=>assert.ok(r.layer.layerId));
  edit('undo',{},r=>assert.match(r.undone,/path_action/));
  edit('brush',{pathName:'Stem',pathBrush:{brush:'round',size:5,color:'#14635F'}});
  test('preview',{...doc,maxSide:340},(v,parts)=>assert.equal(parts[1].type,'image'));
  inspect();
  report.drawingPassed=true;
}
function run(){
  const intro=mcp.request({jsonrpc:'2.0',method:'initialize',id:seq++,params:{protocolVersion:'2025-06-18'}});
  report.serverVersion=intro.result.serverInfo.version;
  report.available=mcp.request({jsonrpc:'2.0',method:'tools/list',id:seq++}).result.tools.length;
  flush();
  console.log('Checking Photoshop '+report.serverVersion+' / '+report.available+' tools. Please let Photoshop finish.');
  const status=test('status',{},v=>assert.ok(v.version));
  report.photoshop=status.version;
  if(drawingOnly){testDrawing();return;}
  const fonts=attempt('fonts',()=>test('fonts',{query:'YaHei'},v=>assert.ok(Array.isArray(v.fonts))));
  const cjk=fonts?.fonts?.find(f=>f.font==='MicrosoftYaHei')?.font||fonts?.fonts?.[0]?.font;
  const source=attempt('create',()=>test('create',{width:360,height:240,title:'MCP  02'},v=>assert.equal(v.verifiedText,true)));
  const documentId=newDocument('canvas',{width:480,height:360,name:tag+' Test',background:'#F5F3E9'});
  const doc={documentId};
  const add=(key,p)=>attempt(key,()=>test(key,{...doc,...p},v=>{assert.equal(v.documentId,documentId);assert.ok(v.layer.layerId);}).layer.layerId);
  const inspect=()=>test('document',{limit:60},v=>assert.equal(v.documentId,documentId));
  attempt('document',inspect);
  add('gradient',{x1:0,y1:0,x2:480,y2:360,from:'#29345C',to:'#929AD4',name:'Backdrop'});
  const box=add('shape',{x:36,y:40,width:210,height:210,color:'#F3724E',shape:'ellipse',name:'Disc'});
  if(box){
    const layerId=box;
    add('adjust',{layerId,brightness:5,contrast:3,blur:1,name:'Soft'});
    add('mask',{layerId,source:'rectangle',x:32,y:25,width:192,height:245});
    add('transform',{layerId,scaleX:94,dx:8,dy:4,angle:8});
  }
  if(source)add('place',{path:source.files.png,x:270,y:40,width:165,height:140,name:'Embedded'});
  const title=add('text',{x:38,y:308,text:cjk?'新图层':'EDITABLE',size:32,color:'#FFFFFF',name:'Heading',...(cjk?{font:cjk}:{})});
  if(title){
    const layerId=title;
    add('text',{layerId,text:cjk?'图层测试':'TEST',size:28});
    add('style',{layerId,effect:'shadow',size:7,distance:4,opacity:38});
    add('style',{layerId,effect:'stroke',size:1,color:'#F9E2CA'});
    const groupId=add('group',{name:'Type',layerIds:[layerId]});
    if(groupId){
      const changed=add('layer',{layerId:groupId,opacity:62});
      if(changed)attempt('undo',()=>{
        test('undo',doc);
        const info=inspect();
        assert.equal(Math.round(info.layers.find(l=>l.layerId===groupId).opacity),100);
      });
    }
  }
  const original=attempt('preview',()=>test('preview',{...doc,maxSide:480},(v,items)=>assert.equal(items[1].type,'image')));
  if(original)attempt('export',()=>test('export',{...doc,formats:['jpg']},v=>assert.ok(v.files.jpg)));
  attempt('copy',()=>newDocument('copy',{documentId,name:tag+' Copy'}));
  const items=[
    {kind:'shape',group:'Forms',shape:'ellipse',x:75,y:100,width:570,height:570,color:'#E54D30',name:'Sun'},
    {kind:'shape',group:'Forms',x:0,y:380,width:720,height:290,color:'#F2EBDD',name:'Horizon'},
    ...[0,1,2,3,4,5,6].map(i=>({kind:'shape',group:'Forms',x:75+i*11,y:395+i*34,width:570-i*22,height:26-i*3,color:'#173455',name:'Wave '+(i+1)})),
    {kind:'text',group:'Type',text:'01     /     FORMS',x:74,y:60,color:'#173455',size:19,tracking:120,name:'Edition'},
    {kind:'text',group:'Type',text:'SOLAR',x:65,y:770,size:146,color:'#173455',tracking:-30,name:'Title'},
    {kind:'text',group:'Type',text:cjk?'日  落  之  后':'AFTER THE SUN',x:74,y:842,size:31,color:'#E54D30',...(cjk?{font:cjk}:{}),name:'Subtitle'},
    {kind:'shape',group:'Type',x:75,y:883,width:570,height:2,color:'#173455',name:'Rule'},
    {kind:'text',group:'Type',text:'PHOTOSHOP   /   MCP     02',x:75,y:922,size:16,tracking:110,color:'#173455',name:'Imprint'}
  ];
  const last=attempt('compose',()=>newDocument('compose',{width:720,height:960,name:tag+' Solar',background:'#F2EBDD',items,maxSide:720}));
  if(last)attempt('verify layers',()=>test('document',{limit:100},v=>{
    assert.equal(v.documentId,last);assert.ok(v.layers.some(l=>l.kind==='text'&&l.name==='Title'));
    assert.ok(v.layers.some(l=>l.kind==='group'&&l.name==='Forms'));
    assert.ok(v.layerCount>=items.length+3);
  }));
  attempt('drawing',testDrawing);
}
try{run();}catch(e){logError('startup / mandatory check',e);}
finally{
  report.finished=true;report.ended=new Date().toISOString();flush();
  const passed=!report.errors.length&&report.drawingPassed&&(drawingOnly||report.successCount===report.available);
  console.log('\n'+(passed?'PASS':'FAIL')+' - '+report.successCount+' tools checked. Report: '+reportFile);
  if(!passed)process.exitCode=1;
}
