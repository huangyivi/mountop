import electron from 'electron';
import { execFileSync,spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const lab=mkdtempSync(join(tmpdir(),'mounttop-offboarding-'));
const output=resolve(process.env.MT_PROOF??'docs/execution/offboarding');
try {
  mkdirSync(output,{recursive:true});
  for(const folder of ['dist-electron','dist-web'])cpSync(folder,join(lab,folder),{recursive:true});
  for(const file of ['offboarding-fixture.cjs','offboarding-window.cjs','offboarding-visual.cjs'])cpSync(join('scripts',file),join(lab,file));
  const bin=join(lab,'fixture-agent');
  writeFileSync(bin,`#!/bin/sh\nexec '${process.execPath}' '${join(lab,'offboarding-fixture.cjs')}' "$@"\n`,{mode:0o700});
  for(const sample of ['sample-worker','sample-owner']){
    const folder=join(lab,sample);mkdirSync(folder);
    const git=(...args)=>execFileSync('git',['-C',folder,...args],{stdio:'ignore',env:{PATH:process.env.PATH,HOME:lab,GIT_CONFIG_NOSYSTEM:'1'}});
    git('init','-q');writeFileSync(join(folder,'tracked.txt'),'committed baseline\n');
    git('add','tracked.txt');git('-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-qm','fixture baseline');
    writeFileSync(join(folder,'tracked.txt'),'uncommitted owner edit\n');
  }
  for(const stage of ['worker','owner','restart','visual','visual-restart']){
    if(stage==='visual'){
      const db=new DatabaseSync(join(lab,'data','mounttop.db'));
      for(const [i,id] of ['full','short','normal','close','none'].entries()){
        const part=i+4;
        const look=JSON.stringify({version:3,detailId:i,hairId:part,topId:part,pantsId:2,hair:part,skin:part%8,fabric:part});
        db.prepare(`INSERT INTO employees (id,name,role,persona,style,system_prompt,appearance_seed,appearance,hired_at) VALUES(?,?,'backend','fixture','fixture','fixture',0,?,?)`).run('vis-'+id,`Fixture ${id[0].toUpperCase()+id.slice(1)}`,look,new Date().toISOString());
      }
      db.close();
    }
    const result=spawnSync(electron,[join(lab,'offboarding-window.cjs'),stage],{stdio:'inherit',timeout:25000,env:{PATH:process.env.PATH,HOME:lab}});
    if(result.status!==0)throw Error(`${stage}: ${result.error??result.status}`);
    cpSync(join(lab,`${stage}.json`),join(output,`${stage}.json`));
  }
  for(const image of ['departure-confirmation','departure-action','departure-result','reopened-archive'])cpSync(join(lab,image+'.png'),join(output,image+'.png'));
  execFileSync('ffmpeg',['-y','-loglevel','error','-f','concat','-safe','0','-i',join(lab,'frames.txt'),'-i',join(lab,'departure-audio.webm'),'-c:v','libx264','-c:a','aac','-pix_fmt','yuv420p','-vf','scale=1000:-2:flags=neighbor','-af','apad','-shortest',join(output,'departure-interaction.mp4')],{stdio:'inherit'});
}finally{
  for(const sub of ['sample-worker','sample-owner'])for(const key of ['leaders','children']){
    let ids=[];try{ids=readFileSync(join(lab,sub,key),'utf8').trim().split('\n').map(Number);}catch{continue;}
    // Only kill a surviving fixture whose command line still identifies this private directory.
    for(const pid of ids){
      const cmd=spawnSync('/bin/ps',['-p',String(pid),'-o','command='],{encoding:'utf8'}).stdout;
      if(cmd?.includes(join(lab,'offboarding-fixture.cjs')))try{process.kill(pid,'SIGKILL');}catch{}
    }
  }
  rmSync(lab,{recursive:true,force:true});
}
