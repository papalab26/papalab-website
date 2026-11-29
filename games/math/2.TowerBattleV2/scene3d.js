'use strict';
// 鬥塔大戰 V2 畫面層。
// 模擬仍使用 index.html 的 W、GY、城堡與單位座標；這裡只把那些 2D 座標對應到低面數 3D。
// 動畫只讀 artTick、fireAnim、animFrame、gameFrames、prepFrames。暫停時這些值不進，畫面就停。
let renderer=null,scene=null,camera=null,sun=null;
let toonGradient=null;
let playerCastle=null,cpuCastle=null,prepMesh=null,prepTex=null,prepCtx=null;
let fwPoints=null;
const geos=new Map();
const mats=new Map();
const unitMeshes=new Map();
const clouds=[];
const projPool=[];
const efxPool=[];
const debrisPool=[];
const shadowPool=[];
const fwColor=new THREE.Color();
const S=0.02;
const GROUND_Y=0.12;
const LOOK={
  soldier:{
    player:{cloth:{color:'#6eb892'},helm:{color:'#3e8d68'},dark:{color:'#3f6d58'}},
    cpu:{cloth:{color:'#e09088'},helm:{color:'#c45d58'},dark:{color:'#8d4e4c'}}
  },
  tank:{
    player:{body:{color:'#86b8cd'},trim:{color:'#c5e6ee'},turret:{color:'#70a4bf'}},
    cpu:{body:{color:'#e0a48f'},trim:{color:'#f3cbb6'},turret:{color:'#d18d75'}}
  },
  airplane:{
    player:{body:{color:'#78a9c4'},wing:{color:'#b7d4e2'},dark:{color:'#5d8fab'}},
    cpu:{body:{color:'#d98f78'},wing:{color:'#f0c2b0'},dark:{color:'#b87462'}}
  },
  robot:{
    player:{body:{color:'#9ec6d4'},belly:{color:'#e7f6f6'},limb:{color:'#7da6b8'},head:{color:'#87b4c8'}},
    cpu:{body:{color:'#e2aa96'},belly:{color:'#ffe3d4'},limb:{color:'#c68876'},head:{color:'#d2947e'}}
  }
};

function gbox(w,h,d){const k='b'+w+'_'+h+'_'+d;if(!geos.has(k))geos.set(k,new THREE.BoxGeometry(w,h,d));return geos.get(k);}
function gsphere(r,w,h){const k='s'+r+'_'+w+'_'+h;if(!geos.has(k))geos.set(k,new THREE.SphereGeometry(r,w,h));return geos.get(k);}
function gcyl(rt,rb,h,seg){const k='c'+rt+'_'+rb+'_'+h+'_'+seg;if(!geos.has(k))geos.set(k,new THREE.CylinderGeometry(rt,rb,h,seg));return geos.get(k);}
function gcone(r,h,seg){const k='k'+r+'_'+h+'_'+seg;if(!geos.has(k))geos.set(k,new THREE.ConeGeometry(r,h,seg));return geos.get(k);}
function gcircle(r,seg){const k='o'+r+'_'+seg;if(!geos.has(k))geos.set(k,new THREE.CircleGeometry(r,seg));return geos.get(k);}
function mat(color,opts){
  opts=opts||{};
  const basic=!!opts.basic;
  const em=opts.emissive||'';
  const op=opts.opacity==null?1:opts.opacity;
  const key=[basic?'b':'t',color,em,op].join('|');
  let m=mats.get(key);
  if(m)return m;
  if(basic){
    m=new THREE.MeshBasicMaterial({color:new THREE.Color(em||color),transparent:op<1,opacity:op,depthWrite:op>=1});
  }else{
    m=new THREE.MeshToonMaterial({
      color:new THREE.Color(color),gradientMap:toonGradient,
      emissive:new THREE.Color(em||'#000000'),emissiveIntensity:em?(opts.emissiveIntensity==null?0.4:opts.emissiveIntensity):0,
      transparent:op<1,opacity:op,depthWrite:op>=1
    });
  }
  mats.set(key,m);return m;
}
function part(parent,geometry,color,x,y,z,opts){
  opts=opts||{};
  const m=new THREE.Mesh(geometry,opts.material||mat(color,opts));
  m.position.set(x,y,z);
  if(opts.name)m.name=opts.name;
  if(opts.paint)m.userData.paint=opts.paint;
  if(opts.rx)m.rotation.x=opts.rx;
  if(opts.ry)m.rotation.y=opts.ry;
  if(opts.rz)m.rotation.z=opts.rz;
  if(opts.sx||opts.sy||opts.sz)m.scale.set(opts.sx||1,opts.sy||1,opts.sz||1);
  m.castShadow=opts.cast!==false&&!opts.basic&&!(opts.opacity<1);
  m.receiveShadow=!!opts.receive;
  parent.add(m);
  return m;
}
function pivot(parent,x,y,z,name){
  const g=new THREE.Group();
  g.position.set(x,y,z);
  if(name)g.name=name;
  parent.add(g);
  return g;
}
function eachName(root,name,fn){root.traverse(o=>{if(o.name===name)fn(o);});}
function worldOf(x,y){return {x:(x-W/2)*S,y:(GY-y)*S+GROUND_Y};}
function mobileLayout(){return window.innerWidth<=980;}
function pixelCap(){return Math.min(window.devicePixelRatio||1,mobileLayout()?1.5:1.75);}
let softwareRenderer=false;
function detectSoftwareRenderer(){
  try{
    const probe=document.createElement('canvas');
    const gl=probe.getContext('webgl',{failIfMajorPerformanceCaveat:false});
    if(!gl)return true;
    const dbg=gl.getExtension('WEBGL_debug_renderer_info');
    const name=dbg?String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)):'';
    const lose=gl.getExtension('WEBGL_lose_context');if(lose)lose.loseContext();
    return /swiftshader|llvmpipe|software|softpipe/i.test(name);
  }catch(e){return true;}
}

function makeToon(){
  const c=document.createElement('canvas');c.width=4;c.height=1;
  const g=c.getContext('2d');
  ['#7f8b9a','#b7c3cc','#e7eef1','#ffffff'].forEach((col,i)=>{g.fillStyle=col;g.fillRect(i,0,1,1);});
  const t=new THREE.CanvasTexture(c);
  t.minFilter=THREE.NearestFilter;t.magFilter=THREE.NearestFilter;
  t.colorSpace=THREE.NoColorSpace;
  return t;
}
function makeGrass(){
  const c=document.createElement('canvas');c.width=256;c.height=256;
  const g=c.getContext('2d');
  g.fillStyle='#73c184';g.fillRect(0,0,256,256);
  for(let i=0;i<220;i++){
    g.fillStyle=i%3===0?'#97d7a0':i%3===1?'#5eae70':'#c6e7a4';
    g.fillRect((i*47)%256,(i*91)%256,2,5+(i%5));
  }
  for(let i=0;i<16;i++){
    g.fillStyle='rgba(255,255,255,.12)';
    g.beginPath();g.arc((i*53)%256,(i*37)%256,16+(i%5),0,Math.PI*2);g.fill();
  }
  const t=new THREE.CanvasTexture(c);
  t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(8,6);
  t.colorSpace=THREE.SRGBColorSpace;
  return t;
}
function makeSky(){
  const c=document.createElement('canvas');c.width=2;c.height=256;
  const g=c.getContext('2d');
  const grd=g.createLinearGradient(0,0,0,256);
  grd.addColorStop(0,'#79d0f3');grd.addColorStop(.45,'#d4f3fb');grd.addColorStop(1,'#e7fbe6');
  g.fillStyle=grd;g.fillRect(0,0,2,256);
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;
}

function buildWorld(){
  scene.background=makeSky();
  const grass=new THREE.Mesh(new THREE.PlaneGeometry(56,36),new THREE.MeshToonMaterial({map:makeGrass(),color:'#ffffff',gradientMap:toonGradient}));
  grass.rotation.x=-Math.PI/2;grass.position.set(0,-0.04,-1.2);grass.receiveShadow=true;scene.add(grass);
  const verge=part(scene,gbox(24,.08,3.4),'#8ed39a',0,.02,.55,{cast:false,receive:true});
  verge.receiveShadow=true;
  const path=part(scene,gbox(22,.1,1.7),'#f3e2b8',0,GROUND_Y-.02,.48,{cast:false,receive:true});
  path.receiveShadow=true;
  part(scene,gbox(22,.03,.28),'#f8edd0',0,GROUND_Y+.04,.48,{cast:false});
  for(let i=-8;i<=8;i++)part(scene,gbox(.28,.025,.08),'#e7d7a4',i*1.15,GROUND_Y+.07,.48,{cast:false});
  [[-6.4,-5.6,3.6,'#c5ecd0'],[0.4,-6.4,4.4,'#d7f3dc'],[6.6,-5.5,3.8,'#b5e3c4'],[-2.8,-4.2,2.1,'#e5f8e4'],[3.6,-4.4,2.3,'#cfeeca']].forEach(([x,z,r,col])=>{
    const h=part(scene,gsphere(r,7,5),col,x,r*.22,z,{cast:false,receive:true});
    h.scale.y=.42;h.receiveShadow=true;
  });
  [[-7.4,-3.1,1.05],[-4.2,-4.3,.85],[-1.1,-3.3,1.2],[2.2,-4.6,.95],[5.2,-3.2,1.15],[8.1,-4.1,1],[ -8.6,-6.1,1.35],[7.4,-6.3,1.25],[0.2,-3.5,.7]].forEach(([x,z,s])=>{
    const t=new THREE.Group();t.position.set(x,GROUND_Y,z);t.scale.setScalar(s);
    part(t,gcyl(.09,.12,.55,5),'#c4a06a',0,.28,0);
    part(t,gcone(.48,.95,6),'#5eae72',0,.95,0);
    part(t,gcone(.32,.55,6),'#8ed39a',.05,1.25,.02,{cast:false});
    scene.add(t);
  });
  for(let i=0;i<16;i++){
    const x=-7.2+i*0.96, z=i%2?1.35:-0.35, kind=i%3;
    const f=new THREE.Group();f.position.set(x,GROUND_Y,z);
    part(f,gbox(.035,.2,.035),'#6eaa62',0,.1,0,{cast:false});
    part(f,gsphere(.09,5,4),kind===0?'#ffe08a':kind===1?'#ffb7c8':'#ffffff',0,.24,0,{basic:true,cast:false});
    scene.add(f);
  }
  [[-5.2,5.7,-6,1.15],[1.4,6.3,-7,.9],[6.4,5.4,-5.5,1.25],[-2.2,4.6,-4,.7],[4.2,4.8,-3.6,.62]].forEach(([x,y,z,s])=>{
    const g=new THREE.Group();g.position.set(x,y,z);g.userData.baseX=x;g.scale.setScalar(s);
    [[0,0,0,.62],[.85,.12,.05,.46],[-.8,.08,-.04,.42],[.3,.32,.1,.34]].forEach(([px,py,pz,r])=>{
      part(g,gsphere(r,6,5),'#ffffff',px,py,pz,{basic:true,cast:false});
    });
    scene.add(g);clouds.push(g);
  });
  const sunBall=part(scene,gsphere(1.05,10,8),'#ffe38a',6.3,6.5,-6.2,{basic:true,cast:false,name:'sunBall'});
  part(scene,gsphere(1.7,10,8),'#fff4c4',6.3,6.5,-6.2,{basic:true,opacity:.28,cast:false});
  sunBall.userData.pulse=1;
}

function buildCastle(side){
  const isP=side==='player';
  const wall=isP?'#7eb6e0':'#f0a89c';
  const light=isP?'#e7f5ff':'#ffe4d8';
  const roof=isP?'#4f8ec0':'#e07070';
  const dark=isP?'#3d74a4':'#c45a58';
  const flagC=isP?'#2f92e0':'#ef5d56';
  const g=new THREE.Group();
  g.scale.setScalar(S);
  const edge=isP?P_CX:C_CX;
  const base=worldOf(edge,GY);
  g.position.set(base.x,base.y,0);
  part(g,gbox(100,10,70),'#d7c39a',44,5,-24,{receive:true});
  part(g,gcyl(20,21,236,7),wall,16,118,-18);
  part(g,gcyl(20,21,214,7),wall,72,107,-18);
  part(g,gcone(26,42,7),roof,16,250,-18,{cast:false});
  part(g,gcone(26,40,7),roof,72,230,-18,{cast:false});
  part(g,gsphere(5,6,5),light,16,274,-18,{basic:true,cast:false});
  part(g,gsphere(5,6,5),light,72,254,-18,{basic:true,cast:false});
  part(g,gbox(52,188,46),light,44,96,-24,{receive:true});
  part(g,gbox(56,10,50),isP?'#f4fbfe':'#fff1e8',44,176,-24,{cast:false});
  for(let i=0;i<5;i++)part(g,gbox(10,22,18),roof,14+i*15,202,-8);
  const door=part(g,gbox(22,40,8),'#8d5a38',44,28,2,{cast:false});
  part(g,gcyl(11,11,8,8),'#6d4a34',44,48,2,{rx:Math.PI/2,cast:false});
  part(g,gsphere(2,5,4),'#f0cc6a',52,30,6,{basic:true,cast:false});
  for(let r=0;r<3;r++)for(let c=0;c<2;c++){
    const wx0=28+c*32, wy0=78+r*42;
    part(g,gbox(12,18,4),'#fff1b4',wx0,wy0,2,{basic:true,cast:false,emissive:'#ffe08a',emissiveIntensity:.7});
    part(g,gbox(1.4,18,5),dark,wx0,wy0,3,{cast:false});
    part(g,gbox(12,1.4,5),dark,wx0,wy0,3,{cast:false});
  }
  part(g,gbox(2,8,2),'#9aa8ae',isP?78:10,214,-6,{cast:false});
  const cloth=part(g,new THREE.PlaneGeometry(26,14),flagC,isP?92:-4,220,-6,{basic:true,cast:false,name:'flag'});
  cloth.position.x=isP?92: -6;
  if(!isP)cloth.scale.x=-1;
  const cracks=[[20,150],[58,120],[34,70]];
  cracks.forEach(([x,y],i)=>{
    const c=part(g,gbox(2,28,2),'#6a3d32',x,y,4,{cast:false,name:'crack'});
    c.rotation.z=i%2?0.4:-0.35;
  });
  [[24,70,.25],[64,90,.25],[18,130,.5],[70,150,.5],[44,190,.75],[40,40,.75]].forEach(([x,y,min],i)=>{
    const f=part(g,gcone(7,20,6),'#ff8a3a',x,y,8,{basic:true,cast:false,name:'flame'});
    f.userData.i=i;f.userData.min=min;f.visible=false;
  });
  const washMat=new THREE.MeshBasicMaterial({color:0xff4428,transparent:true,opacity:0,depthWrite:false});
  const wash=new THREE.Mesh(gbox(96,230,6),washMat);
  wash.name='wash';wash.position.set(44,115,6);wash.castShadow=false;g.add(wash);
  g.userData.side=side;
  return g;
}

function addHP(parent,x,y,z,w){
  const g=pivot(parent,x,y,z,'hp');g.visible=false;
  part(g,gbox(w,5,2),'#2c383c',0,0,0,{cast:false,name:'hpBg'});
  const fill=part(g,gbox(w,3.4,2.4),'#4caf50',0,0,.4,{cast:false,name:'hpFill'});
  fill.userData.w=w;
  return g;
}
function buildSoldier(){
  const root=new THREE.Group();root.scale.setScalar(S);
  const tilt=pivot(root,0,0,0,'tilt');
  const foot=-14;
  const hipL=pivot(tilt,-1,foot+20,6,'hipL');
  const hipR=pivot(tilt,1,foot+20,-6,'hipR');
  part(hipL,gbox(7,15,7),'#4e6672',0,-8,0);
  part(hipL,gbox(9,5,9),'#3c5560',1.5,-16,1);
  part(hipR,gbox(7,15,7),'#4e6672',0,-8,0);
  part(hipR,gbox(9,5,9),'#3c5560',1.5,-16,1);
  part(tilt,gbox(18,16,14),'#6eb892',0,foot+32,0,{paint:'cloth'});
  part(tilt,gbox(14,4,15),'#f4deb4',0,foot+24,1,{cast:false});
  part(tilt,gsphere(8.2,8,6),'#f6d3b0',0,foot+48,0);
  part(tilt,gsphere(9,8,6),'#3e8d68',0,foot+54,-1,{paint:'helm'});
  part(tilt,gbox(22,3.2,16),'#3e8d68',2,foot+47,0,{paint:'helm'});
  part(tilt,gsphere(1.5,6,5),'#24343c',2.4,foot+49,5,{basic:true,cast:false});
  part(tilt,gsphere(1.15,6,5),'#24343c',2.2,foot+49,-2.5,{basic:true,cast:false});
  part(tilt,gsphere(1.7,5,4),'#f3b7a6',1,foot+45,6.2,{basic:true,cast:false});
  const armL=pivot(tilt,0,foot+38,9,'armL');
  const armR=pivot(tilt,0,foot+38,-9,'armR');
  part(armL,gbox(6,13,6),'#6eb892',0,-5,0,{paint:'cloth'});
  part(armL,gsphere(3,6,5),'#f6d3b0',0,-12,0,{cast:false});
  part(armR,gbox(6,13,6),'#6eb892',0,-5,0,{paint:'cloth'});
  part(armR,gsphere(3,6,5),'#f6d3b0',0,-12,0,{cast:false});
  part(armL,gbox(18,3.2,3.2),'#657e88',9,-11,0,{cast:false});
  part(armL,gbox(4,5,4),'#556872',18,-11,0,{cast:false});
  const flash=part(armL,gcone(5,12,6),'#ffe9a0',26,-11,0,{basic:true,cast:false,name:'flash'});
  flash.rotation.z=-Math.PI/2;flash.visible=false;
  addHP(tilt,0,foot+66,0,36);
  return root;
}
function buildTank(){
  const root=new THREE.Group();root.scale.setScalar(S);
  const tilt=pivot(root,0,0,0,'tilt');
  const foot=-23;
  part(tilt,gbox(58,14,12),'#3e555c',0,foot+8,14);
  part(tilt,gbox(58,14,12),'#3e555c',0,foot+8,-14);
  for(const side of [14,-14]){
    for(let i=0;i<5;i++){
      const spin=pivot(tilt,-22+i*11,foot+8,side,'wheel');
      const w=part(spin,gcyl(4.6,4.6,7,8),'#d5e4e2',0,0,0,{cast:false});
      w.rotation.x=Math.PI/2;
      part(spin,gbox(8,1.3,1.3),'#5c7680',0,0,0,{cast:false});
    }
    for(let i=0;i<6;i++){
      const tr=part(tilt,gbox(5,2.2,8),'#e7f0ea',0,foot+16,side+Math.sign(side),{cast:false,name:'tread'});
      tr.userData.base=i;tr.userData.y=foot+16;tr.userData.z=side+Math.sign(side)*1.2;
    }
  }
  part(tilt,gbox(50,15,28),'#86b8cd',0,foot+20,0,{paint:'body'});
  part(tilt,gbox(34,4,30),'#c5e6ee',-2,foot+29,0,{paint:'trim',cast:false});
  part(tilt,gbox(26,13,22),'#70a4bf',-4,foot+34,0,{paint:'turret'});
  part(tilt,gbox(9,4,9),'#e8f2dd',-10,foot+42,7,{cast:false});
  const barrel=pivot(tilt,10,foot+34,0,'barrel');
  part(barrel,gbox(28,5.2,5.2),'#718d97',13,0,0);
  part(barrel,gbox(7,8,8),'#506c78',28,0,0);
  const flash=part(barrel,gcone(7,16,7),'#ffe7a8',40,0,0,{basic:true,cast:false,name:'flash'});
  flash.rotation.z=-Math.PI/2;flash.visible=false;
  const dust=part(tilt,gsphere(4.5,6,5),'#d5e0da',-34,foot+8,0,{opacity:.35,cast:false,name:'dust'});
  dust.userData.y=foot+8;
  addHP(tilt,0,foot+52,0,58);
  return root;
}
function buildPlane(){
  const root=new THREE.Group();root.scale.setScalar(S);
  const tilt=pivot(root,0,0,0,'tilt');
  const body=part(tilt,gsphere(12,8,6),'#78a9c4',0,0,0,{paint:'body'});
  body.scale.set(2.15,.8,.8);
  part(tilt,gbox(16,3,58),'#b7d4e2',-4,1,0,{paint:'wing'});
  part(tilt,gbox(12,2.4,24),'#b7d4e2',-24,1,0,{paint:'wing'});
  part(tilt,gbox(2.4,14,8),'#5d8fab',-26,8,0,{paint:'dark'});
  part(tilt,gsphere(5.5,6,5),'#f0d7ad',24,1,0,{cast:false});
  part(tilt,gsphere(6.5,7,6),'#e7f7f8',8,6,0,{cast:false});
  part(tilt,gsphere(2.4,6,5),'#f4d4af',11,7,4,{cast:false});
  part(tilt,gsphere(1,5,4),'#355466',12.2,7.6,5.4,{basic:true,cast:false});
  const prop=pivot(tilt,28,1,0,'prop');
  part(prop,gbox(1.6,30,3.2),'#fff6e4',0,0,0,{cast:false});
  part(prop,gbox(1.6,3.2,30),'#fff6e4',0,0,0,{cast:false});
  part(prop,gsphere(2.6,6,5),'#5e7c89',0,0,0,{cast:false});
  const bayL=part(tilt,gbox(8,1.4,7),'#5d7480',-2,-9,4,{cast:false,name:'bay'});
  const bayR=part(tilt,gbox(8,1.4,7),'#5d7480',-2,-9,-4,{cast:false,name:'bay'});
  bayL.userData.sign=1;bayR.userData.sign=-1;
  const drop=part(tilt,gsphere(3.4,6,5),'#2c3338',-2,-16,0,{cast:false,name:'drop'});
  drop.scale.set(.8,1.25,.8);drop.visible=false;
  part(drop,gbox(1.2,5,1.2),'#ffb15a',1.2,4,0,{basic:true,cast:false});
  addHP(tilt,0,18,0,44);
  return root;
}
function buildRobot(){
  const root=new THREE.Group();root.scale.setScalar(S);
  const tilt=pivot(root,0,0,0,'tilt');
  const foot=-25;
  const hipL=pivot(tilt,-1,foot+18,7,'hipL');
  const hipR=pivot(tilt,1,foot+18,-7,'hipR');
  part(hipL,gbox(8,16,8),'#7f98a0',0,-8,0);
  part(hipL,gbox(12,5,11),'#5d7c86',2,-16,0);
  part(hipR,gbox(8,16,8),'#7f98a0',0,-8,0);
  part(hipR,gbox(12,5,11),'#5d7c86',2,-16,0);
  part(tilt,gbox(28,22,18),'#9ec6d4',0,foot+34,0,{paint:'body'});
  part(tilt,gbox(16,12,19),'#e7f6f6',0,foot+32,1,{paint:'belly',cast:false});
  part(tilt,gsphere(3.4,8,6),'#d8fbff',0,foot+32,10,{basic:true,cast:false,name:'core'});
  const armL=pivot(tilt,-2,foot+42,13,'armL');
  const armR=pivot(tilt,2,foot+40,-13,'armR');
  part(armL,gbox(7,16,7),'#7da6b8',0,-7,0,{paint:'limb'});
  part(armL,gsphere(4,6,5),'#637f8b',0,-16,0,{cast:false});
  part(armR,gbox(8,9,8),'#7da6b8',0,-2,0,{paint:'limb'});
  const barrel=pivot(armR,6,-2,0,'barrel');
  part(barrel,gbox(16,4.2,4.2),'#627f8a',7,0,0,{cast:false});
  const flash=part(barrel,gsphere(4.2,6,5),'#fff6c8',16,0,0,{basic:true,cast:false,name:'flash'});
  flash.visible=false;
  part(tilt,gbox(22,15,16),'#87b4c8',0,foot+52,0,{paint:'head'});
  part(tilt,gbox(16,6,17),'#3e5560',0,foot+53,1,{cast:false});
  part(tilt,gbox(3.4,3.4,1.2),'#e9fff4',-3.4,foot+53,9,{basic:true,cast:false,name:'eye'});
  part(tilt,gbox(3.4,3.4,1.2),'#e9fff4',3.4,foot+53,9,{basic:true,cast:false,name:'eye'});
  part(tilt,gbox(1.5,12,1.5),'#7e9695',0,foot+66,0,{cast:false});
  part(tilt,gsphere(2.5,6,5),'#f0d78a',0,foot+74,0,{basic:true,cast:false,name:'bulb'});
  addHP(tilt,0,foot+82,0,40);
  return root;
}

const builders={soldier:buildSoldier,tank:buildTank,airplane:buildPlane,robot:buildRobot};
let protos=null;
function createUnitMesh(u){
  const mesh=protos[u.type].clone(true);
  const map=LOOK[u.type][u.side];
  mesh.traverse(o=>{
    if(o.userData&&o.userData.paint&&map[o.userData.paint])o.material=mat(map[o.userData.paint].color,map[o.userData.paint]);
  });
  const core=mesh.getObjectByName('core');
  if(core)core.material=mat(u.side==='player'?'#d8fbff':'#ffe1c4',{basic:true});
  scene.add(mesh);
  return mesh;
}
function poseHP(mesh,u){
  const hp=mesh.getObjectByName('hp');
  if(!hp)return;
  if(u.hp<u.mhp&&u.state!=='die'){
    hp.visible=true;
    const ratio=Math.max(0,u.hp/u.mhp);
    const fill=mesh.getObjectByName('hpFill');
    fill.scale.x=Math.max(.04,ratio);
    fill.position.x=-(1-ratio)*fill.userData.w/2;
    fill.material=mat(ratio>.5?'#4caf50':ratio>.25?'#ffc107':'#f44336');
  }else hp.visible=false;
}
function poseSoldier(mesh,u,t,recoil){
  const tilt=mesh.getObjectByName('tilt');
  const dying=u.state==='die';
  const step=u.state==='walk'?Math.sin(t*.24):0;
  tilt.position.y=dying?-6:Math.abs(step)*1.8;
  tilt.rotation.z=dying?(u.side==='player'?-1:1)*Math.min(1,(u.animFrame||0)/6)*1.2:0;
  mesh.getObjectByName('hipL').rotation.z=step*.65;
  mesh.getObjectByName('hipR').rotation.z=-step*.65;
  mesh.getObjectByName('armL').rotation.z=-step*.5-recoil*.4;
  mesh.getObjectByName('armR').rotation.z=step*.45;
  const flash=mesh.getObjectByName('flash');
  flash.visible=recoil>.45&&!dying;
  flash.scale.setScalar(.65+recoil*.7);
}
function poseTank(mesh,u,t,recoil){
  const tilt=mesh.getObjectByName('tilt');
  const walk=u.state==='walk';
  tilt.position.y=walk?Math.sin(t*.5)*1.25:0;
  eachName(mesh,'wheel',o=>{o.rotation.z=walk?t*.32:0;});
  eachName(mesh,'tread',o=>{
    const span=52,shift=walk?t*1.8:0;
    o.position.set(((o.userData.base*9+shift)%span)-span/2,o.userData.y,o.userData.z);
  });
  const barrel=mesh.getObjectByName('barrel');
  barrel.position.x=10-recoil*9;
  const flash=mesh.getObjectByName('flash');
  flash.visible=recoil>.45;
  flash.scale.setScalar(.7+recoil);
  const dust=mesh.getObjectByName('dust');
  dust.visible=walk;
  const ph=t%18;
  dust.position.set(-36-ph,dust.userData.y,0);
  dust.scale.setScalar(.5+ph/12);
}
function posePlane(mesh,u,t,recoil){
  const tilt=mesh.getObjectByName('tilt');
  tilt.position.y=Math.sin(t*.085)*3.2;
  tilt.rotation.z=Math.sin(t*.065)*.12;
  mesh.getObjectByName('prop').rotation.x=t*.62;
  const fire=recoil;
  eachName(mesh,'bay',o=>{o.rotation.z=o.userData.sign*(fire>0?.9:0);});
  const drop=mesh.getObjectByName('drop');
  drop.visible=fire>0;
  drop.position.y=-14-(1-fire)*18;
}
function poseRobot(mesh,u,t,recoil){
  const tilt=mesh.getObjectByName('tilt');
  const step=u.state==='walk'?Math.sin(t*.16):Math.sin(t*.04)*.12;
  tilt.position.y=u.state==='walk'?Math.abs(step)*2.2:Math.sin(t*.035)*.5;
  mesh.getObjectByName('hipL').rotation.z=step*.75;
  mesh.getObjectByName('hipR').rotation.z=-step*.75;
  mesh.getObjectByName('armL').rotation.z=-step*.55;
  const barrel=mesh.getObjectByName('barrel');
  barrel.position.x=6-recoil*7;
  const flash=mesh.getObjectByName('flash');
  flash.visible=recoil>.4;
  flash.scale.setScalar(.55+recoil*.9);
  const blink=t%160<6;
  eachName(mesh,'eye',o=>{o.scale.y=blink?.2:1;});
  mesh.getObjectByName('core').scale.setScalar(.82+.2*Math.sin(t*.09));
  const bulb=mesh.getObjectByName('bulb');
  bulb.material=mat(Math.sin(t*.08)>0?'#ffe28a':'#cfe6d8',{basic:true});
  bulb.scale.setScalar(.9+.15*Math.sin(t*.08));
}
function poseUnit(mesh,u){
  const t=(u.artTick||0)+(u.id||0)*5;
  const recoil=(u.fireAnim||0)/12;
  const p=worldOf(u.x+u.sz/2,u.y+u.sz/2);
  const vis=u.fly?1.4:1.55;
  mesh.scale.setScalar(S*vis);
  mesh.position.set(p.x,p.y+(u.fly?0:(u.sz/2)*S*(vis-1)),.4+(u.id%4)*.04);
  mesh.rotation.set(0,u.side==='player'?0:Math.PI,0);
  const tilt=mesh.getObjectByName('tilt');
  tilt.position.set(0,0,0);tilt.rotation.set(0,0,0);
  if(u.type==='soldier')poseSoldier(mesh,u,t,recoil);
  else if(u.type==='tank')poseTank(mesh,u,t,recoil);
  else if(u.type==='airplane')posePlane(mesh,u,t,recoil);
  else if(u.type==='robot')poseRobot(mesh,u,t,recoil);
  poseHP(mesh,u);
}
function syncUnits(){
  const alive=new Set();
  let created=0;
  for(const u of units){
    alive.add(u.id);
    let mesh=unitMeshes.get(u.id);
    // init() resets uid, so an id can come back as a different unit.
    if(!mesh||mesh.userData.kind!==u.type||mesh.userData.side!==u.side){
      if(created>=10){if(mesh){scene.remove(mesh);unitMeshes.delete(u.id);}continue;}
      if(mesh)scene.remove(mesh);
      mesh=createUnitMesh(u);
      mesh.userData.kind=u.type;mesh.userData.side=u.side;
      unitMeshes.set(u.id,mesh);
      created++;
    }
    poseUnit(mesh,u);
  }
  for(const [id,mesh] of unitMeshes){
    if(!alive.has(id)){scene.remove(mesh);unitMeshes.delete(id);}
  }
}
function syncShadows(){
  while(shadowPool.length<units.length){
    const m=new THREE.Mesh(gcircle(1,8),mat('#5c8f68',{basic:true,opacity:.24}));
    m.rotation.x=-Math.PI/2;m.castShadow=false;scene.add(m);shadowPool.push(m);
  }
  for(let i=0;i<shadowPool.length;i++){
    const m=shadowPool[i];
    if(i>=units.length||units[i].state==='die'){m.visible=false;continue;}
    const u=units[i];
    const p=worldOf(u.x+u.sz/2,GY);
    m.visible=true;
    m.position.set(p.x,GROUND_Y+.02,.4+(u.id%4)*.04);
    const rad=u.sz*(u.fly?.42:.5)*S;
    m.scale.set(rad,rad,rad);
  }
}
function syncCastles(){
  poseCastle(playerCastle,pHP);
  poseCastle(cpuCastle,cHP);
  const tick=gameFrames+prepFrames;
  for(const castle of [playerCastle,cpuCastle]){
    const flag=castle.getObjectByName('flag');
    flag.rotation.y=Math.sin(tick*.055)*.4;
    flag.rotation.z=Math.sin(tick*.04)*.08;
  }
}
function poseCastle(castle,hp){
  const side=castle.userData.side;
  const maxHP=levelCastleHP(side);
  const dmg=1-Math.max(0,hp)/maxHP;
  eachName(castle,'crack',o=>{o.visible=hp<maxHP*.75;});
  eachName(castle,'flame',o=>{
    o.visible=hp<maxHP*.75&&dmg>=o.userData.min;
    const ph=gameFrames*.08+o.userData.i*1.4;
    const sx=.75+.25*Math.sin(ph);
    o.scale.set(sx*(.8+dmg),( .7+.3*Math.sin(ph+1))*(1+dmg*.7),sx);
  });
  const wash=castle.getObjectByName('wash');
  wash.material.opacity=dmg>.4?Math.min(.24,dmg*.22):0;
}
function makeProj(){
  const g=new THREE.Group();g.scale.setScalar(S);
  const bullet=pivot(g,0,0,0,'bullet');
  part(bullet,gsphere(3.2,6,5),'#ffd54f',0,0,0,{basic:true,cast:false});
  part(bullet,gbox(12,1.6,1.6),'#ffb300',-8,0,0,{basic:true,opacity:.75,cast:false});
  const cannon=pivot(g,0,0,0,'cannon');
  part(cannon,gsphere(7,7,6),'#2a2a2a',0,0,0,{cast:false});
  part(cannon,gsphere(3,6,5),'#6a6a6a',-2,2,2,{cast:false});
  const bomb=pivot(g,0,0,0,'bomb');
  const egg=part(bomb,gsphere(7,7,6),'#242424',0,0,0,{cast:false});egg.scale.set(.78,1.15,.78);
  part(bomb,gbox(1.6,7,1.6),'#ff9800',2,9,0,{basic:true,cast:false});
  const missile=pivot(g,0,0,0,'missile');
  part(missile,gbox(18,5,5),'#ffb300',0,0,0,{cast:false});
  const nose=part(missile,gcone(4,9,6),'#ff5722',13,0,0,{basic:true,cast:false});nose.rotation.z=-Math.PI/2;
  part(missile,gbox(12,2,2),'#ffe082',-14,0,0,{basic:true,opacity:.8,cast:false});
  scene.add(g);return g;
}
function syncProjectiles(){
  const want=Math.min(projs.length, projPool.length+8);
  while(projPool.length<want)projPool.push(makeProj());
  for(let i=0;i<projPool.length;i++){
    const g=projPool[i];
    if(i>=projs.length){g.visible=false;continue;}
    const p=projs[i];
    const w=worldOf(p.x,p.y);
    g.visible=true;g.position.set(w.x,w.y,.5);
    g.rotation.z=Math.atan2(-(p.vy||0),p.vx||.0001);
    for(const n of ['bullet','cannon','bomb','missile'])g.getObjectByName(n).visible=n===p.type;
  }
}
function makeEffect(){
  const g=new THREE.Group();
  const laser=pivot(g,0,0,0,'laser');
  const glow=part(laser,gbox(1,8,8),'#7ef0ff',0,0,0,{basic:true,opacity:.5,cast:false,name:'glow'});
  const core=part(laser,gbox(1,2.2,2.2),'#ffffff',0,0,0,{basic:true,opacity:1,cast:false,name:'core'});
  glow.material=new THREE.MeshBasicMaterial({color:0x7ef0ff,transparent:true,opacity:.5,depthWrite:false});
  core.material=new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:1,depthWrite:false});
  const boom=pivot(g,0,0,0,'boom');
  const outer=part(boom,gsphere(1,7,6),'#ff6400',0,0,0,{basic:true,cast:false,name:'outer'});
  const inner=part(boom,gsphere(.5,7,6),'#ffdc32',0,0,0,{basic:true,cast:false,name:'inner'});
  outer.material=new THREE.MeshBasicMaterial({color:0xff6400,transparent:true,opacity:.5,depthWrite:false,blending:THREE.AdditiveBlending});
  inner.material=new THREE.MeshBasicMaterial({color:0xffdc32,transparent:true,opacity:.9,depthWrite:false,blending:THREE.AdditiveBlending});
  for(let i=0;i<6;i++){
    const s=part(boom,gbox(.9,.12,.12),'#ffb400',0,0,0,{basic:true,cast:false,name:'spark'});
    s.material=new THREE.MeshBasicMaterial({color:0xffb400,transparent:true,opacity:1,depthWrite:false,blending:THREE.AdditiveBlending});
    s.userData.i=i;
  }
  scene.add(g);return g;
}
function syncEffects(){
  const want=Math.min(efx.length, efxPool.length+8, 24);
  while(efxPool.length<want)efxPool.push(makeEffect());
  for(let i=0;i<efxPool.length;i++){
    const g=efxPool[i];
    if(i>=efx.length){g.visible=false;continue;}
    const e=efx[i];
    g.visible=true;
    const laser=g.getObjectByName('laser'),boom=g.getObjectByName('boom');
    laser.visible=e.k==='laser';boom.visible=e.k==='boom';
    const a=e.life/e.max;
    if(e.k==='laser'){
      const A=worldOf(e.x1,e.y1),B=worldOf(e.x2,e.y2);
      const dx=B.x-A.x,dy=B.y-A.y,len=Math.hypot(dx,dy)||.001;
      laser.position.set((A.x+B.x)/2,(A.y+B.y)/2,.55);
      laser.rotation.z=Math.atan2(dy,dx);
      laser.scale.set(len,S,S);
      laser.getObjectByName('glow').material.opacity=a*.55;
      laser.getObjectByName('core').material.opacity=a;
    }else{
      const p=worldOf(e.x,e.y);
      const t=1-a;
      boom.position.set(p.x,p.y,.5);
      boom.scale.setScalar(Math.max(.01,e.r*t*S));
      boom.getObjectByName('outer').material.opacity=a*.5;
      boom.getObjectByName('inner').material.opacity=a*.95;
      eachName(boom,'spark',s=>{
        const ang=(s.userData.i/6)*Math.PI*2+t*3;
        const rad=.35+t*.55;
        s.position.set(Math.cos(ang)*rad,Math.sin(ang)*rad,0);
        s.rotation.z=ang;
        s.material.opacity=a;
      });
    }
  }
}
function makeDebris(){
  const g=new THREE.Group();
  const smoke=part(g,gsphere(1,6,5),'#c8c8c8',0,0,0,{basic:true,cast:false,name:'smoke'});
  smoke.material=new THREE.MeshBasicMaterial({color:0xc5c9c6,transparent:true,opacity:.4,depthWrite:false});
  const brick=part(g,gbox(1,1,1),'#8d6e63',0,0,0,{cast:false,name:'brick'});
  brick.material=new THREE.MeshBasicMaterial({color:0x8d6e63,transparent:true,opacity:1});
  scene.add(g);return g;
}
function syncDebris(){
  const shown=Math.min(debrisArr.length, 36);
  const want=Math.min(shown, debrisPool.length+12);
  while(debrisPool.length<want)debrisPool.push(makeDebris());
  const start=debrisArr.length-shown;
  for(let i=0;i<debrisPool.length;i++){
    const g=debrisPool[i];
    if(i>=shown){g.visible=false;continue;}
    const d=debrisArr[start+i];
    const p=worldOf(d.x,d.y);
    g.visible=true;g.position.set(p.x,p.y,.32);
    const smoke=g.getObjectByName('smoke'),brick=g.getObjectByName('brick');
    smoke.visible=!!d.smoke;brick.visible=!d.smoke;
    if(d.smoke){
      const grow=1.2+(1-d.life/d.max)*1.8;
      smoke.scale.setScalar(Math.max(.01,d.sz*grow*S));
      smoke.material.opacity=(d.life/d.max)*.5;
    }else{
      brick.scale.setScalar(Math.max(.01,d.sz*S));
      brick.material.color.set(d.col);
      brick.material.opacity=Math.min(1,d.life/d.max*2);
      brick.rotation.z=d.life*.08;
    }
  }
}
function syncFireworks(){
  const pos=fwPoints.geometry.attributes.position;
  const col=fwPoints.geometry.attributes.color;
  const n=Math.min(fwp.length,pos.count);
  for(let i=0;i<n;i++){
    const p=fwp[i];
    const w=worldOf(p.x,p.y);
    pos.setXYZ(i,w.x,w.y,.7+((i%5)-2)*.08);
    fwColor.set(p.col);
    col.setXYZ(i,fwColor.r,fwColor.g,fwColor.b);
  }
  fwPoints.geometry.setDrawRange(0,n);
  pos.needsUpdate=true;col.needsUpdate=true;
  fwPoints.visible=n>0;
}
function paintPrep(remaining,prog){
  const c=prepCtx,urgent=remaining<=5;
  c.clearRect(0,0,512,512);
  c.fillStyle='rgba(255,253,246,.97)';
  c.beginPath();c.roundRect(56,36,400,440,48);c.fill();
  c.beginPath();c.arc(256,188,112,0,Math.PI*2);
  c.fillStyle=urgent?'#fff1ee':'#f3fbfd';c.fill();
  c.lineWidth=16;c.strokeStyle=urgent?'#d77867':'#66a7b6';c.lineCap='round';
  c.beginPath();c.arc(256,188,112,-Math.PI/2,-Math.PI/2+prog*Math.PI*2);c.stroke();
  c.fillStyle=urgent?'#bb655b':'#37677b';
  c.font='bold 132px "Segoe UI",sans-serif';c.textAlign='center';c.textBaseline='middle';
  c.fillText(String(remaining),256,186);
  c.font='bold 40px "Segoe UI",sans-serif';c.fillStyle='#355d64';
  c.fillText('秒後電腦開始進攻！',256,360);
  c.font='bold 30px "Segoe UI",sans-serif';c.fillStyle='#456d65';
  c.fillText('快答題累積點數！',256,414);
  c.font='26px "Segoe UI",sans-serif';
  c.fillText('（此時無法出兵）',256,452);
}
function syncPrep(){
  const show=!!(prepPhase&&running);
  prepMesh.visible=show;
  if(!show)return;
  const remaining=Math.ceil((PREP_DUR-prepFrames)/60);
  const prog=(PREP_DUR-prepFrames)/PREP_DUR;
  const key=remaining+':'+prepFrames;
  if(prepMesh.userData.key===key)return;
  prepMesh.userData.key=key;
  paintPrep(remaining,prog);
  prepTex.needsUpdate=true;
}
function syncScenery(){
  const tick=gameFrames+prepFrames;
  clouds.forEach((cl,i)=>{cl.position.x=cl.userData.baseX+Math.sin(tick*.01+i)*.55;});
  const sunBall=scene.getObjectByName('sunBall');
  if(sunBall)sunBall.scale.setScalar(1+Math.sin(tick*.03)*.035);
}
function allowRealtimeShadows(){return !mobileLayout()&&!softwareRenderer;}
function applyQuality(){
  const allow=allowRealtimeShadows();
  renderer.shadowMap.enabled=allow;
  sun.castShadow=allow;
  renderer.setPixelRatio(pixelCap());
  renderer.setSize(980,420,false);
}
function render3D(){
  if(!renderer)return;
  syncScenery();
  syncCastles();
  syncUnits();
  syncShadows();
  syncProjectiles();
  syncEffects();
  syncDebris();
  syncFireworks();
  syncPrep();
  renderer.render(scene,camera);
}
function bootTower3D(){
  try{
    if(typeof THREE==='undefined')throw new Error('Three.js 未載入');
    softwareRenderer=detectSoftwareRenderer();
    toonGradient=makeToon();
    const fancy=!mobileLayout()&&!softwareRenderer;
    renderer=new THREE.WebGLRenderer({
      canvas:cv,antialias:fancy,alpha:false,preserveDrawingBuffer:true,
      powerPreference:'low-power',failIfMajorPerformanceCaveat:false
    });
    if(!renderer.getContext())throw new Error('沒有 WebGL');
    renderer.outputColorSpace=THREE.SRGBColorSpace;
    renderer.toneMapping=THREE.NoToneMapping;
    renderer.setClearColor(0xd7f4fb,1);
    scene=new THREE.Scene();
    camera=new THREE.PerspectiveCamera(32,980/420,.08,80);
    camera.position.set(0,5.15,16.4);
    camera.lookAt(0,1.45,.15);
    scene.add(new THREE.AmbientLight(0xfff6ea,.55));
    scene.add(new THREE.HemisphereLight(0xe7f7ff,0xb7e6b4,.72));
    sun=new THREE.DirectionalLight(0xfff3d0,1.05);
    sun.position.set(11,18,9);
    sun.target.position.set(0,1.4,0);
    scene.add(sun.target);scene.add(sun);
    sun.shadow.mapSize.set(512,512);
    const sc=sun.shadow.camera;
    sc.left=-14;sc.right=14;sc.top=10;sc.bottom=-6;sc.near=.5;sc.far=46;
    sun.shadow.bias=-.0008;sun.shadow.normalBias=.05;
    renderer.shadowMap.type=THREE.PCFSoftShadowMap;
    buildWorld();
    playerCastle=buildCastle('player');cpuCastle=buildCastle('cpu');
    scene.add(playerCastle);scene.add(cpuCastle);
    protos={soldier:buildSoldier(),tank:buildTank(),airplane:buildPlane(),robot:buildRobot()};
    const prepCanvas=document.createElement('canvas');prepCanvas.width=512;prepCanvas.height=512;
    prepCtx=prepCanvas.getContext('2d');
    prepTex=new THREE.CanvasTexture(prepCanvas);prepTex.colorSpace=THREE.SRGBColorSpace;
    prepMesh=new THREE.Mesh(new THREE.PlaneGeometry(4.6,4.6),new THREE.MeshBasicMaterial({map:prepTex,transparent:true,depthWrite:false}));
    prepMesh.position.set(0,3.25,1.35);prepMesh.visible=false;scene.add(prepMesh);
    const maxFw=480;
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.BufferAttribute(new Float32Array(maxFw*3),3));
    geo.setAttribute('color',new THREE.BufferAttribute(new Float32Array(maxFw*3),3));
    geo.setDrawRange(0,0);
    fwPoints=new THREE.Points(geo,new THREE.PointsMaterial({size:.16,vertexColors:true,transparent:true,depthWrite:false,sizeAttenuation:true}));
    fwPoints.frustumCulled=false;scene.add(fwPoints);
    applyQuality();
    window.addEventListener('resize',()=>{if(window.TB_RENDER_MODE==='webgl')applyQuality();});
    window.TB_RENDER_MODE='webgl';
  }catch(err){
    console.warn('WebGL 不可用，鬥塔大戰 V2 改用 Canvas 2D',err);
    try{ctx=cv.getContext('2d');}catch(e){ctx=null;}
    window.TB_RENDER_MODE='2d';
  }
}
