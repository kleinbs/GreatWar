const fs=require('fs'),vm=require('vm');const dir=process.argv[2];const src=fs.readFileSync(dir+'/sim.js','utf8')+'\nthis.Sim=Sim;';const c={};vm.createContext(c);vm.runInContext(src,c);
const {Sim}=c;const s=Sim.create(5);const C=Sim.C;
const put=(a,x,y)=>{const dx=x-a.x,dy=y-a.y;a.x=x;a.y=y;a.order=null;a.entering=false;a.trail=(a.trail||[]).map(q=>({x:q.x+dx,y:q.y+dy}));a.dots.forEach(d=>{d.x+=dx;d.y+=dy;});};
s.armies.forEach((a,i)=>put(a,a.side?3150:50,100+i*500));
s.points[1]=2000;const g=Sim.buy(s,1,'gun');
const run=t=>{for(let i=0;i<t*30;i++)Sim.step(s,1/30);};
run(1);g.x=2000;g.y=+(process.argv[3]||1000);g.order=null;Sim.gunDeploy(s,g);run(20);g.laid=60;
const A=s.armies.find(a=>a.side===0);put(A,800,g.y);run(0.1);
const startDots=A.dots.length;
Sim.orderMove(s,A,2000,g.y,false);
const log=[];for(let k=0;k<30;k++){run(2);log.push((s.time|0)+' d'+A.dots.length+' '+A.mode+' gap'+Math.round(Math.hypot(A.x-g.x,A.y-g.y))+' hp'+Math.round(g.hp)+(g.alive?'':' DEAD')+(A.alive?'':' ARMYDEAD')+(A.rout?' ROUT':''));if(!g.alive||!A.alive)break;}
console.log(startDots, log.join('\n'));
