// An engineer company wiring a friendly trench in contact: does it keep working and how many does it lose?
const fs=require('fs'),vm=require('vm');const dir=process.argv[2];const src=fs.readFileSync(dir+'/sim.js','utf8')+fs.readFileSync(dir+'/ai.js','utf8')+'\nthis.Sim=Sim;this.AI=AI;';const c={};vm.createContext(c);vm.runInContext(src,c);
const {Sim,AI}=c;const s=Sim.create(3);const ai=AI.create(s,1);
const step=secs=>{for(let i=0;i<secs*30;i++){AI.update(ai,1/30);Sim.step(s,1/30);}};
// march blue at red until dug in in contact
const blue=AI.create(s,0);for(let i=0;i<200*30;i++){AI.update(ai,1/30);AI.update(blue,1/30);Sim.step(s,1/30);}
const dug=s.armies.find(a=>a.alive&&a.side===0&&a.entrenched&&a.near&&a.nearDist<Sim.C.FIRE);
s.points[0]=2000;let eng=s.armies.find(a=>a.alive&&a.side===0&&a.engineer)||Sim.buy(s,0,'engineers');step(5);
console.log('dug',dug&&dug.name,'eng',eng&&eng.name);
const ok=Sim.engineerJob(s,eng,'wire',dug.body[dug.body.length>>1].x,dug.body[dug.body.length>>1].y);console.log('job ok',ok,eng.job&&eng.job.kind);
const d0=eng.dots.length;let t0=s.time,underFire=0,ticks=0;
console.log('target', eng.job.armyId, eng.job.workId, dug.id);const states={};let lastJob=null;while(eng.alive&&eng.job&&s.time-t0<400){step(1);ticks++;if(eng.job)lastJob={p:eng.job.progress,a:eng.job.armyId};if(eng.job)states[eng.job.state]=(states[eng.job.state]||0)+1;if(eng.job&&eng.job.state==='working under fire')underFire++;}
console.log(JSON.stringify(lastJob),JSON.stringify(states), (s.events.filter(e=>/Engineers/.test(e.text)).slice(-3).map(e=>e.text)));console.log(JSON.stringify({t:Math.round(s.time-t0),alive:eng.alive,lost:d0-eng.dots.length,start:d0,underFireSec:underFire,done:!eng.job,wire:dug.wire,dugNear:dug.nearDist|0}));
