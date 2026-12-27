'use strict';
// Local packaging helpers. No changes to application or client configuration.
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const here = __dirname;
const root = path.dirname(here);
const config = path.join(root,'config');
const service = require('../config/service.json');
const name = service.name;
const entry = path.join(here, name+'.cjs');
if(!['photoshop','illustrator','aftereffects'].includes(name))throw Error('Unknown service');
const read = p => fs.readFileSync(p,'utf8').replace(/^\uFEFF/,'');
const json = o => JSON.stringify(o,null,2)+'\n';
function formats(node,file) {
  const cmd = {command:node,args:[file]};
  const toml = [
    '[mcp_servers.'+name+']','command = '+JSON.stringify(node),
    'args = '+JSON.stringify([file]),'enabled = true',
    'startup_timeout_sec = 20','tool_timeout_sec = '+service.timeout
  ].join('\n')+'\n';
  return {toml,other:json({mcpServers:{[name]:cmd}})};
}
function createLocal(file,content) {
  const p=path.join(config,file);
  if(fs.existsSync(p)){
    if(!fs.lstatSync(p).isFile())throw Error('请检查目标文件 '+p);
    if(read(p)===content)return p;
    const backup=p+'.'+Date.now()+'.bak';
    fs.renameSync(p,backup);
    console.log('已备份上次生成的文件  '+backup);
  }
  fs.writeFileSync(p,content,{flag:'wx',encoding:'utf8'});
  return p;
}
function rpc(tool) {
  const lines = [
    {id:1,method:'initialize',params:{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'local-kit',version:'1'}}},
    {method:'notifications/initialized'},{id:2,method:'tools/list'}
  ];
  if(tool)lines.push({id:3,method:'tools/call',params:{name:tool,arguments:{}}});
  const r=spawnSync(process.execPath,[entry],{
    windowsHide:true,encoding:'utf8',maxBuffer:8*1024*1024,timeout:100000,cwd:root,
    input:lines.map(m=>JSON.stringify({jsonrpc:'2.0',...m})).join('\n')+'\n'
  });
  if(r.error||r.status!==0)throw r.error||Error(r.stderr||'MCP 进程异常退出');
  const replies=r.stdout.trim().split(/\r?\n/).map(s=>JSON.parse(s));
  if(replies.length!==lines.length-1)throw Error('MCP 响应数量不正确');
  for(const [i,m] of replies.entries()){
    if(m.error||m.result?.isError)throw Error(m.error?.message||m.result.content[0].text);
    if(m.id!==i+1||m.jsonrpc!=='2.0')throw Error('MCP 响应编号不正确');
  }
  const info=replies[0].result.serverInfo,tools=replies[1].result.tools;
  if(info.name!==name||info.version!==service.version||tools.length!==service.count)throw Error('版本或工具数量与安装包不一致');
  const ref=JSON.parse(read(path.join(root,'docs','tools.json')));
  if(JSON.stringify(tools)!==JSON.stringify(ref))throw Error('工具参数与 docs/tools.json 不一致。请检查安装目录是否混用了不同版本。');
  console.log('PASS  '+name+'  '+info.version+'  /  '+tools.length+' 个工具  /  MCP stdio');
  if(tool)return JSON.parse(replies[2].result.content[0].text);
}
function configure(){
  rpc();
  const files=formats(process.execPath,entry);
  const local=createLocal('codex.local.toml',files.toml);
  const other=createLocal('mcp.local.json',files.other);
  console.log('\n'+files.toml);
  console.log('Codex 配置片段  '+local);
  console.log('其他支持 mcpServers 格式的客户端  '+other);
  console.log('请按照安装指南合并所需片段。未修改客户端的配置。');
}
function run(file,args=[]){
  const r=spawnSync(process.execPath,[path.join(here,file),...args],{cwd:here,stdio:'inherit',windowsHide:true});
  if(r.error||r.status!==0)throw r.error||Error(file+' 未通过，请查看以上输出。');
}
function offline(){
  rpc();
  if(name==='photoshop'){run('test-api.cjs');run('test-operations.cjs');}
  else if(name==='illustrator')run('verify.cjs',['--offline']);
  else run('tests/run.cjs');
  console.log('PASS  离线检测完成。未连接桌面应用。');
}
function connected(){
  if(name==='aftereffects')return run('desktop.cjs',['test']);
  if(name==='photoshop'){
    const ps=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
    const proc=spawnSync(ps,['-NoProfile','-NonInteractive','-Command','if (!(Get-Process -Name Photoshop -ErrorAction SilentlyContinue)) { exit 2 }'],{windowsHide:true,timeout:12000});
    if(proc.error)throw proc.error;
    if(proc.status!==0)throw Error('未检测到正在运行的 Photoshop，请先手动打开应用再检查。');
  }
  const x=rpc(name+'_status');
  console.log('桌面应用状态\n'+JSON.stringify(x,null,2));
  if(name==='illustrator'&&!x.connected)throw Error('Illustrator 暂未连接。请先打开应用并检查 Windows 用户及桌面会话。');
  if(!x.version)throw Error('未获得应用版本号。');
  console.log('PASS  已收到桌面应用的版本信息。未创建或编辑文档。');
}
if(require.main===module){
  try{
    const mode=process.argv[2];
    if(mode==='config')configure();
    else if(mode==='offline')offline();
    else if(mode==='check')connected();
    else if(mode==='list')rpc();
    else throw Error('Usage: node server/kit.cjs config | offline | check | list');
  }catch(e){console.error('FAIL  '+e.message);process.exitCode=1;}
}
module.exports={formats};
