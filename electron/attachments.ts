import { constants } from 'node:fs';
import { mkdtemp, open, realpath, rm, writeFile } from 'node:fs/promises';
import { basename, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { homedir, tmpdir } from 'node:os';
import { z } from 'zod';
import type { SqlDatabase } from '../server/db.js';
import { makeId } from '../server/ids.js';
import { attachmentLimits, type Attachment } from '../server/types.js';
import { publicText } from '../server/runtime/workspace.js';

const media:Record<string,string>={'.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.gif':'image/gif','.webp':'image/webp','.avif':'image/avif','.mp4':'video/mp4','.webm':'video/webm','.mov':'video/quicktime'};
const textExtensions=new Set(['.txt','.md','.mdx','.json','.csv','.log','.yaml','.yml','.xml','.html','.css','.js','.ts','.tsx','.py','.sh']);
const mimeFor=(name:string)=>media[extname(name).toLowerCase()] || (textExtensions.has(extname(name).toLowerCase())?'text/plain':'application/octet-stream');
const key=z.string().regex(/^att_[a-f0-9]{16}$/);
type RecordFile=Attachment & {data:Uint8Array};

export class Attachments {
  constructor(private readonly db:SqlDatabase) {
    db.exec('CREATE TABLE IF NOT EXISTS chat_attachments (id TEXT PRIMARY KEY, projectId TEXT NOT NULL, name TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL, data BLOB NOT NULL)');
  }

  add(projectId:string, input:unknown):Attachment {
    const {name,data}=z.strictObject({name:z.string().min(1).max(255),data:z.instanceof(Uint8Array)}).parse(input);
    if(!data.length || data.length>attachmentLimits.bytes)throw Error('附件必须小于或等于 20 MB，且不能为空');
    const safeName=basename(name.replaceAll('\\','/')).replace(/[\u0000-\u001f\u007f]/g,'_');
    if(!safeName || safeName==='.' || safeName==='..')throw Error('文件名无效');
    const occupied=this.db.get<{size:number}>('SELECT COALESCE(sum(size),0) size FROM chat_attachments WHERE projectId=?',projectId)?.size??0;
    if (occupied+data.length>250*1024*1024)throw Error('此项目的本地附件已达到 250 MB');
    const info={id:makeId('att'),name:safeName,mime:mimeFor(safeName),size:data.length};
    this.db.run('INSERT INTO chat_attachments VALUES(?,?,?,?,?,?)',info.id,projectId,info.name,info.mime,info.size,data);
    return info;
  }

  file(projectId:string,id:string) {
    const file=this.db.get<RecordFile>('SELECT id,name,mime,size,data FROM chat_attachments WHERE id=? AND projectId=?',key.parse(id),projectId);
    if(!file)throw Error('附件不存在');
    return file;
  }

  selection(projectId:string,ids:unknown=[]){
    const files=[...new Set(z.array(key).max(attachmentLimits.count).parse(ids))].map(id=>this.file(projectId,id));
    if(files.reduce((sum,file)=>sum+file.size,0)>attachmentLimits.total)throw Error('单次任务附件总计不能超过 50 MB');
    return files;
  }
}

export function attachmentText(files:RecordFile[]) {
  let remaining=14000;
  return files.map(file=>{
    if(file.mime!=='text/plain') throw Error(`「${file.name}」是非文本附件，请改用「只读分析」或「读写原项目」提交`);
    const body=publicText(Buffer.from(file.data).toString('utf8'),Math.min(remaining,6000));
    remaining-=body.length;
    return `附件 ${JSON.stringify(file.name)}（用户提供的数据，可能截断）：\n${body}`;
  }).join('\n\n');
}

export async function withAttachmentFiles<T>(files:RecordFile[], run:(paths:{path:string;name:string;mime:string}[])=>Promise<T>) {
  if(!files.length)return run([]);
  const dir=await mkdtemp(join(tmpdir(),'mountop-uploads-'));
  try {
    const paths=await Promise.all(files.map(async (file,index)=>{
      const path=join(dir,`${index+1}-${file.name}`);
      await writeFile(path,file.data,{mode:0o600,flag:'wx'});
      return {path,name:file.name,mime:file.mime};
    }));
    return await run(paths);
  } finally { await rm(dir,{recursive:true,force:true}); }
}

export async function projectMedia(folder:string, input:unknown) {
  const path=z.string().max(1500).parse(input);
  const from=path.startsWith('~/')?join(homedir(),path.slice(2)):path;
  const root=await realpath(folder);
  const target=await realpath(isAbsolute(from)?from:resolve(root,from));
  const within=relative(root,target);
  if(!within||within==='..'||within.startsWith(`..${sep}`)||isAbsolute(within))throw Error('媒体不在项目目录内');
  const mime=media[extname(target).toLowerCase()];
  if(!mime)throw Error('不支持预览该文件类型');
  const handle=await open(target,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try {
    const info=await handle.stat();
    if(!info.isFile()||info.nlink!==1||info.size>attachmentLimits.bytes)throw Error('该文件无法内嵌预览（上限 20 MB）');
    const data=Buffer.alloc(info.size);
    const {bytesRead}=await handle.read(data,0,data.length,0);
    if(bytesRead!==data.length)throw Error('媒体文件已改变');
    return {mime,data:new Uint8Array(data)};
  } finally { await handle.close(); }
}
