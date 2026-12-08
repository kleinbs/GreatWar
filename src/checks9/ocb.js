const fs=require('fs'),vm=require('vm');const dir=process.argv[2];const src=fs.readFileSync(dir+'/sim.js','utf8')+fs.readFileSync(dir+'/ai.js','utf8')+'\nthis.Sim=Sim;this.AI=AI;';const c={};vm.createContext(c);vm.runInContext(src,c);
const {Sim,AI}=c;const seed=+process.argv[3];const s=Sim.create(seed);const ais=[AI.create(s,1),AI.create(s,0)];
let openC=0,gunsLost=[0,0];const seen=new Set();
while(s.time<900&&s.winner===null){for(const a of ais)AI.update(a,1/30);Sim.step(s,1/30);
 for(const a of s.armies) if(a.charge&&a.charge.open&&!seen.has(a.charge)){seen.add(a.charge);openC++;}}
gunsLost=[0,1].map(sd=>s.guns.filter(g=>!g.alive&&g.side===sd).length);
console.log(JSON.stringify({seed,t:s.time|0,winner:s.winner,blue:Sim.strength(s,0),red:Sim.strength(s,1),openCharges:openC,gunsLost}));
