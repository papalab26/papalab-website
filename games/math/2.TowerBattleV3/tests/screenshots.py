"""V3 screenshots (desktop 1920x1080, phone landscape 844x390, phone portrait 390x844) and a check of the
desktop layout against layout_v3 in assets/manifest.js (the coordinates used by the mockup
rigtests/b4_battle_full_ui_mock_v3.png). If the mockup is available, a side-by-side image is written too."""
import json, os
from pathlib import Path
from playwright.sync_api import sync_playwright
from _harness import serve, launch, open_game, ROOT
OUT=os.environ.get('TB_SCREENS','/workspace/tower_war_v3/v3_build_screens/');os.makedirs(OUT,exist_ok=True)
MOCK=Path('/workspace/tower_war_v3/p1/rigtests/b4_battle_full_ui_mock_v3.png')
js=(ROOT/'assets'/'manifest.js').read_text(encoding='utf-8');M=json.loads(js[js.index('=')+1:].strip().rstrip(';'))
R=M['layout_v3']['rects']
# A battle that resembles the mockup: level 4, all unit types on both sides, damaged enemy castle.
SETUP="""()=>{difficulty='easy';startLevel(3);prepPhase=false;units=[];
 const mk=(t,s,x,st,fa,at)=>{spawn(t,s);const u=units[units.length-1];u.x=x;u.state=st;u.fireAnim=fa;u.artTick=at;return u;};
 mk('soldier','player',230,'attack',9,4);mk('tank','player',320,'attack',10,8);mk('robot','player',430,'attack',8,3);mk('airplane','player',350,'walk',0,20);
 mk('robot','cpu',545,'attack',8,11);mk('tank','cpu',640,'attack',10,5);mk('soldier','cpu',735,'attack',9,7);mk('airplane','cpu',600,'walk',0,9);
 cHP=Math.round(levelCastleHP('cpu')*.34);pHP=Math.round(levelCastleHP()*.9);pPts=12;
 efx.push({k:'laser',x1:480,y1:235,x2:570,y2:235,life:11,max:14});efx.push({k:'boom',x:905,y:200,r:36,life:16,max:26});
 projs.push({x:270,y:232,vx:7,vy:0,gv:0,type:'bullet',dmg:1,side:'player'});projs.push({x:560,y:140,vx:-7.8,vy:0,gv:0,type:'missile',dmg:7,side:'cpu'});
 paused=true;redraw();render();}"""
def rect(page,sel):
    return page.evaluate("""(s)=>{const g=document.getElementById('gc').getBoundingClientRect(),k=g.width/1920,r=document.querySelector(s).getBoundingClientRect();
      return {x:Math.round((r.left-g.left)/k),y:Math.round((r.top-g.top)/k),w:Math.round(r.width/k),h:Math.round(r.height/k)};}""",sel)
with sync_playwright() as p:
    browser=launch(p);httpd,url=serve();errors=[];shots=[]
    for name,vw,vh,mobile in [('desktop_1920x1080',1920,1080,False),('phone_landscape_844x390',844,390,True),('phone_portrait_390x844',390,844,True)]:
        ctx=browser.new_context(viewport={'width':vw,'height':vh},device_scale_factor=3 if mobile else 1,is_mobile=mobile,has_touch=mobile)
        page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
        open_game(page,url);page.screenshot(path=OUT+f'{name}_menu.png');shots.append(f'{name}_menu.png')
        page.locator('.dBtn-e').tap() if mobile else page.locator('.dBtn-e').click()
        page.wait_for_timeout(1200);page.screenshot(path=OUT+f'{name}_prep.png');shots.append(f'{name}_prep.png')
        page.evaluate(SETUP);page.evaluate("document.getElementById('pauseOv').style.display='none'")
        page.wait_for_timeout(250);page.evaluate('render()');page.screenshot(path=OUT+f'{name}_battle.png');shots.append(f'{name}_battle.png')
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),name
        for sel in ['#bS','#bT','#bA','#bR','#c0','#c3']:
            assert page.locator(sel).bounding_box()['height']>=44,(name,sel,page.locator(sel).bounding_box())
        if name.startswith('desktop'):
            checks={'#mathSide':R['quiz_dock'],'#bS':R['card_1'],'#bT':R['card_2'],'#bA':R['card_3'],'#bR':R['card_4'],
                    '.side-hud#hudP':R['hp_left'],'.side-hud#hudC':R['hp_right'],'#midTitle':R['points'],'#pauseBtn':R['btn_pause'],'#muteBtn':R['btn_sound']}
            for i,x in enumerate(M['layout_v3']['dock']['answer_buttons']['x']):
                checks[f'#c{i}']={'x':x,'y':902,'w':208,'h':128}
            worst=0
            for sel,want in checks.items():
                got=rect(page,sel);d=max(abs(got[k]-want[k]) for k in 'xywh');worst=max(worst,d)
                assert d<=2,(sel,got,want)
            print(f'PASS desktop layout matches layout_v3 for {len(checks)} UI blocks (max deviation {worst}px)')
        ctx.close()
    assert not errors,errors
    print('PASS screenshots:',', '.join(shots))
    if MOCK.exists():
        from PIL import Image, ImageDraw
        a=Image.open(MOCK).convert('RGB').resize((960,540));b=Image.open(OUT+'desktop_1920x1080_battle.png').convert('RGB').resize((960,540))
        c=Image.new('RGB',(1940,580),(20,22,30));c.paste(a,(0,40));c.paste(b,(980,40));d=ImageDraw.Draw(c)
        d.text((10,10),'mockup rigtests/b4_battle_full_ui_mock_v3.png',fill=(230,220,200));d.text((990,10),'V3 build (desktop 1920x1080, live render)',fill=(230,220,200))
        c.save(OUT+'compare_mockup_vs_build.png');print('PASS wrote compare_mockup_vs_build.png')
    browser.close();httpd.shutdown()
