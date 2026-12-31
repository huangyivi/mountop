import { useEffect, useState } from 'react';
import { agentKinds, agentNames, type AgentChoice, type AgentDetection, type AgentKind, type AgentModel, type AgentSettings as Settings } from '../../server/agent-settings';
import { humanError } from './errors';
import type { DepartureStyle } from './office/departure-timeline';

export function AgentSettings({ close, departureStyle, onDepartureStyle }: { close: () => void; departureStyle:DepartureStyle; onDepartureStyle:(value:DepartureStyle)=>void }) {
  const [draft, setDraft] = useState<Settings>();
  const [detected, setDetected] = useState<AgentDetection[]>([]);
  const [busy, setBusy] = useState(false);
  const [showMissing, setShowMissing] = useState(false);
  const [message, setMessage] = useState('');
  const [catalogs,setCatalogs]=useState<Record<string,{models:AgentModel[];unavailable?:boolean}>>({});
  const [modelRevision,setModelRevision]=useState(0);
  const [customModel,setCustomModel]=useState({owner:false,staff:false});
  const ownerKind=draft?.owner.kind;
  const staffKind=draft?.staff.kind;
  const ownerPath=ownerKind ? draft?.executables[ownerKind] : undefined;
  const staffPath=staffKind ? draft?.executables[staffKind] : undefined;
  const modelKey=(kind:AgentKind,path?:string)=>JSON.stringify([kind,path||'']);

  async function refresh() {
    setBusy(true);
    setMessage('');
    try { setDetected(await window.mounttop.detectAgents()); }
    catch (error) { setMessage(humanError(error, '检测失败')); }
    finally { setBusy(false); }
  }
  useEffect(() => {
    void window.mounttop.agentSettings().then(setDraft, error => setMessage(humanError(error, '设置读取失败')));
    void refresh();
  }, []);
  useEffect(()=>{
    let live=true;
    setCatalogs({});
    const targets=new Map<string,{kind:AgentKind;path?:string}>();
    if(ownerKind)targets.set(modelKey(ownerKind,ownerPath),{kind:ownerKind,path:ownerPath});
    if(staffKind)targets.set(modelKey(staffKind,staffPath),{kind:staffKind,path:staffPath});
    for(const [key,{kind,path}] of targets){
      void window.mounttop.agentModels(kind,path).then(
        models=>{if(live)setCatalogs(previous=>({...previous,[key]:{models}}));},
        ()=>{if(live)setCatalogs(previous=>({...previous,[key]:{models:[],unavailable:true}}));},
      );
    }
    return()=>{live=false;};
  },[ownerKind,ownerPath,staffKind,staffPath,modelRevision]);

  function choose(role: 'owner' | 'staff', value: AgentChoice) {
    setDraft(previous => previous && ({ ...previous, [role]: value }));
  }
  async function pick(kind: AgentKind) {
    try {
      const path = await window.mounttop.pickAgentExecutable();
      if (path) setDraft(previous => previous && ({ ...previous, executables: { ...previous.executables, [kind]: path } }));
    } catch (error) { setMessage(humanError(error, '无法选择 CLI')); }
  }
  async function save(settings: Settings) {
    setBusy(true);
    setMessage('');
    try { await window.mounttop.saveAgentSettings(settings); close(); }
    catch (error) { setMessage(humanError(error, '设置保存失败')); }
    finally { setBusy(false); }
  }
  const visible = agentKinds.filter(kind => showMissing || draft?.owner.kind===kind || draft?.staff.kind===kind || draft?.executables[kind] || detected.some(agent=>agent.kind===kind&&agent.path));

  return <div className="modal-back" onClick={close}>
    <section className="sheet agent-settings" role="dialog" aria-label="本地 Agent 设置" onClick={event => event.stopPropagation()}>
      <header className="bar"><h2>本地 Agent</h2><button onClick={close}>关闭</button></header>
      <form onSubmit={event => { event.preventDefault(); if(draft)void save(draft); }}>
        <div className="agent-settings-scroll">
        <p>沿用本机 CLI 的配置和登录态，无需为 Mountop 填写 API Key 或创建 .env。</p>
        {draft && <>
        <div className="agent-role-grid">
          {(['owner', 'staff'] as const).map(role => {
            const {kind,model}=draft[role];
            const catalog=catalogs[modelKey(kind,draft.executables[kind])];
            const models=[...new Map((catalog?.models??[]).map(item=>[item.id,item])).values()];
            const currentMissing=Boolean(model&&!models.some(item=>item.id===model));
            return <fieldset key={role}>
            <legend>{role === 'owner' ? '技术 Owner' : '其他员工（含 QA）'}</legend>
            <label>Agent <select value={kind} onChange={event => {setCustomModel(previous=>({...previous,[role]:false}));choose(role, { kind:event.target.value as AgentKind, model:'' });}}>
              {agentKinds.map(kind => <option value={kind} key={kind}>{agentNames[kind]}</option>)}
            </select></label>
            <label>模型 <select className="agent-model-select" value={customModel[role]?'__custom__':model} onChange={event=>{
              const value=event.target.value;
              setCustomModel(previous=>({...previous,[role]:value==='__custom__'}));
              if(value!=='__custom__')choose(role,{kind,model:value});
            }}>
              <option value="">沿用 CLI 默认模型</option>
              {models.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
              {currentMissing&&<option value={model}>{model}（已选）</option>}
              <option value="__custom__">自定义模型 ID…</option>
            </select></label>
            {customModel[role]&&<label>自定义模型 ID<input value={model} onChange={event=>choose(role,{kind,model:event.target.value})}/></label>}
            {!catalog?<small>正在读取模型列表…</small>:!models.length&&<small>{catalog.unavailable?'暂时无法读取模型列表，可沿用默认模型。':'此 CLI 未返回模型列表，可沿用默认模型。'}</small>}
          </fieldset>})}
        </div>
        <div className="agent-model-actions">
          <button type="button" onClick={() => {setCustomModel({owner:false,staff:false});setDraft({ ...draft, owner:{kind:'codex',model:'gpt-6.3-astra'}, staff:{kind:'codex',model:'gpt-6.2-sol'} });}}>填入 Codex Astra / Sol</button>
          <button type="button" onClick={()=>setModelRevision(value=>value+1)}>刷新模型</button>
        </div>
        <small>此预设只填模型 ID；需你的 Codex 已配置支持这些模型的供应商。</small>
        <div className="agent-detection">
          <header><b>本机 CLI</b> <button type="button" disabled={busy} onClick={() => void refresh()}>重新检测</button></header>
          {visible.map(kind => {
            const item = detected.find(row => row.kind === kind);
            const custom = draft.executables[kind];
            const changed = custom && custom !== item?.path;
            return <div key={kind} className="agent-detection-row">
              <div><b>{agentNames[kind]}</b> <small>{changed ? '保存后使用此路径' : item?.version || (item?.path ? '已找到，版本未确认' : (item ? `未找到：${item.commands.join(' / ')}` : '待检测'))}</small>
                {(custom || item?.path) && <code title={custom || item?.path}>{(custom || item?.path)?.split(/[/\\]/).slice(-2).join('/')}</code>}
              </div>
              <button type="button" onClick={() => void pick(kind)}>选择文件</button>
              {custom && <button type="button" onClick={() => setDraft({...draft,executables:{...draft.executables,[kind]:''}})}>使用自动检测</button>}
            </div>;
          })}
          <button type="button" onClick={() => setShowMissing(!showMissing)}>{showMissing ? '收起未安装的 Agent' : `查看全部 ${agentKinds.length} 款 Agent`}</button>
        </div>
        </>}
        <fieldset className="departure-settings"><legend>离职演出</legend>
          <label>演出强度 <select aria-label="演出强度" value={departureStyle.mode} onChange={event=>onDepartureStyle({...departureStyle,mode:event.target.value as DepartureStyle['mode']})}>
            <option value="full">完整演出</option><option value="short">简洁演出</option><option value="none">无演出</option>
          </select></label>
          <div>{([['sound','特殊音效'],['shake','轻微震动'],['flash','漫画闪光'],['dialogue','黑色幽默对白'],['hidden','隐藏处决入口']] as const).map(([key,label])=><label key={key}><input type="checkbox" checked={departureStyle[key]} onChange={event=>onDepartureStyle({...departureStyle,[key]:event.target.checked})}/> {label}</label>)}</div>
          <small>这些选项即时保存。静音开关也会关闭演出音效；系统“减少动态效果”会采用简洁演出。</small>
        </fieldset>
        </div>
        <div className="agent-settings-actions">{message&&<span className="error" role="alert">{message}</span>}<button className="primary" type="submit" disabled={busy||!draft}>保存</button></div>
      </form>
    </section>
  </div>;
}
