import { z } from 'zod';
import type {RouterConfig} from '../../electron/vectorrouter.js';

export type ToolSpec={name:string;description:string;parameters:Record<string,unknown>};
export type Call={id:string;name:string;input:unknown};
export type Turn={role:'user'|'system';text:string}|{role:'assistant';text:string;calls:Call[]}|{role:'tool';id:string;text:string};
export type Prediction={text:string;calls:Call[];usage?:{input:number;output:number}};
export interface ModelProvider {
  model:string;
  predict(turns:Turn[],tools:ToolSpec[],signal:AbortSignal,maxTokens:number):Promise<Prediction>;
}

const callSchema=z.object({id:z.string().min(1).max(192),name:z.string().regex(/^[a-z_]{1,60}$/),input:z.unknown()});
function wire(turns:Turn[],tools:ToolSpec[],anthropic:boolean){
  if(!anthropic)return {
    tools:tools.map(spec=>({type:'function',function:spec})),
    messages:turns.map(turn=>{
      if(turn.role==='tool')return {role:'tool',tool_call_id:turn.id,content:turn.text};
      if(turn.role==='assistant'&&turn.calls.length)return {role:'assistant',content:turn.text||null,tool_calls:turn.calls.map(c=>({type:'function',id:c.id,function:{name:c.name,arguments:JSON.stringify(c.input)}}))};
      return {role:turn.role,content:turn.text};
    })
  };
  const messages:{role:string;content:unknown[]}[]=[];
  for(const turn of turns){
    if(turn.role==='system')continue;
    if(turn.role==='tool'){
      if(messages.at(-1)?.role!=='user')messages.push({role:'user',content:[]});
      messages.at(-1)!.content.push({type:'tool_result',tool_use_id:turn.id,content:turn.text});
    }else{
      const content:unknown[]=turn.text?[{type:'text',text:turn.text}]:[];
      if(turn.role==='assistant')for(const call of turn.calls)content.push({type:'tool_use',...call});
      messages.push({role:turn.role,content});
    }
  }
  return {system:turns.filter(t=>t.role==='system').map(t=>t.text).join('\n'),messages,
    tools:tools.map(({name,description,parameters})=>({name,description,input_schema:parameters}))};
}

export async function decodeModel(response:Response,anthropic:boolean):Promise<Prediction>{
  if(!response.ok||!response.body)throw new Error(`模型 HTTP ${response.status}`);
  let text='',finished=false,buffer='',bytes=0;
  let input:number|undefined,output:number|undefined;
  const parts=new Map<number,{id:string;name:string;args:string;initial?:unknown}>();
  const part=(i:number)=>{
    if(!Number.isInteger(i)||i<0||i>63)throw Error('工具序号无效');
    if(!parts.has(i))parts.set(i,{id:'',name:'',args:''});
    return parts.get(i)!;
  };
  function consume(data:string){
    if(data==='[DONE]'){finished=true;return;}
    const obj=JSON.parse(data);
    if(obj.error||obj.type==='error')throw Error('上游模型返回错误');
    const usage=obj.usage??obj.message?.usage;
    input=usage?.input_tokens??usage?.prompt_tokens??input;
    output=usage?.output_tokens??usage?.completion_tokens??output;
    const reason=obj.delta?.stop_reason??obj.stop_reason??obj.choices?.[0]?.finish_reason;
    if(reason&& !['stop','end_turn','tool_use','tool_calls','stop_sequence'].includes(reason))throw Error('模型输出截断或被拒绝');
    if(reason||obj.type==='message_stop')finished=true;
    if(anthropic){
      for(const [index,block] of (obj.content??[]).entries()){
        if(block.type==='text')text+=block.text;
        if(block.type==='tool_use')Object.assign(part(index),{name:block.name,id:block.id,initial:block.input});
      }
      const block=obj.content_block;
      if(block?.type==='tool_use')Object.assign(part(obj.index),{name:block.name,id:block.id,initial:block.input});
      if(obj.delta?.type==='text_delta')text+=obj.delta.text;
      if(obj.delta?.type==='input_json_delta')part(obj.index).args+=obj.delta.partial_json;
    }else{
      const value=obj.choices?.[0]?.delta??obj.choices?.[0]?.message;
      text+=value?.content??'';
      for(const [index,c] of (value?.tool_calls??[]).entries()){
        const t=part(c.index??index);t.id+=c.id??'';t.name+=c.function?.name??'';t.args+=c.function?.arguments??'';
      }
    }
  }
  const streaming=response.headers.get('content-type')?.includes('text/event-stream');
  const reader=response.body.pipeThrough(new TextDecoderStream()).getReader();
  try{
    for(;;){
      const {value,done}=await reader.read();
      bytes+=value?.length??0;if(bytes>256000)throw Error('模型返回超限');
      buffer+=value??'';
      if(streaming){
        const lines=buffer.split('\n');buffer=done?'':lines.pop()!;
        for(const line of lines)if(line.startsWith('data:'))consume(line.slice(5).trim());
      }
      if(done)break;
    }
    if(!streaming)consume(buffer);
  }catch(e){if(e instanceof SyntaxError)throw Error('模型返回不是有效 JSON');throw e;}
  finally{await reader.cancel().catch(()=>{});}
  if(!finished)throw Error('模型回复中断');
  const calls=[...parts.entries()].sort(([i],[j])=>i-j).map(([,c])=>{
    let args=c.initial;
    if(c.args)try{args=JSON.parse(c.args);}catch{throw Error('工具参数 JSON 不完整');}
    return callSchema.parse({id:c.id,name:c.name,input:args});
  });
  if(calls.length>8||new Set(calls.map(c=>c.id)).size!==calls.length)throw Error('重复调用 ID 或单轮调用过多');
  if(!calls.length&&!text.trim())throw Error('模型没有返回文字或工具调用');
  const usage=typeof input==='number'&&typeof output==='number'&&input>=0&&output>=0?{input,output}:undefined;
  return {text,calls,usage};
}

export class NativeProvider implements ModelProvider {
  readonly model:string;
  private readonly config:RouterConfig;
  constructor(config:RouterConfig){
    this.model=config.model;this.config=config;
    const url=new URL(config.baseUrl);
    if(url.protocol!=='http:'||url.hostname!=='127.0.0.1'||url.username||url.password||config.apiKey)
      throw Error('工具执行只支持无凭据的本机模型');
  }
  async predict(turns:Turn[],tools:ToolSpec[],signal:AbortSignal,maxTokens:number){
    const anthropic=this.model.startsWith('claude-');
    const url=new URL(anthropic?'/v1/messages':'/v1/chat/completions',this.config.baseUrl);
    const headers:Record<string,string>={'content-type':'application/json'};
    if(anthropic){headers['x-api-key']=this.config.apiKey;headers['anthropic-version']='2023-06-01';}
    else if(this.config.apiKey)headers.authorization=`Bearer ${this.config.apiKey}`;
    const response=await fetch(url,{method:'POST',headers,signal,redirect:'error',body:JSON.stringify({
      model:this.model,max_tokens:maxTokens,stream:true,
      ...(!anthropic?{stream_options:{include_usage:true}}:{}),
      temperature:0,chat_template_kwargs:{enable_thinking:false},
      ...wire(turns,tools,anthropic)
    })});
    return decodeModel(response,anthropic);
  }
}
