import { useEffect, useState } from 'react';
import { agentKinds, agentNames, type AgentChoice, type AgentDetection, type AgentKind, type AgentSettings as Settings } from '../../server/agent-settings';
import { humanError } from './errors';

export function AgentSettings({ close }: { close: () => void }) {
  const [draft, setDraft] = useState<Settings>();
  const [detected, setDetected] = useState<AgentDetection[]>([]);
  const [busy, setBusy] = useState(false);
  const [showMissing, setShowMissing] = useState(false);
  const [message, setMessage] = useState('');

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
      <p>沿用本机 CLI 的配置和登录态，无需为 mountop 填写 API Key 或创建 .env。</p>
      {draft && <form onSubmit={event => { event.preventDefault(); void save(draft); }}>
        <div className="agent-role-grid">
          {(['owner', 'staff'] as const).map(role => <fieldset key={role}>
            <legend>{role === 'owner' ? '技术 Owner' : '其他员工（含 QA）'}</legend>
            <label>Agent <select value={draft[role].kind} onChange={event => choose(role, { kind:event.target.value as AgentKind, model:'' })}>
              {agentKinds.map(kind => <option value={kind} key={kind}>{agentNames[kind]}</option>)}
            </select></label>
            <label>模型 <input value={draft[role].model} placeholder="留空：沿用 CLI 默认模型"
              onChange={event => choose(role, { ...draft[role], model:event.target.value })} /></label>
          </fieldset>)}
        </div>
        <button type="button" onClick={() => setDraft({ ...draft, owner:{kind:'codex',model:'gpt-6.3-astra'}, staff:{kind:'codex',model:'gpt-6.2-sol'} })}>填入 Codex Astra / Sol</button>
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
        <div className="agent-settings-actions"><button className="primary" type="submit" disabled={busy}>保存</button></div>
      </form>}
      {message && <p className="error" role="alert">{message}</p>}
    </section>
  </div>;
}
