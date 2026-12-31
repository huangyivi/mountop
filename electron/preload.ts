import { contextBridge, ipcRenderer } from 'electron';
import type { Departure, DepartureKind, Offboarding } from '../server/offboarding.js';
import type {ExecutionView} from './execution.js';
import type {AgentDetection, AgentKind, AgentModel, AgentSettings} from '../server/agent-settings.js';
import art from '../web/public/art/r1/catalog.json';
import type {
  Activity,
  Attachment,
  Candidate,
  ChatMessage,
  Employee,
  IdentitySettings,
  Project,
  Role,
  StreamEvent,
  Studio,
} from '../server/types.js';

const api = {
  art,
  departurePreview: (id:string):Promise<ReturnType<Offboarding['preview']>>=>ipcRenderer.invoke('departures:preview',id),
  departed: ():Promise<ReturnType<Offboarding['archive']>>=>ipcRenderer.invoke('departures:archive'),
  departureEvents:(id:string):Promise<ReturnType<Offboarding['events']>>=>ipcRenderer.invoke('departures:events',id),
  departureVisual:(id:string,phase:'started'|'completed'):Promise<void>=>ipcRenderer.invoke('departures:visual',{id,phase}),
  confirmDeparture: (input:{id:string;kind:DepartureKind;reason:string;retry:boolean}):Promise<Departure>=>ipcRenderer.invoke('departures:confirm',input),
  agentSettings: ():Promise<AgentSettings> => ipcRenderer.invoke('agents:settings'),
  detectAgents: ():Promise<AgentDetection[]> => ipcRenderer.invoke('agents:detect'),
  agentModels: (kind:AgentKind,override?:string):Promise<AgentModel[]> => ipcRenderer.invoke('agents:models',{kind,override}),
  saveAgentSettings: (settings:AgentSettings):Promise<AgentSettings> => ipcRenderer.invoke('agents:save',settings),
  pickAgentExecutable: ():Promise<string|null> => ipcRenderer.invoke('agents:pick'),
  execution:(projectId?:string,runId?:string,conversation=false):Promise<ExecutionView>=>ipcRenderer.invoke('execution:inspect',projectId,runId,conversation),
  execute:(id:string,goal:string,attachments:string[]=[]):Promise<string>=>
    ipcRenderer.invoke('execution:start',{id,goal,attachments}),
  revokeProject:(id:string):Promise<void>=>ipcRenderer.invoke('execution:revoke',id),
  addAttachment:(id:string,input:{name:string;data:Uint8Array}):Promise<Attachment>=>ipcRenderer.invoke('attachments:add',id,input),
  getAttachment:(id:string,attachment:string):Promise<Attachment&{data:Uint8Array}>=>ipcRenderer.invoke('attachments:get',id,attachment),
  projectMedia:(id:string,path:string):Promise<{data:Uint8Array;mime:string}>=>ipcRenderer.invoke('project:media',id,path),
  openLink:(value:string):Promise<void>=>ipcRenderer.invoke('links:open',value),
  control:(id:string,action:'pause'|'resume'|'cancel'):Promise<void>=>ipcRenderer.invoke('execution:control',id,action),
  reveal:(id:string):Promise<void>=>ipcRenderer.invoke('execution:reveal',id),
  onExecution:(refresh:()=>void)=>{
    const listener=()=>refresh();ipcRenderer.on('execution:changed',listener);
    return ()=>{ipcRenderer.removeListener('execution:changed',listener);};
  },
  employees: (): Promise<Employee[]> => ipcRenderer.invoke('employees:list'),
  editIdentity: (id: string, settings: IdentitySettings): Promise<Employee> =>
    ipcRenderer.invoke('employees:identity', id, settings),
  studio: (): Promise<Studio> => ipcRenderer.invoke('studio:get'),
  activity: (): Promise<Activity | null> => ipcRenderer.invoke('office:activity'),
  onActivity: (receive: (state: Activity) => void) => {
    const listen = (_event: unknown, state: Activity) => receive(state);
    ipcRenderer.on('office:activity', listen);
    return () => {
      ipcRenderer.removeListener('office:activity', listen);
    };
  },
  roll: (role: Role): Promise<Candidate[]> => ipcRenderer.invoke('candidates:roll', role),
  hire: (candidate: Candidate, role: Role): Promise<Employee> =>
    ipcRenderer.invoke('employees:hire', candidate, role),
  hireAll: (candidates: Candidate[], role: Role): Promise<Employee[]> =>
    ipcRenderer.invoke('employees:hire-all', candidates, role),
  pickFolder: (): Promise<string | null> => ipcRenderer.invoke('folders:pick'),
  projects: (): Promise<Project[]> => ipcRenderer.invoke('projects:list'),
  createProject: (name: string, folder: string): Promise<Project> =>
    ipcRenderer.invoke('projects:create', name, folder),
  messages: (projectId: string): Promise<ChatMessage[]> => ipcRenderer.invoke('messages:list', projectId),
  send: (projectId: string, body: string, onEvent: (event: StreamEvent) => void, attachments:string[]=[]): Promise<void> => {
    const channel = `messages:event:${crypto.randomUUID()}`;
    const listener = (_event: unknown, payload: StreamEvent) => onEvent(payload);
    ipcRenderer.on(channel, listener);
    // Resolve the terminal event before unregistering the incremental listener.
    return ipcRenderer
      .invoke('messages:send', { projectId, body, channel,attachments })
      .then(onEvent)
      .finally(() => {
        ipcRenderer.removeListener(channel, listener);
      });
  },
};

contextBridge.exposeInMainWorld('mounttop', api);

export type MounttopApi = typeof api;
