// Pixel-art penalty kick scene. Everything is drawn at 240px wide and scaled up with hard edges.
// Each frame is computed from the time since the kick started, so any moment can be redrawn exactly.
(function(){
const W=240, CX=120, HALF=82, GOAL_H=56, TICKS=25; // TICKS matches the seconds per prompt
// run-up, ball flight, and what happens after, in ms
const KICKS={
 0:  {run:800, fly:1300, name:"WHIFF!",       color:"#ff8a65"},
 10: {run:600, fly:2300, name:"TAP-IN",       color:"#ffffff"},
 30: {run:700, fly:750,  name:"CLEAN FINISH", color:"#ffe27a"},
 60: {run:850, fly:430,  name:"SCREAMER!",    color:"#ffb74d"},
 85: {run:900, fly:850,  name:"WORLDIE!",    color:"#8dffa0"},
 100:{run:1300,fly:1500, name:"FOOTYILLION!", color:"#ffd54a"}
};
const FONT={A:"25755",B:"65656",C:"34443",D:"65556",E:"74647",F:"74644",G:"34553",H:"55755",I:"72227",J:"11152",K:"55655",L:"44447",M:"57755",N:"65555",O:"25552",P:"65644",Q:"25563",R:"65655",S:"34216",T:"72222",U:"55557",V:"55552",X:"55255",Y:"55222",Z:"71247",
 "0":"75557","1":"26227","2":"61247","3":"61216","4":"55711","5":"74616","6":"34757","7":"71222","8":"75757","9":"75716","?":"61202","!":"22202","+":"02720","-":"00700"};

let cv,g,H=150,raf=0,started=0,kickAt=0,pts=null,side=1,results=[],timeLeft=null,impactCb=null,revealAt=0,frozen=false;
const clamp=(v,a=0,b=1)=>v<a?a:v>b?b:v;
const lerp=(a,b,t)=>a+(b-a)*t;
const ease=t=>t*t*(3-2*t);
const rnd=n=>{const x=Math.sin(n*127.1+11.7)*43758.5453;return x-Math.floor(x);};
const rect=(x,y,w,h,c)=>{g.fillStyle=c;g.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h));};
function line(x0,y0,x1,y1,c,t=1){
 const n=Math.max(1,Math.ceil(Math.max(Math.abs(x1-x0),Math.abs(y1-y0))));
 g.fillStyle=c;
 for(let i=0;i<=n;i++)g.fillRect(Math.round(lerp(x0,x1,i/n)-t/2),Math.round(lerp(y0,y1,i/n)-t/2),t,t);
}
function disc(x,y,r,c){g.fillStyle=c;for(let dy=-Math.ceil(r);dy<=r;dy++){const w=Math.floor(Math.sqrt(Math.max(0,r*r-dy*dy))+.35);g.fillRect(Math.round(x)-w,Math.round(y)+dy,w*2+1,1);}}
const WIDE={W:["10001","10001","10101","10101","01010"]};
const glyph=ch=>WIDE[ch]||(FONT[ch]?[...FONT[ch]].map(d=>(+d).toString(2).padStart(3,"0")):null);
const advance=ch=>(WIDE[ch]?6:4);
const measure=(s,scale=1)=>([...s].reduce((n,ch)=>n+advance(ch),0)-1)*scale;
function text(s,x,y,c,scale=1,outline){
 const w=measure(s,scale);
 for(const pass of outline?[outline,null]:[null]){
  let px=Math.round(x-w/2);
  for(const ch of s){
   const gl=glyph(ch);
   if(gl)gl.forEach((row,r)=>[...row].forEach((bit,k)=>{
    if(bit!=="1")return;
    if(pass)rect(px+k*scale-1,y+r*scale-1,scale+2,scale+3,pass);else rect(px+k*scale,y+r*scale,scale,scale,c);
   }));
   px+=advance(ch)*scale;
  }
 }
}

function layout(){
 const extra=Math.max(0,H-150);
 const top=Math.round(46+extra*.42), goalLine=top+GOAL_H;
 const spot=goalLine+26+Math.round(Math.min(40,extra*.3));
 return {top,goalLine,spot};
}

// stick-figure skeleton drawn with chunky limbs, so it can lean, dive and tumble
function figure(x,y,s,rot,p,kit){
 const c=Math.cos(rot),n=Math.sin(rot);
 const at=([a,b])=>[x+(a*c-b*n)*s,y+(a*n+b*c)*s];
 const limb=(pts,col,t)=>{for(let i=1;i<pts.length;i++){const a=at(pts[i-1]),b=at(pts[i]);line(a[0],a[1],b[0],b[1],col,Math.max(1,Math.round(t*s)));}};
 const leg=(hip,knee,foot)=>{
  limb([hip,knee],kit.skin,4);limb([hip,[lerp(hip[0],knee[0],.65),lerp(hip[1],knee[1],.65)]],kit.shorts,6);
  limb([knee,foot],kit.sock,4);limb([foot,[foot[0]+(foot[0]<0?-2:2),foot[1]+1]],kit.boot,4);
 };
 leg([-4,0],p.lk,p.lf);leg([4,0],p.rk,p.rf);
 const arm=(sh,hand)=>{const el=[lerp(sh[0],hand[0],.5),lerp(sh[1],hand[1],.5)];limb([sh,el],kit.sleeve,4);limb([el,hand],kit.skin,3);if(kit.glove)limb([hand,hand],kit.glove,5);};
 arm([-7,-18],p.lh);arm([7,-18],p.rh);
 limb([[-4,-17],[-3,-2]],kit.shirt,6);limb([[0,-18],[0,-2]],kit.shirt,7);limb([[4,-17],[3,-2]],kit.shirt,6);
 limb([[-4,0],[4,0]],kit.shorts,5);
 const h=at([0,-26]);
 disc(h[0],h[1],5*s,kit.skin);
 if(kit.back){disc(h[0],h[1]-s,5*s,kit.hair);}else{disc(h[0],h[1]-2.6*s,3.6*s,kit.hair);rect(h[0]-2*s,h[1],1,1,"#222");rect(h[0]+2*s-1,h[1],1,1,"#222");}
}
const KICKER={skin:"#d9a47c",hair:"#1b1412",shirt:"#f2e33c",sleeve:"#9aa0a8",shorts:"#15161c",sock:"#20222a",boot:"#e8b923",back:true};
const KEEPER={skin:"#e3b08c",hair:"#8a5a32",shirt:"#2957c8",sleeve:"#f2f2f2",shorts:"#15161c",sock:"#20222a",boot:"#e8b923",glove:"#e9eef2"};
const STAND={lk:[-5,11],lf:[-6,22],rk:[5,11],rf:[6,22],lh:[-11,-5],rh:[11,-5]};
const mix=(a,b,t)=>{const o={};for(const k in a)o[k]=[lerp(a[k][0],b[k][0],t),lerp(a[k][1],b[k][1],t)];return o;};

function stadium(t,L,cheer,dim){
 const boards=L.top+GOAL_H-22;
 rect(0,0,W,boards,"#3b4048");
 for(let row=0,y=boards-24;y>-8;row++,y-=9){
  rect(0,y+7,W,2,"#555b64");
  for(let i=0;i<34;i++){
   const k=row*40+i, x=i*7.2+(row%2)*3;
   if(rnd(k)<.28){rect(x,y+2,4,4,"#6c737d");continue;}
   const hop=cheer?Math.max(0,Math.round(Math.sin(t/90+k)*3*cheer)):(Math.sin(t/700+k*3)>.96?1:0);
   const shirt=["#c9ced6","#20242b","#7b8794","#2f4a7a","#8c3b36","#e8e4da"][Math.floor(rnd(k+9)*6)];
   rect(x,y+2-hop,5,6,shirt);rect(x+1,y-2-hop,3,4,["#e3b08c","#a86f4c","#f0c9a8"][Math.floor(rnd(k+5)*3)]);
   if(cheer&&rnd(k+2)<.5){rect(x-1,y-1-hop,1,4,shirt);rect(x+5,y-1-hop,1,4,shirt);}
  }
 }
 rect(0,boards-15,W,15,"#8d939b");
 for(let x=4;x<W;x+=12)rect(x,boards-15,1,15,"#a8aeb6");
 rect(0,boards,W,L.goalLine-boards,"#f4f5f7");
 const shift=cheer?Math.floor(t/120)%2:0;
 for(const x of [32,120,208])text("FOOTYILLION",x,boards+6,shift?"#b4522a":x===120?"#b4522a":"#1f4a8a",2);
 // grass in mown stripes
 for(let y=L.goalLine,i=0;y<H;i++){const h=7+i*3;rect(0,y,W,h,i%2?"#3f8f3a":"#479c3f");y+=h;}
 for(let i=0;i<500;i++)rect(rnd(i)*W,L.goalLine+rnd(i+900)*(H-L.goalLine),1,1,rnd(i+50)<.5?"#358032":"#56ad4a");
 rect(0,L.goalLine,W,1,"#dfeedd");rect(0,L.goalLine+14,W,1,"#bfe0ba");rect(0,L.spot+15,W,1,"#cfe8ca");
 rect(CX-1,L.spot+3,3,2,"#eef6ec");
 // ball boy and camera crane behind the goal
 rect(CX-28,boards-3,8,12,"#d6e23a");rect(CX-26,boards-9,4,6,"#d9a47c");rect(CX-27,boards+9,2,6,"#15161c");rect(CX-22,boards+9,2,6,"#15161c");
 line(W-28,L.goalLine,W-20,boards-12,"#2b2f36");line(W-14,L.goalLine,W-20,boards-12,"#2b2f36");line(W-20,boards-12,W-4,boards-2,"#2b2f36");rect(W-6,boards-4,5,5,"#15161c");
 if(dim)rect(0,0,W,H,"rgba(8,10,30,"+dim+")");
}

// net with a damped bulge where the ball lands
function net(L,hit,age,power){
 const x0=CX-HALF,x1=CX+HALF;
 const amp=hit&&age>0?power*Math.exp(-age/420)*(.55+.45*Math.cos(age/70)):0;
 const at=(x,y)=>{
  if(!amp)return [x,y];
  const d=((x-hit[0])**2+(y-hit[1])**2)/520, k=amp*Math.exp(-d);
  return [x+k*side*.6,y-k*.55];
 };
 const col="rgba(235,240,245,.42)";
 for(let x=x0+6;x<x1;x+=6)for(let y=L.top;y<L.goalLine;y+=7){const a=at(x,y),b=at(x,Math.min(y+7,L.goalLine));line(a[0],a[1],b[0],b[1],col);}
 for(let y=L.top+6;y<L.goalLine;y+=6)for(let x=x0;x<x1;x+=8){const a=at(x,y),b=at(Math.min(x+8,x1),y);line(a[0],a[1],b[0],b[1],col);}
}
function frame(L,shake){
 const x0=CX-HALF,x1=CX+HALF,sy=shake||0;
 rect(x0-3,L.top-3+sy,HALF*2+6,3,"#fff");rect(x0-3,L.top,3,GOAL_H,"#fff");rect(x1,L.top,3,GOAL_H,"#fff");
 rect(x0-3,L.top+sy,HALF*2+6,1,"#b9c2cc");rect(x0-1,L.top,1,GOAL_H,"#b9c2cc");rect(x1,L.top,1,GOAL_H,"#b9c2cc");
}

function ball(x,y,r,spin,gold,t){
 if(gold){
  for(let i=3;i>0;i--)disc(x,y,r+i*2+Math.sin(t/60)*1,"rgba(255,208,60,"+(.12+(3-i)*.07)+")");
  disc(x,y,r+1,"#7a4a00");disc(x,y,r,"#ffc400");disc(x-1,y-1,r*.55,"#ffe55c");rect(x-r*.5,y-r*.6,2,2,"#fffbe0");
  if(Math.floor(t/90)%2){rect(x+r+2,y-r,1,3,"#fff");rect(x+r+1,y-r+1,3,1,"#fff");}
  return;
 }
 disc(x,y,r+1,"#20242b");disc(x,y,r,"#f6f7f9");
 for(let i=0;i<3;i++){const a=spin+i*2.1;rect(x+Math.cos(a)*r*.55-.5,y+Math.sin(a)*r*.55-.5,2,2,"#26345c");}
}

// where the ball is at time f (ms after contact); returns position, size and whether it has crossed the line
function flight(p,f,L){
 const from=[CX,L.spot], u=clamp(f/KICKS[p].fly);
 const corner=CX+side*(HALF-8);
 if(p===10){
  const v=1-(1-u)**1.5, post=CX+side*(HALF-4);
  let x=lerp(from[0],post,clamp(v/.86)), y=lerp(from[1],L.goalLine+1,clamp(v/.86));
  if(v>.86){const w=(v-.86)/.14;x=post-side*w*5;y=L.goalLine+1-w*5;}
  return {x,y:y-Math.abs(Math.sin(v*16))*2.5*(1-v),r:lerp(4,3,v),inside:v>.93,hit:[x,y]};
 }
 if(p===100){
  const bar=[corner,L.top+3], u1=clamp(f/1100);
  if(f<1100){const e=u1<.8?u1*.85:.68+(u1-.8)/.2*.32;
   return {x:lerp(from[0],bar[0],e)-side*Math.sin(e*Math.PI)*30,y:lerp(from[1],bar[1],e)-Math.sin(e*Math.PI)*16,r:lerp(5,3.5,e),inside:false};}
  const d=clamp((f-1100)/220), rest=clamp((f-1320)/500);
  const x=bar[0]-side*(d*9+rest*3), y=d<1?lerp(bar[1],L.goalLine-6,d*d):L.goalLine-6-Math.abs(Math.sin(rest*Math.PI*2))*9*(1-rest);
  return {x,y,r:3.5,inside:f>1180,hit:[x,L.goalLine-14]};
 }
 const tgt=p===30?[corner,L.goalLine-6]:p===60?[CX+side*(HALF-14),L.top+24]:[corner,L.top+7];
 let x=lerp(from[0],tgt[0],u), y=lerp(from[1],tgt[1],u);
 if(p===30)y-=Math.sin(u*Math.PI)*5;
 if(p===60)y-=Math.sin(u*Math.PI)*8;
 if(p===85){x-=side*Math.sin(u*Math.PI)*40;y-=Math.sin(u*Math.PI)*20;}
 if(f>KICKS[p].fly){const d=clamp((f-KICKS[p].fly-(p===85?900:120))/420);y=lerp(tgt[1],L.goalLine-4,d*d);x=tgt[0]-side*d*4;}
 return {x,y,r:lerp(4.5,3,u),inside:u>.9,hit:tgt};
}

function kickerPose(p,t,L){
 const K=KICKS[p], rest=[CX-19,L.spot-12];
 const start=p===10?[CX-25,L.spot-9]:p===100?[CX-62,L.spot-2]:p===30?[CX-38,L.spot-8]:[CX-52,L.spot-5];
 let x=rest[0],y=rest[1],rot=0,pose=STAND;
 if(p===null){return {x:start[0]+8,y:start[1]+(Math.sin(t/420)>0?1:0),rot,pose};}
 if(t<K.run){
  const u=t/K.run, charge=p===100&&u<.38;
  const v=p===100?clamp((u-.38)/.62):u;
  x=lerp(start[0],CX-11,v);y=lerp(start[1],L.spot-13,v)-(charge?0:Math.abs(Math.sin(v*Math.PI*3))*2);
  const s=charge?0:Math.sin(v*Math.PI*(p===10?2:6));
  pose={lk:[-5,11-Math.max(0,s)*5],lf:[-6-s*2,22-Math.max(0,s)*7],rk:[5,11-Math.max(0,-s)*5],rf:[6-s*2,22-Math.max(0,-s)*7],lh:[-12,-6-s*4],rh:[12,-6+s*4]};
  if(v>.8&&p!==10){const b=(v-.8)/.2;pose=mix(pose,{lk:[-4,11],lf:[-4,22],rk:[12,6],rf:[15,8],lh:[-15,-17],rh:[13,-8]},b);}
  return {x,y,rot,pose,charge};
 }
 const a=t-K.run;
 if(p===0){
  // swings at thin air, goes head over heels and lands flat on their back
  const u=clamp(a/750), up=Math.sin(u*Math.PI);
  rot=-ease(clamp(u*1.35))*1.62;
  x=CX-11-u*9;y=lerp(L.spot-13,L.spot+5,u)-up*40;
  const kick={lk:[-9,9],lf:[-15,17],rk:[10,-7],rf:[19,-20],lh:[-17,-24],rh:[17,-24]};
  const flat={lk:[-10,8],lf:[-14,19],rk:[10,8],rf:[14,19],lh:[-19,-20],rh:[19,-20]};
  pose=mix(kick,flat,clamp((u-.6)/.4));
  return {x,y,rot,pose,down:u>=1};
 }
 const u=clamp(a/(p===10?260:200));
 const hard=p>=60;
 const follow=p===10?{lk:[-5,11],lf:[-6,22],rk:[9,8],rf:[13,15],lh:[-12,-7],rh:[12,-7]}
  :{lk:[-5,11],lf:[-7,22],rk:[9,hard?0:5],rf:[14,hard?-8:4],lh:[-16,-18],rh:[14,-10]};
 pose=mix(STAND,follow,u<1?ease(u):1);
 x=CX-11+u*3;y=L.spot-13;
 const after=a-K.fly-200;
 if(after>0&&p>=60){ // celebration
  const jump=Math.abs(Math.sin(after/190));
  pose={lk:[-6,10],lf:[-8,21-jump*4],rk:[6,10],rf:[8,21-jump*4],lh:[-14,-32],rh:[14,-32]};
  y-=jump*(p===100?10:6);
  if(p===100)x-=Math.min(16,after/60);
 }else if(after>0&&p===30){pose=mix(follow,{...STAND,rh:[13,-30]},clamp(after/250));}
 else if(after>0&&p===10){pose=mix(follow,{...STAND,lh:[-9,-25],rh:[9,-25]},clamp(after/350));}
 return {x,y,rot,pose};
}

function keeper(p,t,L){
 const K=p===null?null:KICKS[p], base=L.goalLine-17;
 const ready={lk:[-7,11],lf:[-8,21],rk:[7,11],rf:[8,21],lh:[-15,-12],rh:[15,-12]};
 if(p===null||t<K.run){figure(CX+Math.round(Math.sin(t/330)*4),base+(Math.sin(t/165)>0?1:0),.82,0,ready,KEEPER);return;}
 const a=t-K.run;
 if(p===10){
  const bait=ease(clamp((a-200)/900))*13*side;      // shuffles across, has it covered
  const u=clamp((a-1400)/380), e=ease(u), down=a-1780;
  const x=CX+bait-side*66*e;
  const y=base-Math.sin(u*Math.PI)*16+e*5+(u===0&&a>200?(Math.sin(a/90)>0?1:0):0);
  const kick=down>0&&down<1400?Math.sin(a/70)*6:0;  // legs flailing after the faceplant
  const plant={lk:[-9,9],lf:[-15+kick,17],rk:[9,9],rf:[15+kick,17],lh:[-13,-30],rh:[13,-30]};
  figure(x,y,.82,-side*e*2.15,mix(ready,plant,e),KEEPER);
  if(down>0){
   if(down<400)for(let i=0;i<10;i++)disc(x-side*(12+(i-5)*4*(1+down/300)),L.goalLine-2-rnd(i)*down/45,Math.max(1,3-down/170),"#d8cfae");
   if(down>250)text("OOPS!",x,L.top+10,"#ffe27a",2,"#1b1d22");
  }
  return;
 }
 if(p===0){const hop=a>700?Math.abs(Math.sin(a/110))*3:0;figure(CX,base-hop,.82,0,a>700?{...ready,lh:[-6,-4],rh:[6,-4]}:ready,KEEPER);
  if(a>900&&Math.floor(a/220)%2)text("HA HA",CX+22,L.top+16,"#fff",1,"#1b1d22");return;}
 const dir=side;
 const reach={30:28,60:26,85:32,100:36}[p];
 const dur={30:520,60:380,85:620,100:900}[p];
 const u=ease(clamp((a-100)/dur));
 const high=p>=85?30:p===60?14:-6;
 const land=clamp((a-dur-200)/300);
 const x=CX+dir*reach*u, y=base-(high*Math.sin(u*Math.PI/2))*(1-land)+land*10*u;
 const dive={lk:[-5,12],lf:[-7,22],rk:[5,11],rf:[9,19],lh:[-6,-37],rh:[8,-37]};
 figure(x,y,.82,dir*u*1.42,mix(ready,dive,u),KEEPER);
}

function hud(p,t,L){
 const total=results.reduce((s,r)=>s+r,0);
 const shown=p!==null&&t<revealAt?results.slice(0,-1):results;
 rect(5,4,106,11,"#141c30");text("YOU",15,7,"#fff");
 rect(25,4,28,11,"#d8dbe0");text(String(shown.reduce((s,r)=>s+r,0)),39,7,"#141c30");
 rect(5,15,106,8,"#fff");
 for(let i=0;i<7;i++){const r=shown[i];rect(12+i*14,17,4,4,r===undefined?"#b6bcc5":r===100?"#f0b400":r?"#2fbf4a":"#d23b30");}
 // shot clock: one tick per second; the green ones go out first, leaving red as time expires
 const left=p===null&&timeLeft?timeLeft():1, lit=Math.ceil(left*TICKS-.001);
 rect(W-105,H-13,100,10,"rgba(10,14,20,.6)");
 text("CLOCK",W-92,H-10,"#e8ecef");
 for(let i=0;i<TICKS;i++)rect(W-81+i*3,H-11,2,6,i<lit?"hsl("+Math.round(i/(TICKS-1)*120)+",75%,50%)":"#2b323c");
}

function draw(now){
 const L=layout(), t=frozen?frozen.t:(pts===null?now:now-kickAt), p=pts;
 const K=p===null?null:KICKS[p];
 const a=K?t-K.run:-1;                                   // ms since contact
 const impactAt=p===100?1180:p===0?750:K?K.fly:0;        // ms after contact when it counts
 const since=K?a-impactAt:-1;
 const cheer=since>0?({0:0,10:.25,30:.5,60:.8,85:1,100:1.4}[p]):0;
 const dim=p===100&&a<impactAt?clamp(t/500)*.45:0;
 g.save();
 if(since>0&&since<450&&(p===100||p===85||p===60||p===0)){const m=(1-since/450)*(p===100?4:2);g.translate(Math.round(Math.sin(since/17)*m),Math.round(Math.cos(since/13)*m));}
 stadium(now,L,cheer,dim);
 let b=null;
 if(K&&p!==0&&a>=0)b=flight(p,a,L);
 const power={10:2,30:7,60:14,85:15,100:20};
 const clang=p===100&&a>=1100&&a<1600?Math.round(Math.sin(a/18)*2.5*(1-(a-1100)/500)):0;
 const netHit=b&&p!==10&&since>0;
 const scored=b&&b.inside;
 if(!scored)net(L,netHit?b.hit:null,since,power[p]||0);
 frame(L,clang);
 keeper(p,t,L);
 if(scored){ball(b.x,b.y,b.r,a/60,p===100,now);net(L,b.hit,since,power[p]||0);frame(L,clang);}
 const k=kickerPose(p,t,L);
 rect(k.x-9,L.spot+8,18,3,"rgba(0,0,0,.22)");
 if(k.charge){for(let i=0;i<26;i++){const u=(t/380+rnd(i))%1;rect(k.x-12+rnd(i+3)*24,k.y+22-u*56,1+(i%2),3,i%3?"#ffd54a":"#fff6c2");}}
 // the ball waits on the spot, and in a whiff it rolls just out of reach at the last moment
 if(p===null||a<0){
  const slip=p===0?ease(clamp((t-K.run+170)/170))*15:0;
  ball(CX+slip,L.spot,4.5,slip/4,p===100&&t>K.run*.2,now);
 }else if(p===0){ball(CX+15+Math.min(5,a/200),L.spot,4.5,4+a/300,false,now);}
 figure(k.x,k.y,1,k.rot,k.pose,KICKER);
 if(b&&!b.inside){
  if(p>=60)for(let i=9;i>0;i--){const q=flight(p,Math.max(0,a-i*(p===60?16:30)),L);
   const col=p===100?"rgba(255,206,40,"+(.8-i*.075)+")":p===85?"rgba(140,255,170,"+(.6-i*.06)+")":"rgba(255,255,255,"+(.55-i*.055)+")";
   if(a<=K.fly||p===100)disc(q.x,q.y,Math.max(1,q.r-i*.3),col);
   if(p===100){rect(q.x+(rnd(i+Math.floor(now/70))-.5)*16,q.y+(rnd(i+40+Math.floor(now/70))-.5)*16,2,2,i%2?"#fff":"#ffd54a");}}
  ball(b.x,b.y,b.r,a/(p===10?110:45),p===100,now);
 }
 // contact puff, or a thud when the whiffer lands
 if(K&&p&&a>=0&&a<200)for(let i=0;i<8;i++)rect(CX+Math.cos(i*.8)*a/14,L.spot+Math.sin(i*.8)*a/24,2,2,"#eef6ec");
 if(p===0&&a>=750){
  const d=a-750;
  if(d<500)for(let i=0;i<14;i++)disc(k.x-30+i*5+(i-7)*d/90,L.spot+9-rnd(i)*d/40,Math.max(1,3-d/200),"#d8cfae");
  const hx=k.x-26,hy=k.y-11;
  for(let i=0;i<4;i++){const q=d/180+i*1.57,sx=hx+Math.cos(q)*11,sy=hy+Math.sin(q)*4;rect(sx-1,sy,3,1,"#ffe14d");rect(sx,sy-1,1,3,"#ffe14d");}
 }
 if(p===100&&a>=1100&&a<1700){
  const bx=CX+side*(HALF-8),d=a-1100;
  for(let i=0;i<14;i++){const q=i*.45;line(bx+Math.cos(q)*(4+d/30),L.top+Math.sin(q)*(3+d/30),bx+Math.cos(q)*(8+d/18),L.top+Math.sin(q)*(6+d/18),"rgba(255,232,120,"+(1-d/600)+")");}
  text("CLANG!",bx-side*30,L.top-10,"#fff",1,"#1b1d22");
 }
 if(since>0&&(p===100||p===85)){
  const n=p===100?150:45, cols=p===100?["#ffd54a","#fff3b0","#f0a500","#ffffff"]:["#8dffa0","#fff","#f2e33c","#ff7a59"];
  for(let i=0;i<n;i++){const y=(rnd(i)*H+since*(.035+rnd(i+1)*.05))%H, x=rnd(i+2)*W+Math.sin(since/200+i)*5;
   if(rnd(i)*H<since*.3)rect(x,y,2,Math.floor(since/90+i)%2?1:3,cols[i%4]);}
 }
 if(since>0&&p===100)for(let f=0;f<4;f++){const d=(since+f*430)%1500,fx=30+rnd(f+7)*180,fy=12+rnd(f+17)*(L.top-22);
  if(d<700)for(let i=0;i<16;i++){const q=i*Math.PI/8,r=d/22;rect(fx+Math.cos(q)*r,fy+Math.sin(q)*r+d*d/40000,2,2,["#ffd54a","#fff","#ff9d3b","#ffe98a"][f]);}}
 if(p===100&&since>=0&&since<140)rect(-5,-5,W+10,H+10,"rgba(255,235,150,"+(.75-since/200)+")");
 g.restore();
 hud(p,t,L);
 if(since>0){
  const scale=since<140?4:3, y=p===0?L.top-20:L.top-21;
  if(p===100){const bounce=Math.round(Math.sin(since/130)*2);text(K.name,CX,y+bounce,Math.floor(since/100)%2?"#fff6c2":"#ffc400",3,"#4a2a00");}
  else text(K.name,CX,y,K.color,Math.min(scale,Math.floor((W-6)/(measure(K.name)+1))),"#14161b");
 }
 // pixel-block dissolve from the photos into the pitch
 const intro=(now-started)/650;
 if(!frozen&&intro<1)for(let y=0;y<H;y+=10)for(let x=0;x<W;x+=10)if(rnd(x*31+y)>intro)g.clearRect(x,y,10,10);
 if(impactCb&&since>=0){const cb=impactCb;impactCb=null;cb();}
}

function size(){
 const box=cv.getBoundingClientRect();
 const h=box.width?Math.max(150,Math.round(W*box.height/box.width)):150;
 if(h!==H||cv.width!==W){H=h;cv.width=W;cv.height=H;g.imageSmoothingEnabled=false;}
}
function loop(now){size();draw(now);raf=requestAnimationFrame(loop);}
const still=()=>window.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches;

window.Pitch={
 show(canvas,instant){
  if(raf)return;cv=canvas;g=cv.getContext("2d");H=0;frozen=false;
  started=performance.now()-(instant||still()?1000:0);
  raf=requestAnimationFrame(loop);
 },
 hide(){cancelAnimationFrame(raf);raf=0;pts=null;impactCb=null;},
 // waiting for an answer: scores = points so far, clock = function returning the fraction of time left
 ready(scores,clock){results=scores.slice();timeLeft=clock;pts=null;impactCb=null;},
 kick(points,scores,onImpact){
  results=scores.slice();pts=points;side=scores.length%2?1:-1;
  const K=KICKS[points], impact=K.run+(points===100?1180:points===0?750:K.fly);
  revealAt=impact;impactCb=onImpact;
  kickAt=performance.now()-(still()?impact+600:0);
 },
 // draw one exact moment (used for testing)
 frame(canvas,points,ms,dir=1,left=.7){
  cv=canvas;g=cv.getContext("2d");H=0;size();
  results=points===null?[]:[points];pts=points;side=dir;revealAt=0;timeLeft=()=>left;frozen={t:ms};impactCb=null;
  draw(ms);frozen=false;
 }
};
})();
