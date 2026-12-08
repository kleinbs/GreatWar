const fs=require('fs'),vm=require('vm');const dir=process.argv[2];const src=fs.readFileSync(dir+'/sim.js','utf8')+'\nthis.Sim=Sim;';const c={};vm.createContext(c);vm.runInContext(src,c);
const {Sim}=c;const s=Sim.create(5);
const put=(a,x,y)=>{const dx=x-a.x,dy=y-a.y;a.x=x;a.y=y;a.order=null;a.entering=false;a.trail=(a.trail||[]).map(q=>({x:q.x+dx,y:q.y+dy}));a.dots.forEach(d=>{d.x+=dx;d.y+=dy;});};
s.armies.forEach((a,i)=>put(a,a.side?3150:50,100+i*500));
const run=t=>{for(let i=0;i<t*30;i++)Sim.step(s,1/30);};
const A=s.armies.find(a=>a.side===0),R=s.armies.find(a=>a.side===1);
const rd=+process.argv[3]||150; R.dots.splice(rd); const dug=process.argv[4]==='dug';
put(A,1300,1500);put(R,1700,1500);run(8);
if(dug){Sim.entrench(s,R);run(20);}
const a0=A.dots.length,r0=R.dots.length;
const ok=Sim.charge(s,A,R);const log=[];
for(let k=0;k<20;k++){run(3);log.push((s.time|0)+' A'+A.dots.length+(A.charge?':'+A.charge.phase:'')+' R'+R.dots.length+(R.rout?' ROUT':'')+(R.alive?'':' DEAD'));if(!A.charge)break;}
console.log(ok,a0,r0,'\n'+log.join('\n'));
console.log(s.events.slice(-6).map(e=>(e.t|0)+' '+e.side+' '+e.text).join('\n'));
