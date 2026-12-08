const fs=require('fs'),vm=require('vm');const dir=process.argv[2];const src=fs.readFileSync(dir+'/sim.js','utf8')+fs.readFileSync(dir+'/ai.js','utf8')+'\nthis.Sim=Sim;this.AI=AI;';const c={};vm.createContext(c);vm.runInContext(src,c);
const {Sim,AI}=c;const seed=+process.argv[3];const s=Sim.create(seed);const ais=[AI.create(s,1),AI.create(s,0)];
let samples=0,hsum=0,onHill=0;
while(s.time<900&&s.winner===null){for(const a of ais)AI.update(a,1/30);Sim.step(s,1/30);
 if(Math.round(s.time*30)%300===0) for(const g of s.guns) if(g.alive&&g.state==='deployed'){samples++;const h=Sim.heightAt(s,g.x,g.y);hsum+=h;if(h>0.2)onHill++;}}
console.log(JSON.stringify({seed,t:s.time|0,winner:s.winner,blue:Sim.strength(s,0),red:Sim.strength(s,1),gunsLost:[0,1].map(sd=>s.guns.filter(g=>!g.alive&&g.side===sd).length),supplyLost:s.stats.lost.map(t=>t.byCause.supply*10),caught:s.stats.lost.map(t=>t.byCause.caught*10),avgGunHeight:(hsum/Math.max(1,samples)).toFixed(2),onHillShare:(onHill/Math.max(1,samples)).toFixed(2)}));
