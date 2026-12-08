const fs=require('fs'),vm=require('vm');const dir=process.argv[2];const src=fs.readFileSync(dir+'/sim.js','utf8')+fs.readFileSync(dir+'/ai.js','utf8')+'\nthis.Sim=Sim;this.AI=AI;';const c={};vm.createContext(c);vm.runInContext(src,c);
const {Sim,AI}=c;const seed=+process.argv[3], mode=process.argv[4]||'aivai';const s=Sim.create(seed);const ais=[AI.create(s,1)];if(mode==='aivai')ais.push(AI.create(s,0));
let dug=false;const arm={dmg:0};
while(s.time<900&&s.winner===null){if(mode==='turtle'&&!dug&&s.time>40){dug=true;s.armies.filter(a=>a.side===0).forEach(a=>Sim.entrench(s,a));}
for(const a of ais)AI.update(a,1/30);Sim.step(s,1/30);}
const ev=s.events.filter(e=>/train|strafing|shot up/.test(e.text));
const count=re=>[0,1].map(side=>ev.filter(e=>e.side===side&&re.test(e.text)).length);
console.log(JSON.stringify({seed,mode,t:s.time|0,winner:s.winner,blue:Sim.strength(s,0),red:Sim.strength(s,1),supplyLostIn:count(/^supply train to the/),back:count(/empty/),armoured:count(/armoured train is coming/),armouredKilled:count(/armoured train has been destroyed/),armouredBack:count(/pulling back/),strafing:count(/strafing/),convoyLost:count(/shot up/)}));
