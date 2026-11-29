"""Visual aim: at impact, the shot and the hit effect sit on the target's drawn body center.

Tolerance is 6 design pixels in the 1920×1080 screen space (scene * SCN.S, before devicePixelRatio).
The projectile is tagged at the muzzle, then moved to the sim hit (inside the real hit radius,
or inside the castle rectangle, or a bomb that has reached the ground). Damage and range are not touched.
"""
import io, os
from PIL import Image
from playwright.sync_api import sync_playwright
from _harness import serve, launch, open_game
OUT=os.environ.get('TB_SCREENS','/tmp/tower-battle-v3-aim/');os.makedirs(OUT,exist_ok=True)
TOL=6
# attacker, projectile kind, targets it can be shown hitting
CASES=[]
for side in ('player','cpu'):
    for tgt in ('soldier','tank','airplane','robot','castle'):
        for atk,kind in (('soldier','bullet'),('tank','cannon'),('airplane','bomb'),('robot','laser')):
            if kind=='bomb' and tgt=='airplane':
                CASES.append((atk,'missile',tgt,side))
            else:
                CASES.append((atk,kind,tgt,side))
CHECK="""([atk,kind,tgt,side])=>{
  units=[];projs=[];efx=[];
  const other=side==='player'?'cpu':'player';
  spawn(atk,side);const a=units[0];
  a.id=1;a.x=side==='player'?260:700;a.state='attack';a.artTick=0;a.fireAnim=12;
  let target=null;
  if(tgt!=='castle'){
    spawn(tgt,other);target=units[1];
    target.id=2;target.x=side==='player'?520:430;target.state='walk';target.artTick=8;
  }
  const ts=target?{x:target.x+target.sz/2,y:target.y+target.sz/2}:{x:(other==='cpu'?C_CX:P_CX)+CW/2,y:GY-CH/2};
  const screen=pt=>sceneToScreen(pt);
  const dist=(p,q)=>Math.hypot(screen(p)[0]-screen(q)[0],screen(p)[1]-screen(q)[1]);
  let drawn,fx,center,oldY;
  if(kind==='laser'){
    const x1=side==='player'?a.x+a.sz:a.x,y1=a.y+a.sz*(a.foy??0.5);
    efx.push({k:'laser',x1,y1,x2:ts.x,y2:ts.y,life:14,max:14});
    const L=laserScene(efx[0]);
    drawn=[L.x2,L.y2];
    center=target?visualCenter(target):castleVisualCenter(other);
    fx=drawn;
    oldY=wy(ts.y);
  }else{
    const pt=kind==='missile'?'missile':kind==='bomb'?'bomb':kind==='cannon'?'cannon':'bullet';
    const p=fire(a,ts.x,ts.y,pt);
    projs=[p];
    projScene(p);
    if(kind==='bomb'){p.x=target?target.x+target.sz/2:(other==='cpu'?C_CX:P_CX)+CW/2;p.y=GY;}
    else if(tgt==='castle'){p.x=(other==='cpu'?C_CX:P_CX)+CW*0.5;p.y=GY-CH*0.45;}
    else{p.x=ts.x+(side==='player'?-target.sz/2:target.sz/2);p.y=ts.y;}
    drawn=projScene(p);
    const boom={k:'boom',x:p.x,y:p.y,r:kind==='bomb'?30:14,life:24,max:26};
    efx.push(boom);
    fx=boomScene(boom);
    center=target?visualCenter(target):castleVisualCenter(other);
    oldY=wy(a.y+a.sz*(a.foy??0.5));
  }
  render();
  return {err:dist(drawn,center),fxErr:dist(fx,center),
    drop:sceneToScreen(center)[1]-sceneToScreen([center[0],oldY])[1]};
}"""
MOVE="""()=>{
  units=[];projs=[];efx=[];
  spawn('soldier','player');spawn('tank','cpu');
  const a=units[0],t=units[1];
  a.x=300;a.state='attack';a.fireAnim=12;a.artTick=0;t.x=480;t.artTick=3;t.state='walk';
  const p=fire(a,t.x+t.sz/2,t.y+t.sz/2,'bullet');projs=[p];projScene(p);
  t.x=530;t.artTick=21;
  p.x=t.x+t.sz/2;p.y=t.y+t.sz/2;
  const c=visualCenter(t),d=projScene(p);
  return Math.hypot(...sceneToScreen(c).map((v,i)=>v-sceneToScreen(d)[i]));
}"""
BOB="""()=>{
  units=[];spawn('airplane','cpu');const u=units[0];u.id=0;u.x=500;u.artTick=0;u.state='walk';
  const y0=visualCenter(u)[1];u.artTick=18;const y1=visualCenter(u)[1];
  return Math.abs(y1-y0);
}"""
with sync_playwright() as p:
    browser=launch(p);httpd,url=serve()
    page=browser.new_page(viewport={'width':1920,'height':1080});errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    open_game(page,url)
    page.evaluate("difficulty='easy';startLevel(3);prepPhase=false;paused=true")
    worst=0
    for atk,kind,tgt,side in CASES:
        r=page.evaluate(CHECK,[atk,kind,tgt,side])
        label=f'{side} {atk}/{kind} -> {tgt}'
        assert r['err']<=TOL and r['fxErr']<=TOL,(label,r)
        worst=max(worst,r['err'],r['fxErr'])
        if atk=='soldier' and tgt=='soldier':
            assert r['drop']>8,(label,'impact still on the old high line',r)
        print(f'PASS {label}  shot {r["err"]:.2f}px  fx {r["fxErr"]:.2f}px')
    moved=page.evaluate(MOVE)
    assert moved<=TOL,moved
    print(f'PASS moving target tracked to its new center ({moved:.2f}px)')
    bob=page.evaluate(BOB)
    assert bob>0.4,bob
    print(f'PASS airplane bob moves the aim point ({bob:.2f} scene px)')
    print(f'PASS aim matrix {len(CASES)} pairs, max error {worst:.2f}px, tolerance {TOL}px')

    def crop(name,info,box=200):
        raw=page.locator('#cv').screenshot()
        im=Image.open(io.BytesIO(raw)).convert('RGB')
        scale=im.width/1920
        cx,cy=info['x']*scale,info['y']*scale
        l,t=max(0,int(cx-box)),max(0,int(cy-box*0.75))
        r,b=min(im.width,int(cx+box)),min(im.height,int(cy+box*0.75))
        im.crop((l,t,r,b)).save(OUT+name)

    SHOT="""([atk,side,tgt])=>{
      units=[];projs=[];efx=[];
      const other=side==='player'?'cpu':'player';
      spawn(atk,side);const a=units[0];
      a.x=side==='player'?300:680;a.state='attack';a.fireAnim=12;a.artTick=6;
      let center;
      if(tgt==='castle'){
        const pt=atk==='airplane'?'bomb':atk==='tank'?'cannon':atk==='robot'?'laser':'bullet';
        const x=(other==='cpu'?C_CX:P_CX)+CW*0.55,y=GY-80;
        if(pt==='laser'){
          efx.push({k:'laser',x1:side==='player'?a.x+a.sz:a.x,y1:a.y+a.sz*0.5,x2:x,y2:y,life:14,max:14});
        }else{
          const p=fire(a,x,y,pt);projs=[p];projScene(p);p.x=x;p.y=y;
          efx.push({k:'boom',x,y,r:22,life:22,max:26});
        }
        center=castleVisualCenter(other);
      }else{
        spawn(tgt,other);const t=units[1];
        t.x=side==='player'?560:420;t.state='walk';t.artTick=10;
        const pt=atk==='airplane'?'bomb':atk==='tank'?'cannon':atk==='robot'?'laser':'bullet';
        if(pt==='laser'){
          efx.push({k:'laser',x1:side==='player'?a.x+a.sz:a.x,y1:a.y+a.sz*0.5,x2:t.x+t.sz/2,y2:t.y+t.sz/2,life:14,max:14});
        }else{
          const p=fire(a,t.x+t.sz/2,t.y+t.sz/2,pt);projs=[p];projScene(p);
          p.x=t.x+t.sz/2;p.y=pt==='bomb'?GY:t.y+t.sz/2;
          efx.push({k:'boom',x:p.x,y:p.y,r:pt==='bomb'?30:16,life:22,max:26});
        }
        center=visualCenter(t);
      }
      render();
      const s=sceneToScreen(center);
      return {x:s[0],y:s[1]};
    }"""
    for atk,side,tgt,name in [
        ('soldier','player','tank','impact_soldier_ally.png'),
        ('soldier','cpu','tank','impact_soldier_enemy.png'),
        ('tank','player','soldier','impact_tank_ally.png'),
        ('tank','cpu','soldier','impact_tank_enemy.png'),
        ('airplane','player','robot','impact_airplane_ally.png'),
        ('airplane','cpu','robot','impact_airplane_enemy.png'),
        ('robot','player','airplane','impact_robot_ally.png'),
        ('robot','cpu','airplane','impact_robot_enemy.png'),
        ('tank','player','castle','impact_castle_ally.png'),
        ('soldier','cpu','castle','impact_castle_enemy.png'),
    ]:
        info=page.evaluate(SHOT,[atk,side,tgt])
        crop(name,info,box=230 if tgt=='castle' else 190)
        print('wrote',name,info)
    # Phone landscape battle, same wide layout as the screenshot test.
    ctx=browser.new_context(viewport={'width':932,'height':430},device_scale_factor=2,is_mobile=True,has_touch=True)
    phone=ctx.new_page();open_game(phone,url)
    phone.evaluate("""()=>{difficulty='easy';startLevel(3);prepPhase=false;units=[];
      const mk=(t,s,x,fa)=>{spawn(t,s);const u=units[units.length-1];u.x=x;u.state='attack';u.fireAnim=fa;u.artTick=8;};
      mk('soldier','player',280,10);mk('tank','player',360,10);mk('robot','player',460,8);
      mk('soldier','cpu',620,10);mk('tank','cpu',540,10);
      const a=units[0],t=units[3];
      const p=fire(a,t.x+t.sz/2,t.y+t.sz/2,'bullet');projs.push(p);projScene(p);
      p.x=t.x+t.sz/2;p.y=t.y+t.sz/2;
      efx.push({k:'boom',x:p.x,y:p.y,r:14,life:22,max:26});
      cHP=Math.round(levelCastleHP('cpu')*.4);pHP=Math.round(levelCastleHP()*.9);pPts=12;
      paused=true;render();}""")
    phone.evaluate("document.getElementById('pauseOv').style.display='none'")
    phone.wait_for_timeout(200)
    phone.screenshot(path=OUT+'phone_landscape_932x430_battle.png')
    print('wrote phone_landscape_932x430_battle.png')
    assert not errors,errors
    browser.close();httpd.shutdown()
