'use strict';
// Exercise the exact generated JSX including history grouping and error paths.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const m=require('./photoshop.cjs');
const ctx=vm.createContext({exists:fs.existsSync});
vm.runInContext(String.raw`
var initial={name:"Before"}, selection=false,strokeCall=null,opened=0;
var PointKind={SMOOTHPOINT:1,CORNERPOINT:2},ShapeOperation={SHAPEADD:1,SHAPESUBTRACT:2,SHAPEINTERSECT:3,SHAPEXOR:4};
var SelectionType={REPLACE:1},LayerKind={NORMAL:'LayerKind.NORMAL',TEXT:'LayerKind.TEXT'};
var ElementPlacement={PLACEATBEGINNING:1,INSIDE:2},ToolType={PENCIL:'PENCIL',BRUSH:'BRUSH'};
var SaveOptions={DONOTSAVECHANGES:1},Units={PIXELS:'px'},DialogModes={NO:'no'},$={global:{}};
function UnitValue(v,u){return {as:function(){return v;}}}
function PathPointInfo(){}
function SubPathInfo(){}
function SolidColor(){this.rgb={};}
function File(path){this.exists=exists(path)}
function charIDToTypeID(s){return s}
function stringIDToTypeID(s){return s}
var id=13;
function newLayer(){
 var layer={name:'Test',id:id++,visible:true,kind:LayerKind.NORMAL,opacity:100,typename:'ArtLayer',
  bounds:[0,0,30,15].map(UnitValue),translate:function(x,y){this.x=x.as();this.y=y.as();}};
 doc.layers.push(layer);doc.activeLayer=layer;return layer;
}
var doc={id:9,name:'Test',width:UnitValue(640),height:UnitValue(480),resolution:144,
 activeHistoryState:initial,historyStates:[initial],layers:[],pathItems:[],
 artLayers:{add:newLayer},selection:{get bounds(){if(!selection)throw Error('No selection');return [1,2,3,4]},fill:function(){},deselect:function(){selection=false}},
 suspendHistory:function(name,code){
   var idx=code.split("'")[1];$.global[idx]();this.activeHistoryState={name:name};this.historyStates.push(this.activeHistoryState);
 }};
doc.pathItems.add=function(name,subs){
 var p={name:name,kind:'NORMAL',subPathItems:subs.map(function(s){
     return {pathPoints:s.entireSubPath,closed:s.closed,operation:s.operation}
   }),select:function(){},deselect:function(){},makeSelection:function(){selection=true},
   strokePath:function(tool,pressure){strokeCall=[tool,pressure,app.foregroundColor.rgb.hexValue];app.currentTool='stroke';if(failStroke)throw Error('Native test failure')}};
 this.push(p);return p;
};
var failStroke=false;
var app={version:'28.0.1',currentTool:'select',foregroundColor:{rgb:{hexValue:'ABCDEF'}},
 displayDialogs:'all',preferences:{rulerUnits:'cm'},documents:[doc],activeDocument:doc,
 open:function(f){
   if(!f.exists)throw Error('missing file');opened++;
   return this.activeDocument={id:523,activeLayer:{duplicate:newLayer},close:function(){opened--}};
 }};
newLayer();
`,ctx);
const execute=jsx=>{
 const r=JSON.parse(vm.runInContext(jsx,ctx,{timeout:2500}));
 assert.equal(ctx.app.displayDialogs,'all');assert.equal(ctx.app.preferences.rulerUnits,'cm');
 if(!r.ok)throw Error(r.error);return r.result;
};
const call=(key,p={})=>JSON.parse(m.call('photoshop_'+key,{documentId:9,...p},execute).content[0].text);
const circle={name:'环',subpaths:[{closed:true,knots:[{anchor:[20,30],right:[45,15]},{anchor:[60,75]},{anchor:[90,154]}]},
 {operation:'subtract',closed:true,knots:[{anchor:[30,40]},{anchor:[40,48]},{anchor:[43,57]}]}]};
assert.equal(call('pen',circle).path.anchorCount,6);
assert.throws(()=>call('pen',circle),/in use/);
assert.equal(call('paths').pathCount,1);
const ring=call('paths',{pathName:circle.name}).path;
assert.equal(ring.subpaths[1].operation,'subtract');
assert.deepEqual(ring.subpaths[0].knots[0].right,[45,15]);
assert.equal(call('curve',{name:'arc',points:[[20,45],[75,95],[140,60]]}).path.anchorCount,3);
assert.equal(call('paths',{limit:1}).nextOffset,1);
assert.ok(call('paths',{pathName:'arc'}).path.subpaths[0].knots[1].smooth);
const act=(action,pathName='arc',args={})=>call('path_action',{pathName,action,...args});
assert.throws(()=>act('fill'),/Close your path/);
assert.equal(act('fill','环',{name:'Flower'}).layer.name,'Flower');
for(const tool of ['brush','pencil']){
 act(tool,'arc',{color:'#CA4511',simulatePressure:true});
 assert.equal(ctx.strokeCall.join(','),tool.toUpperCase()+',true,CA4511');
 assert.equal(ctx.app.currentTool,'select');assert.equal(ctx.app.foregroundColor.rgb.hexValue,'ABCDEF');
}
assert.match(call('undo').undone,/path_action/);
ctx.failStroke=true;
const before=ctx.doc.activeHistoryState;
assert.throws(()=>act('brush','arc',{color:'#123456'}),/Native test failure/);
assert.equal(ctx.app.currentTool,'select');assert.equal(ctx.app.foregroundColor.rgb.hexValue,'ABCDEF');
assert.equal(ctx.doc.activeHistoryState,before);
assert.equal(call('brush',{pathName:'arc',pathBrush:{brush:'pencil',size:8}}).strokeCount,1);
assert.equal(ctx.app.activeDocument,ctx.doc);assert.equal(ctx.opened,0);
assert.equal(act('selection','环').selection,true);
assert.throws(()=>call('brush',{strokes:[{points:[[51,30]]}]}),/Deselect/);
assert.equal(ctx.selection,true);
console.log('PASS: simulated JSX path creation, handles, operations, duplicate guard, native tool restore, failed stroke rollback, selected region guard, PNG transfer, undo.');
