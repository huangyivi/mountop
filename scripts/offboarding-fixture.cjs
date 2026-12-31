const fs=require('node:fs');
const {spawn}=require('node:child_process');
const {join}=require('node:path');
function append(name,text){fs.appendFileSync(join(process.cwd(),name),text+'\n');}
if(process.argv[2]==='child'){
  process.on('SIGTERM',()=>setTimeout(()=>process.exit(0),Number(process.argv[3])));
  append('children',process.pid);
  setInterval(()=>append('writes','child'),50);
}else{
  let prompt='';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data',value=>prompt+=value);
  process.stdin.on('end',()=>{
    const emit=(type,item)=>console.log(JSON.stringify({type,item}));
    const reply=text=>{emit('item.completed',{type:'agent_message',text});emit('turn.completed');};
    if(prompt.includes('Split the user')){
      if(prompt.includes('交接重派')){
        if(!prompt.includes('Unfinished departure handoffs')||!prompt.includes('previousAssignment'))process.exit(8);
        append('handoff','received');
        reply(JSON.stringify({tasks:[{employeeId:'peer',title:'接手',goal:'peer work'}]}));
      }else reply(JSON.stringify({tasks:[{employeeId:'dev',title:'待交接任务',goal:'long work'},{employeeId:'peer',title:'同事任务',goal:'peer work'}]}));
    }else if(prompt.includes('Owner assignment: long work')){
      const delay=prompt.includes('延迟')?550:80;
      process.on('SIGTERM',()=>setTimeout(()=>process.exit(0),delay));
      spawn(process.execPath,[__filename,'child',String(delay)],{stdio:'inherit',env:process.env});
      append('leaders',process.pid);
      setInterval(()=>append('writes','leader'),50);
    }else if(prompt.includes('Owner assignment: peer work')){
      append('peer','ran');reply('peer completed');
    }else reply('## 最终结论\n已收到所有员工的结果。');
  });
}
