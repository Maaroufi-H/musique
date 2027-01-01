// Accompagnement (29/12/2026) : vrais sons d'instruments (sons_fond.js) + arrangements par style, avec variations, relances et nuances.
// Utilisé par assistant.html, qui fournit audio(), TRANSPO, FOND, sons, accordA. Tous les instants sont en secondes de l'horloge audio.
// Sons : FluidR3 GM, Frank Wen, licence CC BY 3.0.
const Fond=(()=>{
  // ---- styles. Une case = une double croche ; chiffre = force (1 à 9), « . » = rien. Deux mesures en alternance quand il y a deux lignes.
  // k grosse caisse, s caisse claire, r bord de caisse, h charleston fermé, o ouvert, y ride, m tambourin, g conga aiguë, G conga grave
  // b basse : r fondamentale, f quinte, t tierce, s sixte (ou septième), o octave, a note de passage vers l'accord suivant
  // acc : i instrument, p dessin, m façon (x plaqué ou gratté, a arpège), bas/haut registre, v volume, d durée en doubles croches
  // relance : dernier temps de la 4e mesure (petite) et de la 8e (grande), 4 doubles croches : s caisse, h/m/l toms, k grosse caisse
  const S={
    marcia:{k:["8...6...8...6..."], s:["..3.7...3.3.7.33","..3.7...3.3.7.5."], h:["5.3.5.3.5.3.5.3."], m:["..4...4...4...4."],
      basse:"basse", b:["r...f...r...f...","r...f...r...f.a."], acc:[{i:"guitare",p:["..8...7...8...7.","..8...7...8.5.7."],m:"x",bas:52,haut:69,v:.6,pan:-.4,d:1.6},{i:"piano",p:["..6...6...6...6."],m:"x",bas:60,haut:76,v:.36,pan:.35,d:1.4}],
      nappe:.16, petite:["s.ss"], grande:["ssss"]},
    twist:{k:["8.......8.5.....","8.....5.8......."], s:["....8.......8.6.","....8..3....8..."], y:["7.4.7.4.7.4.7.4."],
      basse:"contrebasse", b:["r.r.t.t.f.f.s.f.","r.r.t.t.f.f.s.a."], acc:[{i:"clean",p:["..7...7...7...7.","..7...7...7.4.7."],m:"x",bas:54,haut:71,v:.55,pan:-.4,d:1.5},{i:"piano",p:["5.4.5.4.5.4.5.4."],m:"x",bas:60,haut:76,v:.3,pan:.35,d:1.3}],
      nappe:0, petite:["s.ss"], grande:["sshm"]},
    slow:{k:["8.........5.7..........."], r:["......7...........7....."], h:["6.3.4.6.3.4.6.3.4.6.3.4."],
      basse:"basse", b:["r.........r.f.....t.....","r.........r.f.....f...a."], acc:[{i:"nylon",p:["7.5.5.6.5.5.7.5.5.6.5.5."],m:"a",bas:52,haut:72,v:.55,pan:-.35,d:7},{i:"piano",p:["5...........4..........."],m:"x",bas:57,haut:74,v:.32,pan:.3,d:11}],
      nappe:.34, petite:["s.s."], grande:["h.m."]},
    berceuse:{k:["5..........."], h:["....2...2..."],
      basse:"contrebasse", b:["r.....f....."], acc:[{i:"nylon",p:["7.5.5.6.5.5."],m:"a",bas:52,haut:72,v:.6,pan:-.25,d:6}], nappe:.34, petite:0, grande:0},
    pop:{k:["8.......8.5.....","8.....4.8......."], s:["....8.......8..."], h:["6.4.6.4.6.4.6.4."], m:["....4.......4..."],
      basse:"basse", b:["r.....r.r...f...","r.....r.r...f.a."], acc:[{i:"guitare",p:["7...6.5...5.6.5."],m:"x",bas:52,haut:69,v:.5,pan:-.4,d:2.6},{i:"piano",p:["6.......5......."],m:"x",bas:57,haut:74,v:.36,pan:.35,d:7}],
      nappe:.2, petite:["..ss"], grande:["sshm"]},
    ballade:{k:["7.........5.....","7.......5......."], r:["....6.......6..."], h:["5.3.4.3.5.3.4.3."],
      basse:"basse", b:["r.......f.....r.","r.......f.....a."], acc:[{i:"nylon",p:["7.5.6.5.7.5.6.5."],m:"a",bas:52,haut:72,v:.55,pan:-.35,d:6},{i:"piano",p:["5.......4......."],m:"x",bas:57,haut:74,v:.32,pan:.3,d:8}],
      nappe:.32, petite:["..s."], grande:["h.m."]},
    rock:{k:["8.......8.7.....","8.....6.8......."], s:["....9.......9..."], h:["7.5.7.5.7.5.7.5."],
      basse:"basse", b:["r.r.r.r.r.r.r.r.","r.r.r.r.r.r.f.a."], acc:[{i:"clean",p:["8.5.6.5.7.5.6.5."],m:"x",bas:47,haut:64,v:.5,pan:-.4,d:1.8},{i:"piano",p:["7.......6......."],m:"x",bas:57,haut:74,v:.35,pan:.35,d:7}],
      nappe:0, petite:["s.ss"], grande:["sshm"]},
    disco:{k:["9...8...9...8..."], s:["....8.......8..."], h:["5...5...5...5..."], o:["..6...6...6...6."],
      basse:"basse", b:["r.o.r.o.r.o.r.o.","r.o.r.o.r.o.f.a."], acc:[{i:"clean",p:["..7..56...7..56."],m:"x",bas:57,haut:74,v:.45,pan:-.4,d:1},{i:"piano",p:["7.....6.....6..."],m:"x",bas:57,haut:74,v:.34,pan:.35,d:3}],
      nappe:.26, petite:["ssss"], grande:["shhm"]},
    bossa:{k:["6..45...6..45..."], r:["7..6..7...6..6..","..6..6..7..6..6."], h:["4.3.4.3.4.3.4.3."], g:["......3.......34"],
      basse:"contrebasse", b:["r.....f.f.....r.","r.....f.f.....a."], acc:[{i:"nylon",p:["7..6..7...6..6..","..6..6..7..6..6."],m:"x",bas:52,haut:69,v:.62,pan:-.3,d:2.4}],
      nappe:.16, petite:0, grande:0},
    reggae:{k:["........9......."], r:["........7......."], h:["6.4.6.4.6.4.6.44"],
      basse:"basse", b:["r..r..f.....r...","....r.t.f...r..."], acc:[{i:"clean",p:["....8.......8..."],m:"x",bas:57,haut:74,v:.55,pan:-.35,d:1.3},{i:"piano",p:["..5.6.5...5.6.5."],m:"x",bas:55,haut:71,v:.32,pan:.35,d:1.1}],
      nappe:0, petite:["..ss"], grande:["hhml"]},
    swing:{k:["4...3...4...3..."], y:["7...7.5.7...7.5."], h:["....5.......5..."], s:["..............3.","......3........."],
      basse:"contrebasse", b:["r...t...f...s...","r...t...f...a..."], acc:[{i:"piano",p:["6.....5.........","......6.....5..."],m:"x",bas:57,haut:74,v:.45,pan:.3,d:2},{i:"guitare",p:["5...6...5...6..."],m:"x",bas:52,haut:67,v:.3,pan:-.4,d:1.6}],
      nappe:0, petite:["s.s."], grande:["h.m."], swing:.66},
    valse:{k:["7..........."], r:["....4...5..."], h:["....4...4..."],
      basse:"contrebasse", b:["r...........","f...........","r...........","r.......a..."], acc:[{i:"guitare",p:["....7...6..."],m:"x",bas:52,haut:69,v:.55,pan:-.35,d:3},{i:"piano",p:["....5...5..."],m:"x",bas:60,haut:76,v:.3,pan:.35,d:3}],
      nappe:.28, petite:0, grande:0}
  };
  const BAT={k:[36,.62,0],s:[38,.6,.05],r:[37,.5,.1],h:[42,.3,.3],o:[46,.26,.3],y:[51,.3,.35],m:[54,.24,-.35],g:[63,.35,-.3],G:[64,.4,-.3]};
  const TOMS={s:[38,.55,.05],h:[50,.6,.2],m:[47,.65,0],l:[45,.7,-.25],k:[36,.8,0]};

  // ---- sons : décodés une seule fois, seulement les instruments demandés
  const banque={}, enCours={};
  function octets(b64){ const s=atob(b64), u=new Uint8Array(s.length); for(let i=0;i<s.length;i++) u[i]=s.charCodeAt(i); return u.buffer; }
  function decode(a,b){ return new Promise((ok,non)=>{ const p=a.decodeAudioData(b,ok,non); if(p&&p.catch) p.catch(non); }); }
  function charge(inst){ if(enCours[inst]) return enCours[inst]; const src=(window.SONS_FOND||{})[inst]; if(!src) return Promise.resolve();
    const a=audio(); return enCours[inst]=Promise.all(Object.keys(src).map(async n=>{ const buf=await decode(a,octets(src[n])), d=buf.getChannelData(0);
      let pic=0; for(let i=0;i<d.length;i++) pic=Math.max(pic,Math.abs(d[i]));
      let k=0; while(k<d.length && Math.abs(d[k])<pic*.02) k++;                       // le mp3 ajoute un petit blanc au début : on part de l'attaque
      const e={buf, debut:Math.max(0,k/buf.sampleRate-.001)};
      if(inst==="cordes"||inst==="violoncelle"){ const sr=buf.sampleRate, A=Math.round((e.debut+1)*sr), B=Math.round((e.debut+2.5)*sr), X=Math.round(.4*sr);    // tenue : boucle fondue
        for(let i=0;i<X;i++){ const f=i/X; d[B-X+i]=d[B-X+i]*Math.sqrt(1-f)+d[A-X+i]*Math.sqrt(f); } e.boucle=[A/sr,B/sr]; }
      (banque[inst]=banque[inst]||{})[n]=e; })).catch(()=>{ delete enCours[inst]; }); }

  // ---- table de mixage : une voie par famille, réverbération commune, compresseur, volume général
  let T=null; const VOIES=["bat","bas","acc","autres"], CASES={bat:"fBat",bas:"fBas",acc:"fAcc"};
  const famille={basse:"bas",contrebasse:"bas",batterie:"bat"};
  function table(){ const a=audio(); if(T && T.a===a) return T;
    T={a}; T.vol=a.createGain(); T.comp=a.createDynamicsCompressor(); T.comp.threshold.value=-16; T.comp.ratio.value=3; T.comp.attack.value=.006; T.comp.release.value=.18; T.comp.knee.value=8;
    T.comp.connect(T.vol).connect(a.destination);
    T.rev=a.createConvolver(); const sr=a.sampleRate, n=Math.round(sr*1.3), ir=a.createBuffer(2,n,sr);
    for(let c=0;c<2;c++){ const d=ir.getChannelData(c); let y=0; for(let i=0;i<n;i++){ const t=i/sr; y+=.45*((Math.random()*2-1)-y); d[i]=t<.012?0:y*Math.exp(-t*5.2); } }
    T.rev.buffer=ir; T.retour=a.createGain(); T.retour.gain.value=.5; T.rev.connect(T.retour).connect(T.comp);
    T.sec={}; T.mouille={}; for(const v of VOIES){ T.sec[v]=a.createGain(); T.sec[v].connect(T.comp); T.mouille[v]=a.createGain(); T.mouille[v].connect(T.rev); }
    T.session=null; regle(true); return T; }
  function regle(net){ if(!T) return; const a=T.a, on=id=>document.getElementById(id).checked, f=(g,v)=>net?(g.gain.value=v):g.gain.setTargetAtTime(v,a.currentTime,.015);
    for(const v of VOIES){ const x=!CASES[v]||on(CASES[v])?1:0; f(T.sec[v],x); f(T.mouille[v],x); } f(T.vol,document.getElementById("fondVol").value/100*1.5); }
  // une note jouée par un échantillon. voie : bat, bas, acc ; e : part envoyée à la réverbération
  function joue(inst,midi,t,dur,vol,pan,e,voie){ const B=banque[inst]; if(!B) return; const a=audio(), M=table();
    let n=null; for(const k in B) if(n===null || Math.abs(k-midi)<Math.abs(n-midi)) n=+k;
    const x=B[n], s=a.createBufferSource(), g=a.createGain(); s.buffer=x.buf; t=Math.max(t,a.currentTime);
    if(inst!=="batterie") s.playbackRate.value=Math.pow(2,(midi-n)/12);
    let sortie=g;
    if(a.createStereoPanner && pan){ const p=a.createStereoPanner(); p.pan.value=pan; g.connect(p); sortie=p; }
    if(!M.session){ M.session=[]; for(const v of VOIES){ const d=M.session[v]=a.createGain(), w=M.session[v+"R"]=a.createGain(); d.connect(M.sec[v]); w.connect(M.mouille[v]); M.session.push(d,w); } }
    const v=voie||famille[inst]||"acc"; sortie.connect(M.session[v]);
    if(e){ const r=a.createGain(); r.gain.value=e*.3; sortie.connect(r); r.connect(M.session[v+"R"]); }
    if(x.boucle){ s.loop=true; s.loopStart=x.boucle[0]; s.loopEnd=x.boucle[1]; g.gain.setValueAtTime(0,t); g.gain.linearRampToValueAtTime(vol,t+(inst==="violoncelle"||dur<.7?Math.min(.05,dur*.3):Math.min(.22,dur*.4))); g.gain.setValueAtTime(vol,t+dur); g.gain.linearRampToValueAtTime(0,t+dur+(dur<.7?.1:.3)); dur+=.3; }
    else { g.gain.setValueAtTime(vol,t); if(inst!=="batterie"){ g.gain.setValueAtTime(vol,t+Math.max(.02,dur-.03)); g.gain.linearRampToValueAtTime(0,t+dur+.05); dur+=.05; } else dur=x.buf.duration; }
    s.connect(g); s.start(t,x.debut); s.stop(t+dur+.02); sons.add(s); s.onended=()=>sons.delete(s); }
  // arrêt sans claquement : la session en cours s'éteint en 40 ms
  function coupe(){ if(!T || !T.session) return; const t=T.a.currentTime, S0=T.session; T.session=null;
    for(const g of S0) g.gain.setTargetAtTime(0,t,.012);
    setTimeout(()=>{ for(const g of S0) g.disconnect(); },300); }

  // ---- harmonie
  const hasard=(m,i,k)=>{ const x=Math.sin(m*127.1+i*311.7+k*74.7)*43758.5453; return x-Math.floor(x); };   // toujours le même pour une même mesure
  const reel=pc=>((pc+TRANSPO)%12+12)%12;
  const grave=pc=>31+((reel(pc)-31%12)+12)%12;                                         // basse entre sol0 et fa#1 réels (31 à 42)
  const memo={};
  // accord serré dans le registre, dans le renversement le plus proche du précédent
  function voicing(cle,pcs,bas,haut){ const p=[...new Set(pcs.map(reel))], M=memo[cle]; const sig=p.join(); if(M && M.sig===sig) return M.n;
    let choix=null; for(let d=bas;d<=haut-7;d++){ if(!p.includes(d%12)) continue; const n=[]; for(let x=d;n.length<p.length && x<=haut+2;x++) if(p.includes(x%12)) n.push(x);
      if(n.length<p.length) continue; const ref=M?M.n:null, c=ref?n.reduce((s,x)=>s+Math.min(...ref.map(y=>Math.abs(x-y))),0)+Math.abs(n[0]-ref[0])*.3:Math.abs(d-(bas+haut)/2+3); if(!choix || c<choix.c) choix={c,n}; }
    const n=choix?choix.n:p.map(x=>bas+((x-bas%12)+12)%12).sort((x,y)=>x-y); memo[cle]={sig,n}; return n; }

  function nomStyle(m,tpm,compose){ let c=styleVoulu(m); if(c==="auto") c=styleAuto(m);
    if(compose) return tpm===6?"slow":"berceuse"; if(tpm===3) return "valse";
    return c==="valse"?"pop":c==="slow"?"ballade":(S[c]?c:"pop"); }
  const ligne=(l,m)=>l?l[m%l.length]:null;

  // un temps (une noire) de l'accompagnement : mesure m, temps b, sec = durée d'une noire, t0 = instant audio
  // debut = première mesure du passage (pour compter les phrases de 4 et 8 mesures)
  function temps(m,b,sec,t0,tpm,compose,debut){
    const nom=nomStyle(m,tpm,compose), st=S[nom], q=sec/4, mm=m-(debut||0), n=(st.b[0]).length, long=Math.min(n,tpm*4);
    const phrase8=mm%8===7, rel=(b===tpm-1 && tpm>=4)?(phrase8?st.grande:(mm%4===3?st.petite:0)):0;
    const monte=1+.1*((mm%8)/7);                                                       // la phrase gonfle un peu vers sa fin
    for(let k=0;k<4;k++){ const i=(Math.round(b*4)+k)%n; let dt=k*q; if(st.swing && k===2) dt=st.swing*sec;
      const t=t0+dt, h=x=>1+(hasard(m,i,x)-.5)*.2, der=(x,ms)=>(hasard(m,i,x+9)-.5)*2*ms/1000;
      if(rel){ const c=rel[0][k]; if(c!=="."){ const [nn,v,p]=TOMS[c]; joue("batterie",nn,t,0,v*(.75+k*.1)*h(1),p,.5); } if(k===0) joue("batterie",36,t,0,.5,0,0); }
      else for(const z in BAT){ const l=ligne(st[z],mm); if(!l || l[i]===".") continue; const [nn,v,p]=BAT[z]; joue("batterie",nn,Math.max(t0,t+(z==="k"?0:der(z.charCodeAt(0),4))),0,v*(+l[i]/8)*h(z.charCodeAt(0))*monte,p,z==="k"?0:.5); }
      if(i===0 && b===0 && mm%8===0 && mm>0 && st.grande) joue("batterie",49,t,0,.3,.25,.6);
      const acc=FOND&&!sansHarmonie(m)?accordA(m,b+k/4):null; if(!acc) continue;
      const r=acc[2], pcs=acc[3], a7=x=>pcs.includes((r+x)%12), quinte=a7(7)?(r+7)%12:r, tierce=a7(4)?(r+4)%12:a7(3)?(r+3)%12:quinte, sixte=a7(10)||a7(3)?(r+10)%12:(r+9)%12;
      const lb=ligne(st.b,mm), cb=lb[i];
      if(cb!=="."){ const g0=grave(r); let nn=g0; let lg=1; while(lg<12 && i+lg<long && lb[i+lg]===".") lg++;
        if("fts".includes(cb)){ nn=grave(cb==="f"?quinte:cb==="t"?tierce:sixte); if(nn<g0) nn+=12; if(nn>45) nn-=12; }
        if(cb==="o") nn+=12;
        if(cb==="a"){ const s=accordA(m+1,0), g1=grave((s||acc)[2]); nn=(g1===g0)?(()=>{ let y=grave(quinte); return y>g0+7?y-12:y; })():(g1>g0?g1-1:g1+1); if(nn<28) nn+=12; }
        joue(st.basse,nn,Math.max(t0,t+der(2,2)),Math.min(q*lg*.94,1.7),.4*h(2)*(i===0?1.08:1),0,0); }
      st.acc.forEach((A,j)=>{ const l=ligne(A.p,mm), c=l[i]; if(c===".") return; const v=A.v*1.75*(+c/8)*h(20+j), nn=voicing(nom+j,pcs,A.bas,A.haut);
        if(A.m==="a"){ const o=[...nn,nn[0]+12], tour=o.length>=5?[0,1,2,3,4,2]:[0,1,2,3,2,1]; joue(A.i,o[tour[(i>>1)%6]],Math.max(t0,t+der(30+j,5)),Math.min(q*A.d,1.8),v,A.pan,.7); }
        else { const o=A.i==="piano"?nn:[...nn,nn[0]+12], bas=(i>>1)%2===0, pas=A.i==="piano"?.002:Math.min(.012,q*.12), d0=der(30+j,4);
          (bas?o:[...o].reverse()).forEach((x,z)=>joue(A.i,x,Math.max(t0,t+d0+z*pas),Math.min(q*A.d,1.8),v*(1-.05*z)*.62,A.pan,.6)); } });
      const neuf=(i===0 && b===0) || (Math.abs(acc[1]-(b+k/4))<.01 && acc[0]===m);
      if(st.nappe && neuf){ let fin=tpm; for(const c of FOND) if(c[0]===m && c[1]>b+k/4+.01){ fin=c[1]; break; }
        voicing("nappe",pcs,55,72).forEach((x,z)=>joue("cordes",x,t,(fin-b-k/4)*sec,st.nappe*.8,z%2?.4:-.4,.9)); }
    } }
  // dernier accord d'un morceau : tenu toute la mesure, sans relance (pot-pourri, avant un silence)
  function tenu(m,sec,t,tpm){ joue("batterie",49,t,0,.3,.25,.6); joue("batterie",36,t,0,.5,0,0); const acc=FOND&&!sansHarmonie(m)?accordA(m,0):null; if(!acc) return;
    const d=tpm*sec*.95; joue("basse",grave(acc[2]),t,Math.min(d,1.8),.42,0,0);
    voicing("fin",acc[3],57,74).forEach((x,z)=>{ joue("piano",x,t,Math.min(d,1.9),.4,.3,.7); joue("cordes",x,t,d,.22,z%2?.4:-.4,.9); }); }
  const instruments=noms=>{ const r=new Set(["batterie"]); for(const n of noms){ const s=S[n]; if(!s) continue; if(FOND){ r.add(s.basse); s.acc.forEach(A=>r.add(A.i)); if(s.nappe) r.add("cordes"); if(FOND.some(c=>c[4])){ r.add("cordes"); r.add("piano"); r.add("basse"); } } } return [...r]; };
  const pret=noms=>Promise.all(noms.map(charge));
  return {S,joue,temps,tenu,coupe,regle,charge,pret,instruments,nomStyle,table,oublie:()=>{ for(const k in memo) delete memo[k]; }};
})();
