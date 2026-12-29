(() => {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const W = 960, H = 640, CW = 80, CH = 64;
  const COLORS = ['#ff7754','#7ccfc3','#f3cf54','#9daaff','#e98fc1','#b7e46d'];
  const keys = new Set();

  let running = false, paused = true, lives = 3, runNumber = 1, distance = 0, best = 0;
  let frog, homes = [false,false,false,false,false,false], gameTime = 0, lastMove = 0;
  let currentRun = [], flash = 0, ending = '', invulnerable = 0;

  let ghosts = [];
  try {
    const saved = JSON.parse(localStorage.getItem('ghost-traffic-runs') || '[]');
    if (saved.length) ghosts = saved;
  } catch (_) {}

  function seedGhosts() {
    const out=[];
    for (let i=0;i<4;i++) {
      const row=4+(i%5), dir=i%2 ? -1 : 1;
      const samples=[];
      for (let t=0;t<7;t+=.05) {
        let x=dir===1 ? (180+i*95+t*105)%W : (780-i*80-t*105+W*4)%W;
        let y=row*CH+32;
        samples.push({t,x,y});
      }
      out.push({name:`ARCHIVE-${String(i+1).padStart(2,'0')}`,duration:7,samples,score:row===4?430:280,color:COLORS[i]});
    }
    return out;
  }
  if (!ghosts.length) ghosts=seedGhosts();

  function resetFrog() { frog={x:5*CW,y:9*CH+32,dir:'up'}; invulnerable=.8; }
  function startRun() {
    resetFrog(); lives=3;
    homes=[false,false,false,false,false,false]; distance=0;
    currentRun=[]; gameTime=0; running=true; paused=false; ending='';
    hideOverlay();
  }
  function newRound() {
    resetFrog(); homes=[false,false,false,false,false,false]; distance=0; ending='';
  }
  function hideOverlay(){ document.getElementById('overlay').classList.add('hidden'); }
  function showOverlay(kicker,title,text,button){
    paused=true;
    document.getElementById('overlayKicker').textContent=kicker;
    document.getElementById('overlayTitle').textContent=title;
    document.getElementById('overlayText').textContent=text;
    document.getElementById('startBtn').textContent=button;
    document.getElementById('overlay').classList.remove('hidden');
  }

  function recordSample() {
    currentRun.push({t:gameTime,x:frog.x,y:frog.y});
  }

  function finishRun(cause) {
    if (!running) return;
    if (currentRun.length<2) recordSample();
    const duration=Math.max(1,gameTime);
    const run={name:`RUN-${String(runNumber).padStart(2,'0')}`,duration,samples:currentRun.slice(),score:Math.round(distance),color:COLORS[runNumber%COLORS.length],cause};
    ghosts.push(run);
    if (ghosts.length>16) ghosts.shift();
    try { localStorage.setItem('ghost-traffic-runs',JSON.stringify(ghosts)); } catch (_) {}
    runNumber++;
    updateUI();
  }

  function hit(cause) {
    if (invulnerable>0 || ending) return;
    lives--; flash=.35;
    finishRun(cause);
    updateUI();
    if (lives<=0) {
      ending='gameover';
      setTimeout(()=>showOverlay('RUN ARCHIVED', 'OUT OF LIVES', 'Your route has joined the traffic. Every replay is now another obstacle.', 'NEW RUN'),700);
    } else {
      ending='crash';
      setTimeout(()=>{resetFrog(); ending='';},650);
    }
  }

  function move(dir) {
    if (!running || paused || ending) return;
    const now=performance.now();
    if (now-lastMove<55) return;
    lastMove=now;
    const step=CW;
    frog.dir=dir;
    if (dir==='left') frog.x=Math.max(step/2,frog.x-step);
    if (dir==='right') frog.x=Math.min(W-step/2,frog.x+step);
    if (dir==='up') { frog.y=Math.max(CH/2,frog.y-step); distance=Math.max(distance,Math.ceil((9*CH-frog.y)/CH*12)); }
    if (dir==='down') frog.y=Math.min(9*CH+32,frog.y+step);
    best=Math.max(best,distance); recordSample();
    updateUI();
  }

  window.addEventListener('keydown',e=>{
    const map={ArrowLeft:'left',a:'left',A:'left',ArrowRight:'right',d:'right',D:'right',ArrowUp:'up',w:'up',W:'up',ArrowDown:'down',s:'down',S:'down'};
    if(map[e.key]){e.preventDefault();move(map[e.key]);}
  });
  document.querySelectorAll('[data-dir]').forEach(b=>b.addEventListener('pointerdown',e=>{e.prevent;move(b.dataset.dir);}));

  document.getElementById('startBtn').addEventListener('click',()=>{
    if (ending==='gameover') startRun(); else startRun();
  });
  document.getElementById('resetBtn').addEventListener('click',()=>{
    ghosts=[]; try{localStorage.removeItem('ghost-traffic-runs')}catch(_){}
    updateUI();
  });

  function replayPoint(run,t) {
    const s=run.samples;
    if (!s || s.length<2) return null;
    let tt=((t%run.duration)+run.duration)%run.duration;
    for(let i=1;i<s.length;i++) {
      if(s[i].t>=tt){
        const a=s[i-1],b=s[i],p=(tt-a.t)/(b.t-a.t||1);
        return {x:a.x+(b.x-a.x)*p,y:a.y+(b.y-a.y)*p};
      }
    }
    return s[s.length-1];
  }

  function update(dt) {
    if (!paused) gameTime+=dt;
    invulnerable=Math.max(0,invulnerable-dt);
    flash=Math.max(0,flash-dt);
    if (!running || paused || ending) return;

    // Check ghost collision on road; ghost samples replay as real traffic.
    for(const run of ghosts) {
      const p=replayPoint(run,gameTime);
      if(!p) continue;
      if(p.y>3*CH && p.y<9*CH) {
        const dx=Math.abs(p.x-frog.x), dy=Math.abs(p.y-frog.y);
        if(dx<54 && dy<45) { hit('COLLISION'); break; }
      }
    }

    // Water and goal zones
    if(frog.y>=CH*.5 && frog.y<3*CH) {
      if(frog.y<CH) {
        const homeIndex=Math.floor(frog.x/CW);
        if([1,3,5,7,9,11].includes(homeIndex) && frog.x>=homeIndex*CW-CW/2 && frog.x<=homeIndex*CW+CW/2) {
          const hi=[1,3,5,7,9,11].indexOf(homeIndex);
          if(!homes[hi]) {
            homes[hi]=true; distance=120; best=Math.max(best,distance); finishRun('HOME');
            resetFrog(); flash=.2;
            if(homes.every(Boolean)) {
              ending='win';
              setTimeout(()=>showOverlay('COURSE CLEARED','ALL SIX HOMES','The old routes are getting crowded. Start a new course and survive the traffic you made.', 'NEW COURSE'),500);
            }
          } else hit('OCCUPIED');
        } else {
          hit('BANK');
        }
      } else hit('WATER');
    }
  }

  function roundRect(x,y,w,h,r,fill,stroke){ctx.beginPath();ctx.roundRect(x,y,w,h,r);if(fill){ctx.fillStyle=fill;ctx.fill()}if(stroke){ctx.strokeStyle=stroke;ctx.stroke()}}

  function draw() {
    ctx.clearRect(0,0,W,H);
    // grass and safe median
    ctx.fillStyle='#80bd9f'; ctx.fillRect(0,0,W,H);
    ctx.fillStyle='#8ecbb0'; ctx.fillRect(0,3*CH,W,CH); ctx.fillRect(0,9*CH,W,CH);

    // goal homes
    ctx.fillStyle='#263f38'; ctx.fillRect(0,0,W,CH);
    [1,3,5,7,9,11].forEach((gx,i)=>{
      ctx.fillStyle=homes[i]?'#d7fa66':'#162d27';
      ctx.beginPath();ctx.ellipse(gx*CW,32,25,18,0,0,Math.PI*2);ctx.fill();
      if(homes[i]) drawFrog(gx*CW,32,.55,'up');
    });

    // water
    ctx.fillStyle='#64aaa7'; ctx.fillRect(0,CH,W,CH*2);
    ctx.strokeStyle='rgba(221,245,218,.35)'; ctx.lineWidth=3;
    for(let y=CH+22;y<3*CH;y+=32){ctx.beginPath();ctx.moveTo(20,y);ctx.bezierCurveTo(120,y-15,180,y+15,260,y);ctx.bezierCurveTo(380,y-12,430,y+12,520,y);ctx.bezierCurveTo(650,y-12,720,y+12,820,y);ctx.stroke();}

    // roads
    ctx.fillStyle='#303a38'; ctx.fillRect(0,4*CH,W,5*CH);
    ctx.strokeStyle='rgba(244,239,215,.55)'; ctx.lineWidth=3; ctx.setLineDash([22,22]);
    for(let row=4;row<9;row++) ctx.beginPath(),ctx.moveTo(0,row*CH+.5),ctx.lineTo(W,row*CH+.5),ctx.stroke();
    ctx.setLineDash([]);

    // ambient curbs
    ctx.fillStyle='#b8c6a6'; ctx.fillRect(0,3*CH,W,12); ctx.fillRect(0,9*CH,W,12);

    // ghosts
    for(const run of ghosts){
      const p=replayPoint(run,gameTime);
      if(!p || p.y<4*CH || p.y>8*CH) continue;
      drawGhostCar(p.x,p.y,run.color,run.name);
    }

    // player
    if(running) drawFrog(frog.x,frog.y,1,frog.dir);

    // flash
    if(flash>0){ctx.fillStyle=`rgba(255,106,61,${flash*1.8})`;ctx.fillRect(0,0,W,H)}
  }

  function drawGhostCar(x,y,color,name){
    ctx.save();ctx.translate(x,y);
    const width=88,height=42;
    roundRect(-width/2,-height/2,width,height,12,color,'#172a26');
    roundRect(-27,-17,54,22,7,'#263f38',null);
    ctx.fillStyle='rgba(255,255,255,.75)'; ctx.fillRect(-20,-13,15,9);ctx.fillRect(5,-13,15,9);
    ctx.fillStyle='#172a26';ctx.beginPath();ctx.arc(-29,21,8,0,7);ctx.arc(29,21,8,0,7);ctx.fill();
    ctx.fillStyle='rgba(23,42,38,.72)';ctx.font='8px "DM Mono", monospace';ctx.textAlign='center';ctx.fillText(name.replace('ARCHIVE-',''),0,2);
    ctx.restore();
  }

  function drawFrog(x,y,scale,dir){
    ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);
    let rot={up:0,right:Math.PI/2,down:Math.PI,left:-Math.PI/2}[dir]||0;ctx.rotate(rot);
    ctx.fillStyle='#cfe957';ctx.strokeStyle='#172a26';ctx.lineWidth=3;
    ctx.beginPath();ctx.ellipse(0,4,23,27,0,0,7);ctx.fill();ctx.stroke();
    ctx.beginPath();ctx.arc(-13,-18,9,0,7);ctx.arc(13,-18,9,0,7);ctx.fill();ctx.stroke();
    ctx.fillStyle='#172a26';ctx.beginPath();ctx.arc(-13,-19,3,0,7);ctx.arc(13,-19,3,0,7);ctx.fill();
    ctx.restore();
  }

  function updateUI(){
    document.getElementById('runNumber').textContent=String(runNumber).padStart(2,'0');
    document.getElementById('ghostCount').textContent=String(ghosts.length).padStart(2,'0');
    document.getElementById('bestDistance').innerHTML=String(best).padStart(2,'0')+'<small>m</small>';
    document.getElementById('lives').textContent=Array.from({length:3},(_,i)=>i<lives?'●':'○').join(' ');
    const list=document.getElementById('ghostList');
    list.innerHTML=ghosts.slice(-7).reverse().map((g,i)=>`<div class="ghost-row"><span class="ghost-swatch" style="--swatch:${g.color}"></span><span>${g.name}</span><span style="margin-left:auto">${String(g.score||0).padStart(3,'0')}m</span></div>`).join('');
  }

  let prev=performance.now();
  function loop(now){const dt=Math.min(.033,(now-prev)/1000);prev=now;update(dt);draw();requestAnimationFrame(loop)}
  resetFrog(); updateUI();
  showOverlay('PAST RUNS LIVE ON','CROSS THE ROAD','Every car remembers a frog that came before you.','START RUN');
  requestAnimationFrame(loop);
})();
