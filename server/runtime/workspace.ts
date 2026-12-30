import {constants} from 'node:fs';
import {lstat, mkdir, mkdtemp, open, readdir, realpath, rename, unlink} from 'node:fs/promises';
import {basename,dirname,isAbsolute,join,relative,resolve,sep} from 'node:path';
import {homedir} from 'node:os';
import {createHash} from 'node:crypto';
import {applyPatch,createTwoFilesPatch,parsePatch} from 'diff';
import {makeId} from '../ids.js';

export const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
const secret=/-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:sk-|gh[pousr]_|iap_|AKIA|xox[baprs]-)[\w.-]{10,}|(?:api[_-]?key|authorization|password|access[_-]?token|secret)\s*[:=]\s*["']?[^\s]{6,}/i;
export function publicText(text:string,limit=6000){
  if(secret.test(text))return '[已隐藏可能含敏感信息的内容]';
  return text.replaceAll(homedir(),'~').replace(/\x1b\[[\d;]*m/g,'').slice(0,limit);
}

const excluded=/^(?:\.|node_modules$|dist(?:-|$)|build$|target$|vendor$|coverage$|__pycache__$|.*(?:credentials?|secrets?|password|\.pem$|\.p12$|\.key$|\.env\b|\.db$|\.sqlite|\.lock$))/i;
const source=/\.(?:[cm]?[jt]sx?|json|py|md|txt|html|css|rs|go|java|toml|yml|yaml|vue|svelte|sh)$/i;
export function segments(file:string){
  const parts=file.split('/');
  if(!file||isAbsolute(file)||file.length>400||parts.length>16||parts.some(p=>!p||excluded.test(p)||/[\\:\x00-\x1f*?\[\]{}]/.test(p)))throw Error('路径不在授权范围');
  return parts;
}

async function safePath(root:string,file:string,create=false){
  const parts=segments(file);let current=root;
  if(await realpath(root)!==root)throw Error('工作区根目录已变化');
  for(const part of parts){
    current=join(current,part);
    const stat=await lstat(current).catch(e=>{if(create&&e.code==='ENOENT')return null;throw Error('文件不存在');});
    if(stat?.isSymbolicLink()||(stat?.isFile()&&stat.nlink!==1))throw Error('拒绝链接');
    if(stat&&await realpath(current)!==current)throw Error('非规范路径');
  }
  return current;
}

async function readSource(root:string,file:string){
  const path=await safePath(root,file);
  const info=await lstat(path);
  if(!info.isFile()||info.size>1024*1024)throw Error('仅允许 1 MiB 以内的普通文件');
  const handle=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try{
    const stat=await handle.stat();
    if(stat.ino!==info.ino||stat.dev!==info.dev||stat.nlink!==1||!stat.isFile())throw Error('文件状态已变化');
    const buffer=Buffer.alloc(stat.size+1);
    const {bytesRead}=await handle.read(buffer,0,buffer.length,0);
    if(bytesRead!==stat.size)throw Error('读取期间文件发生变化');
    const text=new TextDecoder('utf8',{fatal:true,ignoreBOM:true}).decode(buffer.subarray(0,bytesRead));
    if(text.includes('\0')||secret.test(text))throw Error('文件包含敏感或二进制内容');
    return text;
  }finally{await handle.close();}
}

export type Change={path:string;before:string|null;after:string;diff:string};
export class Workspace {
  readonly root:string;
  readonly origin:string;
  readonly baseline=new Map<string,string>();
  readonly files=new Set<string>();
  private constructor(origin:string,root:string){this.origin=origin;this.root=root;}

  async manifest(){
    const files:Record<string,string>=Object.create(null);
    for(const file of Array.from(this.files).sort())files[file]=digest(await this.read(file));
    return files;
  }
  static async reopen(origin:string,root:string,store:string,expected:Record<string,string>,baseline:Record<string,string>){
    if(dirname(root)!==await realpath(store)||await realpath(root)!==root||!basename(root).startsWith('task-'))throw Error('检查点目录不可信');
    const ws=new Workspace(origin,root);
    for(const [name,text] of Object.entries(baseline))ws.baseline.set(name,text);
    async function visit(dir:string){
      for(const item of await readdir(dir,{withFileTypes:true})){
        const full=join(dir,item.name),key=relative(root,full);
        if(item.isSymbolicLink())throw Error('检查点中出现链接');
        if(item.isDirectory())await visit(full);
        else if(item.isFile()&&Object.hasOwn(expected,key))ws.files.add(key);
        else throw Error('检查点中出现未知文件');
      }
    }
    await visit(root);
    if(JSON.stringify(await ws.manifest())!==JSON.stringify(expected))throw Error('检查点与当前文件不符，禁止重放');
    return ws;
  }

  // No links, original .git, credentials or package installation scripts are imported.
  static async snapshot(project:string,store:string,signal?:AbortSignal){
    const origin=await realpath(project);
    if(!isAbsolute(project)||origin===sep||origin===homedir()||origin===resolve(store)||!(await lstat(origin)).isDirectory())throw Error('请选择独立项目目录');
    await mkdir(store,{recursive:true,mode:0o700});
    const base=await realpath(store);
    const root=await mkdtemp(join(base,'task-'));
    const ws=new Workspace(origin,root);
    let count=0,bytes=0;
    async function visit(folder:string){
      if(folder===base||folder===root)return;
      for(const item of await readdir(folder,{withFileTypes:true})){
        signal?.throwIfAborted();
        if(++count>5000)throw Error('项目过大，请缩小授权目录');
        if(excluded.test(item.name)||item.isSymbolicLink())continue;
        const path=join(folder,item.name),key=relative(origin,path).split(sep).join('/');
        if(item.isDirectory()){await safePath(origin,key);await visit(path);continue;}
        if(!item.isFile()||!source.test(item.name))continue;
        const text=await readSource(origin,key).catch(()=>undefined);
        if(text===undefined)continue;
        bytes+=Buffer.byteLength(text);
        if(bytes>16*1024*1024||ws.files.size>=1500)throw Error('工作副本超过 16 MiB 或 1500 个文件');
        await ws.write(key,text,true);ws.baseline.set(key,text);
      }
    }
    await visit(origin);
    return ws;
  }

  async read(file:string){
    if(!this.files.has(file))throw Error('文件不在已授权快照中');
    return readSource(this.root,file);
  }
  async directory(folder:string){
    if(folder==='.')return this.root;
    const path=await safePath(this.root,folder);
    if(!(await lstat(path)).isDirectory())throw Error('不是工作目录');
    return path;
  }
  async write(file:string,text:string,create:boolean){
    if(!source.test(file)||text.includes('\0')||secret.test(text)||Buffer.byteLength(text)>1024*1024)throw Error('不支持的文件类型、敏感内容或超限');
    if(create===this.files.has(file))throw Error(create?'文件已存在':'未授权修改');
    const path=await safePath(this.root,file,create);
    if(create)await mkdir(dirname(path),{recursive:true,mode:0o700});
    const tmp=create?path:join(dirname(path),makeId('pending'));
    const handle=await open(tmp,'wx',0o600);
    try{await handle.writeFile(text);await handle.sync();}finally{await handle.close();}
    if(!create)await rename(tmp,path).catch(async e=>{await unlink(tmp);throw e;});
    this.files.add(file);
    return {path:file,bytes:Buffer.byteLength(text),digest:digest(text)};
  }
  async patch(file:string,patch:string){
    const hunks=parsePatch(patch);
    if(hunks.length!==1||!hunks[0].hunks.length||[hunks[0].newFileName,hunks[0].oldFileName].some(n=>n&&n.replace(/^[ab]\//,'')!==file))throw Error('只允许单文件精确补丁');
    const text=applyPatch(await this.read(file),hunks[0],{fuzzFactor:0});
    if(text===false)throw Error('补丁上下文不匹配');
    return this.write(file,text,false);
  }
  async changes():Promise<Change[]>{
    const result:Change[]=[];
    for(const file of this.files){
      const before=this.baseline.get(file),after=await this.read(file);
      if(after===before)continue;
      result.push({path:file,before:before===undefined?null:digest(before),after:digest(after),
        diff:createTwoFilesPatch(before===undefined?'/dev/null':'a/'+file,'b/'+file,before??'',after,undefined,undefined,{context:3})});
    }
    return result;
  }
  async stack(){
    const pkg=this.files.has('package.json')?JSON.parse(await this.read('package.json')):{};
    const files=Array.from(this.files);
    const tests=files.filter(f=>/(?:^|\/)(?:test|tests)\/.*\.[cm]?js$|(?:^|[./])test\.[cm]?js$/i.test(f));
    return {name:basename(this.origin),node:!!pkg.name||files.some(f=>/\.[cm]?js$/.test(f)),tests,
      scripts:Object.keys(pkg.scripts??{}),dependencies:Object.keys({...pkg.dependencies,...pkg.devDependencies}),
      config:files.filter(f=>/(?:config\.|package\.json|tsconfig|pyproject|Cargo.toml|go.mod)/.test(f))};
  }
}
