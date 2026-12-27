'use strict';
// Shared MCP schemas and strict validation. Only fixed Photoshop operations are submitted.
const fs = require('node:fs');
const path = require('node:path');
const str = (maxLength=100, description) => ({type:'string',minLength:1,maxLength,description});
const int = (minimum,maximum) => ({type:'integer',minimum,maximum});
const num = (minimum,maximum) => ({type:'number',minimum,maximum});
const choice = (...values) => ({type:'string',enum:values});
const bool = {type:'boolean'};
const id = int(1,2147483647);
const hex = {type:'string',pattern:'^#?[a-fA-F0-9]{6}$',description:'RGB hex, e.g. #2674AC'};
const dim = int(1,32000), xy = num(-64000,64000), alpha = num(0,100);
const filename = str(1024,'Absolute local path to a PSD, PNG, JPEG, or TIFF. No URLs or network shares.');
const doc = {documentId:{...id,description:'Active document ID from photoshop_document. Recheck after switching documents.'}};
const target = {...doc,layerId:{...id,description:'Layer ID from photoshop_document.'}};
const obj = (properties,required=[]) => ({type:'object',properties,required,additionalProperties:false});
const list = (items,minItems,maxItems) => ({type:'array',items,minItems,maxItems});
const canvas = {
  name:str(),width:int(16,8192),height:int(16,8192),dpi:int(36,600),
  background:{type:'string',pattern:'^(transparent|#?[a-fA-F0-9]{6})$',description:'Hex RGB or transparent. Default white.'}
};
const common = {name:str(),opacity:alpha,groupId:id};
const box = {x:xy,y:xy,width:dim,height:dim};
const typeFields = {
  text:str(4000,'Point text. Use newlines for line breaks.'),x:xy,
  y:{...xy,description:'Text baseline in pixels.'},size:num(1,1200),
  font:str(160,'Exact Photoshop PostScript font name. Use photoshop_fonts to find installed fonts.'),
  color:hex,align:choice('left','center','right'),tracking:int(-1000,10000),leading:num(1,3500)
};
const shape = {...common,...box,shape:choice('rectangle','ellipse'),color:hex};
const gradient = {...common,x1:xy,y1:xy,x2:xy,y2:xy,from:hex,to:hex,style:choice('linear','radial')};
const place = {...common,path:filename,...box,fit:choice('contain','cover')};
const stamp = {name:str(),opacity:alpha,visible:bool,blend:choice('normal','multiply','screen','overlay','softLight','darken','lighten','difference'),clipped:bool};
const composeCommon = {group:str(80,'Consecutive items with the same group label are kept together.')};
const itemDefinitions = {
  text:[{...common,...typeFields},['text','x','y']],
  shape:[shape,['x','y','width','height','color']],
  gradient:[gradient,['from','to','x1','y1','x2','y2']],
  place:[place,['path','x','y','width','height']]
};
const itemSchema = {oneOf:Object.entries(itemDefinitions).map(([kind,[fields,required]])=>{
  const {groupId,...data}=fields;
  return obj({kind:choice(kind),...composeCommon,...data},['kind',...required]);
})};
const brushLib=require('./brush.cjs');
const coord=list(xy,2,2);
const controls={anchor:coord,left:coord,right:coord,smooth:bool};
const pathKnots=list(obj(controls,['anchor']),2,1024);
const knots=list(obj({...controls,pressure:num(0,1)},['anchor']),2,1024);
const points=list(list(xy,2,3),1,2048);
const tips=choice(...Object.keys(brushLib.presets));
const penPath=obj({knots:pathKnots,closed:bool,operation:choice('add','subtract','intersect','xor')},['knots']);
const brushStyle={
  brush:tips,color:hex,size:num(.1,1024),opacity:alpha,flow:alpha,hardness:num(0,1),grain:num(0,1),
  angle:num(-360,360),aspect:num(.05,1),seed:int(0,2147483647),minSize:num(0,1),
  pressureOpacity:bool,pressureCurve:num(.1,5),taperStart:num(0,1),taperEnd:num(0,1)
};
const brushData={
  ...brushStyle,
  smoothing:num(0,1),closed:bool,
  points:{...points,description:'Freehand samples [x,y] or [x,y,pressure] in canvas pixels. Pressure is 0..1. Single point stamps a dab.'},
  knots:{...knots,description:'Alternatively, cubic Bezier knots with absolute left/right controls and pressure at each anchor.'}
};
const marks={strokes:list(obj(brushData),1,400),mirrorX:{...xy,description:'Also draw a mirrored copy across this vertical x coordinate.'}};
const pathName=str(100,'Exact path name in Paths panel. Use photoshop_paths to inspect.');
const additions=[
 ['brushes','List ten built-in local digital brush presets and their defaults. For a Photoshop preset use photoshop_path_action with action brush.',{},[],'read'],
 ['pen','Save an editable named Photoshop Pen path, with one or more subpaths. All anchor, left (incoming) and right (outgoing) handle pairs are absolute [x,y] pixels from the top left. Use a new name to preserve existing paths.',{...doc,name:str(100,'A unique name in the Photoshop Paths panel.'),subpaths:list(penPath,1,80)},['documentId','name','subpaths'],'edit'],
 ['curve','Fit an editable Pen path through pixel coordinates [x,y]. Smoothing defaults to 0.85. Use 0 for straight lines. Use photoshop_brush for pressure samples.',{...doc,name:pathName,points:list(coord,2,2048),closed:bool,smoothing:num(0,1)},['documentId','name','points'],'edit'],
 ['paths','List Photoshop paths with subpath and anchor counts. Supply pathName to inspect anchors and absolute control points in pixels.',{...doc,pathName,offset:int(0,100000),limit:int(1,200)},['documentId'],'read'],
 ['path_action','Use a saved path. Native brush or pencil strokes use the current Photoshop tool preset on a new pixel layer. simulatePressure is native end taper. Fill or select a closed outline. Mask requires layerId.',{...doc,pathName,action:choice('brush','pencil','fill','selection','mask','selectPath'),color:hex,opacity:alpha,name:str(),simulatePressure:bool,layerId:id,feather:num(0,250),invert:bool},['documentId','pathName','action'],'edit'],
 ['brush','Paint on a new transparent pixel layer. Pass strokes with points [[x,y,pressure],...] or cubic knots, OR pathName with optional pathBrush. Size in px, pressure/hardness 0..1, opacity/flow 0..100. Use photoshop_brushes for presets. Native PS preset via photoshop_path_action.',{...doc,...common,...marks,pathName,pathBrush:obj(brushStyle)},['documentId'],'edit'],
 ['brush_preview','Render the identical pressure brush engine locally without opening Photoshop. Write transparent PNG, return a preview. Use to test brush settings.',{width:int(1,4096),height:int(1,4096),...marks},['width','height','strokes'],'export'],
 ['sketch','Create a NEW layered RGB PSD plus PNG preview locally. Each layer contains brush strokes with pressure points or Bezier knots. Layer order is bottom to top above the solid paper. Saves editable centerlines in Paths except single dabs or layers with savePaths=false. Open the PSD via photoshop_copy.',{width:int(16,4096),height:int(16,4096),background:hex,layers:list(obj({name:str(),savePaths:bool,...marks},['name','strokes']),1,32)},['width','height','layers'],'create']
];
function checkOutline(k,coords,closed,handles){
  const first=coords[0];
  if(!coords.some(p=>p[0]!==first[0]||p[1]!==first[1]))fail(k,'provide distinct anchors');
  if(closed&&coords.length<3&&!handles)fail(k,'closed outline needs three anchors or a curved segment');
}
function validateInk(k,a){
  if(k==='sketch'){
    let total=0,strokes=0;
    for(const layer of a.layers){
      validateInk(k+'.layer',layer);
      const copies=layer.mirrorX===undefined?1:2;
      for(const stroke of layer.strokes){
        total+=(stroke.points||stroke.knots).length*copies;
        strokes++;
      }
    }
    if(total>20000||strokes>400)fail(k,'at most 400 strokes and 20000 total anchors per PSD');
  }
  if(k==='paths'&&a.pathName&&(a.offset!==undefined||a.limit!==undefined))fail(k,'pagination is for listing paths only');
  if((k==='pen'||k==='curve')&&/[\r\n\t]/.test(a.name))fail(k,'use a single-line path name');
  if(k==='curve'){
    checkOutline(k,a.points,a.closed,false);
    a.subpaths=[{knots:brushLib.toKnots(a.points,a.smoothing??.85,a.closed),closed:!!a.closed}];
    delete a.points;delete a.closed;delete a.smoothing;
  }
  if(k==='pen'||k==='curve'){
    for(const sub of a.subpaths)checkOutline(k,sub.knots.map(p=>p.anchor),sub.closed,sub.knots.some(p=>p.left||p.right));
    if(a.subpaths.reduce((sum,p)=>sum+p.knots.length,0)>4096)fail(k,'split the path into smaller calls');
  }
  if(k==='path_action'){
    if(a.action==='mask'&&!a.layerId)fail(k,'mask requires layerId');
    if(a.action!=='mask'&&a.layerId)fail(k,'layerId is only used for masks');
    if(a.invert!==undefined&&a.action!=='mask')fail(k,'invert is for masks');
    if(a.simulatePressure!==undefined&&!['brush','pencil'].includes(a.action))fail(k,'simulatePressure needs a native brush or pencil');
    if(a.feather!==undefined&&!['fill','selection','mask'].includes(a.action))fail(k,'feather needs fill, selection or mask');
    if(!['fill','brush','pencil'].includes(a.action)&&['color','opacity','name'].some(f=>a[f]!==undefined))fail(k,'color, name and opacity apply to new layers only');
  }
  if(k==='brush'){
    if(Boolean(a.pathName)===Boolean(a.strokes))fail(k,'provide either strokes or pathName');
    if(a.pathBrush&&!a.pathName)fail(k,'pathBrush requires pathName');
  }
  if(a.strokes){
    let n=0;
    for(const t of a.strokes){
      if(Boolean(t.points)===Boolean(t.knots))fail(k,'each stroke needs points or knots');
      if(t.knots&&t.smoothing!==undefined)fail(k,'smoothing is only for freehand points');
      if(t.closed)checkOutline(k,t.points||t.knots.map(p=>p.anchor),true,t.knots?.some(p=>p.left||p.right));
      if(t.points?.some(p=>p.length>2&&(p[2]<0||p[2]>1)))fail(k,'pressure must be 0..1');
      n+=(t.points||t.knots).length;
    }
    if(n>20000)fail(k,'split the strokes into smaller calls');
  }
}
const descriptions = [
 ['status','Read Photoshop version, open document count and active document ID.',{},[],'read'],
 ['document','Read active document dimensions, resolution, active layer ID and nested layers with IDs, kinds and bounds. Layer IDs are scoped to a document.',{offset:int(0,100000),limit:int(1,500)},[],'read'],
 ['create','Create and verify a simple editable text PSD and PNG; close only these test files. Defaults to 1080 by 1440.',{title:str(200),width:int(128,4096),height:int(128,4096)},[],'create'],
 ['fonts','List installed Photoshop font PostScript names. Optional family/name substring filter, 80 per page.',{query:str(150),offset:int(0,100000),limit:int(1,300)},[],'read'],
 ['canvas','Create an editable RGB work canvas and keep it open. Default 1080 by 1440 at 72 dpi.',canvas,[],'create'],
 ['copy','Make an unsaved editable copy from the active document ID or a local file path. Pass exactly one. Does not save over the source.',{...doc,path:filename,name:str()},[],'create'],
 ['text','Add point text with x,y,text or change an existing text layer by layerId. Size and leading in px. The y coordinate is the baseline.',{...target,...common,...typeFields},['documentId'],'edit'],
 ['shape','Draw a filled rectangle or ellipse on a separate pixel layer. Box in pixels from top left.',{...doc,...shape},['documentId',...itemDefinitions.shape[1]],'edit'],
 ['gradient','Add a two-color full-canvas pixel gradient, using absolute start and end points.',{...doc,...gradient},['documentId',...itemDefinitions.gradient[1]],'edit'],
 ['place','Embed a local image as a smart object. Contain centers it within the given box; cover fills the box and adds a rectangular mask.',{...doc,...place},['documentId',...itemDefinitions.place[1]],'edit'],
 ['layer','Update properties, duplicate a layer or move it before, after or inside another layer. Never deletes a layer.',{...target,...stamp,duplicate:bool,relativeTo:id,position:choice('before','after','inside')},['documentId','layerId'],'edit'],
 ['group','Create a named layer group, optionally move existing layerIds into it in front-to-back order.',{...doc,name:str(),layerIds:{...list(id,1,100),uniqueItems:true},opacity:alpha},['documentId','name'],'edit'],
 ['transform','Scale and rotate about the center then move by dx,dy in pixels. Scale is in percent, 100 means unchanged.',{...target,scaleX:num(0.1,5000),scaleY:num(0.1,5000),angle:num(-360,360),dx:xy,dy:xy},['documentId','layerId'],'edit'],
 ['mask','Add a reveal or hide layer mask using a rectangle, ellipse or the current selection. Does not replace existing masks. Selection is consumed.',{...target,...box,source:choice('rectangle','ellipse','selection'),invert:bool,feather:num(0,250)},['documentId','layerId','source'],'edit'],
 ['adjust','On a duplicate of a pixel layer, apply brightness/contrast and/or desaturate and/or Gaussian blur. The original is preserved.',{...target,brightness:int(-100,100),contrast:int(-100,100),desaturate:bool,blur:num(0.1,250),name:str()},['documentId','layerId'],'edit'],
 ['style','Add an editable outside stroke or drop shadow to a layer. Existing other style types are preserved.',{...target,effect:choice('stroke','shadow'),color:hex,opacity:alpha,size:num(1,250),distance:num(0,500),angle:num(-180,180)},['documentId','layerId','effect'],'edit'],
 ['preview','Render a scaled PNG from a temporary copy and return an inline MCP image plus its path. Does not change the source.',{...doc,maxSide:int(128,1600)},['documentId'],'export'],
 ['export','Save new uniquely named PSD, PNG and/or JPEG copies. Defaults to PSD + PNG. No user file is overwritten.',{...doc,formats:{...list(choice('psd','png','jpg'),1,3),uniqueItems:true},quality:int(0,12)},['documentId'],'export'],
 ['undo','Undo one immediately preceding named Photoshop MCP edit only. Refuses if another history step was made.',doc,['documentId'],'undo'],
 ['compose','Build an editable RGB design from ordered items, back to front, on a NEW canvas. Each item is text, shape, gradient or place. Saves layered PSD and PNG by default, returns a preview and keeps document open.',{...canvas,items:list(itemSchema,1,80),save:bool,maxSide:int(128,1600)},['items'],'create']
];
const tools = descriptions.concat(additions).map(([key,description,properties,required,mode])=>({
  name:'photoshop_'+key,description,inputSchema:obj(properties,required),
  annotations:{readOnlyHint:mode==='read',destructiveHint:mode==='edit'||mode==='undo',openWorldHint:false}
}));
function fail(where,why){throw new Error(where+': '+why)}
const own = (v,k)=>Object.prototype.hasOwnProperty.call(v,k);
function validate(s,v,w){
  if(s.oneOf){
    const selected=s.oneOf.find(t=>t.properties.kind.enum[0]===v?.kind);
    if(!selected)fail(w,'kind must be text, shape, gradient or place');
    return validate(selected,v,w);
  }
  switch(s.type){
    case 'object':
      if(!v||typeof v!=='object'||Array.isArray(v))fail(w,'expected object');
      for(const k of Object.keys(v)){
        if(!own(s.properties,k))fail(w,'unknown field '+k);
        validate(s.properties[k],v[k],w+'.'+k);
      }
      for(const k of s.required)if(!own(v,k))fail(w,'missing '+k);
      break;
    case 'array':
      if(!Array.isArray(v)||v.length<s.minItems||v.length>s.maxItems)fail(w,'invalid item count');
      if(s.uniqueItems&&new Set(v).size!==v.length)fail(w,'duplicate entries');
      v.forEach((val,i)=>validate(s.items,val,w+'['+i+']'));break;
    case 'string':
      if(typeof v!=='string'||!v.trim()||v.length>(s.maxLength??1000)||!v.isWellFormed()||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v))fail(w,'invalid text or length');
      if(s.pattern&&!new RegExp(s.pattern).test(v))fail(w,'invalid format');
      if(s.enum&&!s.enum.includes(v))fail(w,'expected '+s.enum.join(', '));break;
    case 'integer':case 'number':
      if(!Number.isFinite(v)||v<s.minimum||v>s.maximum||(s.type==='integer'&&!Number.isInteger(v)))fail(w,'number outside '+s.minimum+'..'+s.maximum);
      break;
    case 'boolean':if(typeof v!=='boolean')fail(w,'expected true/false');break;
    default:fail(w,'unexpected schema');
  }
}
function localImage(p){
  if(!/^[a-z]:[\\/]/i.test(p)||p.slice(2).includes(':')||/[\r\n]/.test(p))fail('path','use a local absolute Windows image path');
  const allowed=/\.(?:psd|png|jpe?g|tiff?)$/i;
  if(!allowed.test(p))fail('path','unsupported image type');
  const full=fs.realpathSync.native(p);
  if(!/^[a-z]:[\\/]/i.test(full)||!allowed.test(full)||!fs.statSync(full).isFile())fail('path','expected a regular local image file');
  return full.replaceAll('\\','/');
}
function check(name,args={}){
  const tool=tools.find(t=>t.name===name);
  if(!tool)fail('tool','unknown tool');
  validate(tool.inputSchema,args,name);
  const a=structuredClone(args), k=tool.name.slice('photoshop_'.length);
  const requireAny=(fields)=>{if(!fields.some(f=>a[f]!==undefined))fail(k,'provide at least one of '+fields.join(', '))};
  function checkItem(kind,b){
    if(b.path)b.path=localImage(b.path);
    if(kind==='gradient'&&b.x1===b.x2&&b.y1===b.y2)fail(kind,'choose distinct endpoints');
    if(b.text)b.text=b.text.replace(/\r\n?|\n/g,'\r');
  }
  if(k==='copy'&&Boolean(a.path)===Boolean(a.documentId))fail(k,'supply either documentId or path');
  if(k==='text'){
    if(!a.layerId&&(!a.text||a.x===undefined||a.y===undefined))fail(k,'new text needs text, x and y');
    if(a.layerId&&a.groupId)fail(k,'use photoshop_layer to move existing text');
    if(a.layerId)requireAny([...Object.keys(typeFields),'name','opacity']);
  }
  if(k==='layer'){
    if(!!a.relativeTo!==!!a.position||a.relativeTo===a.layerId&&!a.duplicate)fail(k,'specify position and a different relativeTo together');
    if(!a.duplicate)requireAny([...Object.keys(stamp),'position']);
  }
  if(k==='transform')requireAny(['scaleX','scaleY','angle','dx','dy']);
  if(k==='mask'&&a.source!=='selection'&&Object.keys(box).some(b=>a[b]===undefined))fail(k,'supply x, y, width and height');
  if(k==='adjust'&&!a.desaturate&&!a.brightness&&!a.contrast&&!a.blur)fail(k,'supply an adjustment');
  if(k==='style'&&a.effect==='stroke'&&(a.distance!==undefined||a.angle!==undefined))fail(k,'distance and angle apply to shadow only');
  if(k==='compose'){
    if(a.items.filter(b=>b.kind==='place').length>16)fail(k,'at most 16 placed images per call');
    a.items.forEach(b=>checkItem(b.kind,b));
  }
  validateInk(k,a);
  checkItem(k,a);
  if(a.title)a.title=a.title.replace(/\r\n?|\n/g,'\r');
  return {key:k,args:a};
}
module.exports={tools,check};
