import { useEffect, useState } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { Attachment } from '../../../server/types';

function mediaKind(url:string) {
  const path=url.split(/[?#]/,1)[0];
  if(/\.(mp4|webm|mov)$/i.test(path))return 'video';
  if(/\.(png|gif|jpe?g|webp|avif)$/i.test(path))return 'image';
}

function safeUrl(url:string) {
  if(!url||/^[\u0000-\u0020]|[\\]/.test(url)||url.startsWith('//'))return '';
  if(/^[a-z][a-z\d+.-]*:/i.test(url))return url.startsWith('https://') || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(url) ? url : '';
  return url;
}

function Preview({project,source,attachment,kind,label}:{project:string;source?:string;attachment?:Attachment;kind?:'image'|'video';label:string}){
  const [state,setState]=useState<{url?:string;error?:string}>({});
  useEffect(()=>{
    let live=true;
    let blob='';
    setState({});
    if(!attachment&&source?.startsWith('http')){setState({url:source});return;}
    if(!attachment&&!source)return;
    void (async()=>{
      try {
        const file=attachment ? await window.mounttop.getAttachment(project,attachment.id) : await window.mounttop.projectMedia(project,decodeURIComponent(source!.split(/[?#]/,1)[0]));
        if(!live)return;
        blob=URL.createObjectURL(new Blob([new Uint8Array(file.data)],{type:file.mime}));
        setState({url:blob});
      }catch{if(live)setState({error:'文件不可预览'});}
    })();
    return()=>{live=false;if(blob)URL.revokeObjectURL(blob);};
  },[project,source,attachment]);
  if(state.error)return <span className="media-error">{label} · {state.error}{state.url&&attachment&&<> · <a href={state.url} download={attachment.name}>下载</a></>}</span>;
  if(!state.url)return <span>{label}{source||attachment?' · 加载中…':' · 无可用链接'}</span>;
  const failed=()=>setState(previous=>({...previous,error:'当前格式无法播放或显示'}));
  if(kind==='video')return <video controls preload="metadata" playsInline src={state.url} aria-label={label} onError={failed}/>;
  if(kind==='image')return <img loading="lazy" alt={label} src={state.url} onError={failed}/>;
  return <a href={state.url} download={attachment?.name}>{label}</a>;
}

export function AttachmentList({project,files,remove}:{project:string;files?:Attachment[];remove?:(id:string)=>void}){
  if(!files?.length)return null;
  return <ul className={`attachment-list${remove?' attachment-draft':''}`} aria-label="附件">
    {files.map(file=><li key={file.id}>
      <Preview project={project} attachment={file} label={file.name} kind={file.mime.startsWith('image/')?'image':file.mime.startsWith('video/')?'video':undefined}/>
      <small title={file.name}>{file.name} · {Math.ceil(file.size/1024)} KB</small>
      {remove&&<button type="button" aria-label={`移除 ${file.name}`} onClick={()=>remove(file.id)}>移除</button>}
    </li>)}
  </ul>;
}

export function RichContent({project,body}:{project:string;body:string}){
  return <div className="markdown">
    <Markdown skipHtml remarkPlugins={[remarkGfm]} urlTransform={safeUrl} components={{
      img:({src,alt})=>{const source=typeof src==='string'?src:undefined;return <Preview project={project} source={source} label={alt||'图片'} kind={source&&mediaKind(source)==='video'?'video':'image'}/>;},
      a:({href,children})=>{
        const kind=href&&mediaKind(href);
        return kind ? <Preview project={project} source={href} kind={kind} label={typeof children==='string'?children:kind==='video'?'视频':'图片'}/>
          : href ? <a href={href} onClick={event=>{event.preventDefault();if(href.startsWith('https://'))void window.mounttop.openLink(href).catch(()=>{});}}>{children}</a> : <span>{children}</span>;
      },
    }}>{body}</Markdown>
  </div>;
}
