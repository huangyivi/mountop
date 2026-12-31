import { useEffect, useRef, useState } from 'react';
import type { Departure, DepartureKind, Offboarding } from '../../../server/offboarding';
import { roleLabel, type Employee } from '../../../server/types';
import { Portrait } from '../pixel/sprite';
import { humanError } from '../errors';

type Props={employee:Employee;kind:DepartureKind;dialogue:boolean;close:()=>void;done:(row:Departure)=>void};
export function DepartureDialog({employee,kind,dialogue,close,done}:Props){
  const [info,setInfo]=useState<ReturnType<Offboarding['preview']>>();
  const [reason,setReason]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [retry,setRetry]=useState(false);
  const lock=useRef(false);
  const cancel=useRef<HTMLButtonElement>(null);
  const show=kind==='EXECUTION';
  useEffect(()=>{
    let live=true;
    cancel.current?.focus();
    window.mounttop.departurePreview(employee.id).then(value=>{if(live){setInfo(value);setReason(value.departure?.reason??'');}},error=>{if(live)setError(humanError(error,'无法读取离职资料'));});
    return()=>{live=false;};
  },[employee.id]);
  async function confirm(){
    if(lock.current||!info)return;
    lock.current=true;setBusy(true);setError('');
    try{done(await window.mounttop.confirmDeparture({id:employee.id,kind,reason,retry}));}
    catch(error){
      setError(humanError(error,'离职未完成'));
      await window.mounttop.departurePreview(employee.id).then(setInfo,()=>{});
    }finally{lock.current=false;setBusy(false);}
  }
  const needsRetry=info?.departure?.status==='FAILED'||info?.unverified===true;
  return <div className="modal-back departure-back" onClick={()=>{if(!busy)close();}}>
    <section className={`sheet departure-dialog${show?' featured':''}`} role="dialog" aria-modal="true" aria-label={show?'处决确认':'解除雇佣确认'} onClick={event=>event.stopPropagation()} onKeyDown={event=>{if(event.key==='Escape'){event.stopPropagation();if(!busy)close();}}}>
      <header className="bar"><span className="departure-icon" aria-hidden="true"/><h2>{show?'最后一场绩效面谈':'解除雇佣'}</h2></header>
      <div className="departure-content">
        <div className="departure-identity"><Portrait look={employee.appearance}/><div><h3>{employee.name}</h3><small>{roleLabel[employee.role]} · {busy?'离职处理中':info?.departure?.status==='FAILED'?'善后待复核':info?.running?'正在工作':info?'当前未运行':'正在读取'}</small></div></div>
        {show&&dialogue&&<blockquote>公司会记住你的贡献，Git 也会。</blockquote>}
        <p>未完成任务：{info?.count??'…'} · 已记录成果：{info?.artifacts??'…'}</p>
        <p>未提交的项目修改无法从档案确认；已写入的文件、历史记录和成果都会保留。未完成任务留待 Owner 交接。</p>
        {info?.running&&<p>确认后将停止相关受管执行；无法确认退出时，离职不会完成。</p>}
        {employee.role==='owner'&&<p className="departure-warning">公司将失去技术负责人。在招到新 Owner 前暂停新派工，未完成的验收保留交接。</p>}
        <label>离职原因（可选）<textarea aria-label="离职原因" maxLength={400} value={reason} disabled={busy} onChange={event=>setReason(event.target.value)}/></label>
        {needsRetry&&<label><input type="checkbox" checked={retry} onChange={event=>setRetry(event.target.checked)} disabled={busy}/> 我已检查先前的 CLI，不会再写入项目</label>}
        {(error||info?.departure?.detail)&&<p className="error" role="alert">{error||info?.departure?.detail}</p>}
      </div>
      <footer><button ref={cancel} disabled={busy} onClick={close}>取消</button><button className={show?'danger':'primary'} disabled={!info||busy||Boolean(needsRetry&&!retry)} onClick={()=>void confirm()}>{busy?'正在完成善后…':show?'确认处决并离职':'确认解除雇佣'}</button></footer>
    </section>
  </div>;
}
