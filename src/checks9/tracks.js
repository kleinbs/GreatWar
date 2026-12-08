const fs=require('fs'),vm=require('vm');const dir=process.argv[2];const src=fs.readFileSync(dir+'/sim.js','utf8')+fs.readFileSync(dir+'/ai.js','utf8')+'\nthis.Sim=Sim;this.AI=AI;';const c={};vm.createContext(c);vm.runInContext(src,c);
const {Sim,AI}=c;const seed=+process.argv[3];const s=Sim.create(seed);const ais=[AI.create(s,1),AI.create(s,0)];
while(s.time<900&&s.winner===null){for(const a of ais)AI.update(a,1/30);Sim.step(s,1/30);}
const t=s.track;const worn=t.cells.filter(c=>t.w[c]>=Sim.C.TRACK_WEAR).length;console.log(JSON.stringify({seed,cells:t.cells.length,worn}));
