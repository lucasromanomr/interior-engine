// Materiais do quarteirão: textura procedural, desgaste, interior das janelas, água da chuva e pele. Tudo em espaço de mundo,
// porque as malhas só têm posição e normal. Cada cor pertence a uma família, e cada família é um único programa de shader.
import * as T from 'three';
import { AJUSTE, campo, comodosVisiveis, criaAlturas, fundeAndar, poeAlturas, poeVisiveis, semLote, visto } from '../lod.js';

const VIDROS = ['#5f7785', '#6d8794', '#54697a', '#7c95a0', '#4b5f6e'];
const REBOCO = 0, CALCADA = 1, ASFALTO = 2, TELHA = 3, MADEIRA = 4, METAL = 5, JANELA = 6, GRAMA = 7, CARRO = 8, VIDRO = 9, PISO = 10, FAIXA = 11;
const GRUPOS = [
  [CALCADA, '#c6c1b5 #e9e2d3'], [ASFALTO, '#55595d #8f9191'], [TELHA, '#c0663f #a65332 #3f7fb3'], [MADEIRA, '#7b6a58'], [JANELA, VIDROS.join(' ')],
  [GRAMA, '#88a36d #86a76a #86a06c'], [CARRO, '#e9e9e6 #c4c8cb #9aa0a5 #3a3e43 #24272b #b23a35 #34537e #d8d3c4'], [VIDRO, '#2c363e #506674'], [FAIXA, '#e2b84a #eceae3 #ecebe6'],
  [METAL, '#f4f4f1 #d6d5ce #b7b6ae #6f7a80 #8c9195 #dfe1df #e4e6e4 #5560a0 #4f7fb0 #f3f2ee #5d6b62 #f4f2ec #d5574b #e9b441 #4aa3c4/folha #6b7b85 #8d9296 #d9dcdc #8fa39a #33373a #e8ecef #b9bdc0 #1d1f21 #f3efdc #a32b28 #fbfaf6'],
  [PISO, '#dedad0 #6f6357 #f3f1ea #dbb98a #b4b1a9 #c6c3ba #a89e8f #c4bbac #94897a #b8ae9f #9f9484 #877d70 #b5ad9c #cbc4b4 #a9a69d #c9bfae #f2efe8']];
const PULA = /^#(4db4cf|66c6dc|9db3a5|4f7d47|639256)|\/vidro/;      // piscina, telas e sebes são de outros módulos

// Ruído ladrilhável: R grão fino, G manchas, BA normal do grão. Os mipmaps levam tudo à média, e o detalhe some de longe.
function ruido(n = 256) {
  let s = 7; const sorte = () => (s = Math.imul(s ^ s >>> 15, 2246822519) + 0x6D2B79F5 | 0, (s >>> 8 & 65535) / 65535);
  const fbm = (p, oitavas) => { const r = new Float32Array(n * n); let peso = 1; for (let o = 0; o < oitavas; o++, p *= 2, peso *= .55) { const g = Float32Array.from({ length: p * p }, sorte), k = p / n; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const X = x * k, Y = y * k, i = X | 0, j = Y | 0, a = X - i, b = Y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), i1 = (i + 1) % p, j1 = (j + 1) % p * p, j0 = j * p; r[y * n + x] += peso * ((g[j0 + i] * (1 - u) + g[j0 + i1] * u) * (1 - v) + (g[j1 + i] * (1 - u) + g[j1 + i1] * u) * v); } } let a = 1e9, b = -1e9; for (const v of r) { a = Math.min(a, v); b = Math.max(b, v); } return r.map(v => (v - a) / (b - a)); };
  const f = fbm(24, 4), g = fbm(4, 6), d = new Uint8Array(n * n * 4), em = (x, y) => f[(y + n) % n * n + (x + n) % n], c = v => Math.max(0, Math.min(255, 127.5 + v * 420));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * n + x; d.set([f[i] * 255, g[i] * 255, c(em(x - 1, y) - em(x + 1, y)), c(em(x, y - 1) - em(x, y + 1))], i * 4); }
  const t = new T.DataTexture(d, n, n); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}

// Medidas de cada face: posição dentro dela e tamanho, em metros (altura negativa: triângulo). Dão a borda, o peitoril, a fiada de telhas e a célula da janela.
function mede(geo, janela) {
  if (geo.attributes.aQ || geo.index || !geo.attributes.normal) return;
  const p = geo.attributes.position.array, N = geo.attributes.normal.array, n = p.length / 3, q = new Float32Array(n * 4), igual = (a, b) => p[a * 3] === p[b * 3] && p[a * 3 + 1] === p[b * 3 + 1] && p[a * 3 + 2] === p[b * 3 + 2];
  for (let i = 0; i + 2 < n;) {
    const quad = i + 5 < n && igual(i, i + 3) && igual(i + 2, i + 4), k = quad ? 6 : 3, a = i * 3; let ux = p[a + 3] - p[a], uy = p[a + 4] - p[a + 1], uz = p[a + 5] - p[a + 2]; const w = Math.hypot(ux, uy, uz) || 1; ux /= w; uy /= w; uz /= w;
    const nx = N[a], ny = N[a + 1], nz = N[a + 2], vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux; let h = 0;
    for (let j = i; j < i + k; j++) { const x = p[j * 3] - p[a], y = p[j * 3 + 1] - p[a + 1], z = p[j * 3 + 2] - p[a + 2]; q[j * 4] = x * ux + y * uy + z * uz; h = Math.max(h, q[j * 4 + 1] = x * vx + y * vy + z * vz); }
    let s = 0; if (janela) { s = Math.sin(p[a] * 12.9898 + p[a + 1] * 78.233 + p[a + 2] * 37.719) * 43758.5453; s = Math.floor((s - Math.floor(s)) * 1024) * 32; }
    for (let j = i; j < i + k; j++) { q[j * 4 + 2] = w + s; q[j * 4 + 3] = quad ? h : -h; } i += k;
  }
  geo.setAttribute('aQ', new T.BufferAttribute(q, 4));
}

const PARS = `
uniform sampler2D uRuido; uniform float uTempo, uNoite, uChuva, uMolhado; uniform vec3 uCeuCor, uNevoaCor;
varying vec4 vQ; varying vec3 vMp, vMn;
float mh(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec3 mCeu(vec3 r){ vec3 c=mix(uNevoaCor,uCeuCor,smoothstep(0.,.7,r.y)); c=mix(uNevoaCor*vec3(.42,.43,.45),c,smoothstep(-.75,.15,r.y)); 
#ifdef USE_ENVMAP
  return c*.45;                         // o módulo de céu já reflete por mapa de ambiente e já escurece as cores à noite
#else
  return c*mix(1.,.3,uNoite);
#endif
}
vec2 mPingo(vec2 p){ vec2 s=vec2(0.); for(int i=0;i<2;i++){ vec2 q=p*(i==0?2.3:3.7)+float(i)*7.3, c=floor(q); float a=mh(c), t=fract(uTempo*(.9+a*.5)+a*9.), l; vec2 d=fract(q)-.5-(vec2(a,mh(c+5.7))-.5)*.4; l=length(d); s+=d/max(l,.01)*sin((l-t*.45)*50.)*smoothstep(.09,0.,abs(l-t*.42))*(1.-t); } return s; }
`;
const CORPO = `
#ifdef TEM_REFLEXO
#define mVolta(r,c,l) refVolta(vMp,r,l,c)
#else
#define mVolta(r,c,l) (c)
#endif
{
  vec3 N=normalize(vMn), V=isOrthographic?-vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]):normalize(vMp-cameraPosition);
  bool deitado=abs(N.y)>.7; vec3 eT=deitado&&FAM!=3?vec3(1.,0.,0.):normalize(cross(vec3(0.,1.,0.),N)+vec3(1e-5,0.,0.)), eB=cross(N,eT);
  vec2 p=vec2(dot(vMp,eT),dot(vMp,eB)), nt=vec2(0.); float px=length(fwidth(vMp))*.7, perto=1.-smoothstep(.02,.1,px), nv=clamp(-dot(N,V),0.,1.);
  vec4 fino=texture2D(uRuido,p*.6), macro=texture2D(uRuido,p*.037+vec2(.31,.17)); vec3 c=diffuseColor.rgb; float rug=.88, met=0., poro=.34, m=macro.g-.5, g=fino.r-.5;
  bool quad=vQ.w>0.; float emPe=1.-abs(N.y), chao=vMp.y-.15;
#if FAM==6
  // Sala falsa: o raio de visão entra pelo vidro e acha parede, piso, teto, móvel ou cortina
  float w=mod(vQ.z,32.), id=floor(vQ.z/32.+.001), s1=fract(id*.61803), s2=fract(id*.7549), s3=fract(id*.5698), h=abs(vQ.w), peit=h>1.9?.1:1., prof=2.6+s2*1.4;
  vec3 o=vec3(vQ.xy,0.), d=vec3(dot(V,eT),V.y,max(.03,-dot(V,N))); d.xy+=(1.-step(vec2(1e-4),abs(d.xy)))*1e-4;
  vec3 lo=vec3(-.8,-peit,0.), hi=vec3(w+.8,h+.35,prof), k3=(mix(lo,hi,step(vec3(0.),d))-o)/d; float t=min(k3.x,min(k3.y,k3.z)); vec3 hit=o+d*t;
  vec3 tinta=mix(mix(vec3(.80,.72,.60),vec3(.62,.70,.72),step(.6,s2)),vec3(.78,.55,.44),step(.88,s3)), sala=tinta;
  if(t==k3.y) sala=d.y<0.?mix(vec3(.42,.27,.16),vec3(.55,.52,.47),step(.55,s3)):vec3(.88); else if(t==k3.x) sala*=.86;
#if NIV>1
  if(t==k3.y&&d.y<0.) sala*=.9+.2*step(.5,fract(hit.x*2.2))*perto;
  if(t==k3.z){ vec2 r=abs(hit.xy-vec2(w*(.3+.4*s1),h*.5)); if(r.x<.42&&r.y<.3) sala=r.x>.37||r.y>.25?vec3(.12):mix(vec3(.25,.4,.5),vec3(.75,.45,.25),s3); }
  { vec3 a=vec3(w*(.1+.5*s3)-.5,-peit,prof-.75), b=a+vec3(1.5,.55+.75*s1,.75), t0=(a-o)/d, t1=(b-o)/d, e=min(t0,t1), f=max(t0,t1); float te=max(e.x,max(e.y,e.z)); if(te<min(f.x,min(f.y,f.z))&&te>0.&&te<t){ t=te; hit=o+d*t; sala=mix(vec3(.30,.36,.42),vec3(.48,.30,.19),step(.5,s2))*(te==e.y?1.35:te==e.x?.75:1.); } }
#endif
  float cort=0.; { vec2 q=(o+d*(.14/d.z)).xy; float ab=s2<.3?0.:s3>.86?.52:.1+.26*s1, x=min(q.x,w-q.x)/w; cort=step(x,ab)*step(q.y,h+.1); if(cort>.5){ sala=mix(vec3(.86,.83,.77),mix(vec3(.62,.66,.62),vec3(.72,.52,.42),s1),step(.6,s2));
#if NIV>1
    sala*=.84+.16*mix(.5,.5+.5*sin(q.x*42.),perto);
#endif
    hit=vec3(q,.3); } }
  float luz=step(s1,.46)*smoothstep(.15+s2*.6,.35+s2*.6,uNoite); vec3 dl=hit-vec3(w*.5,h+.1,prof*.45), cl=mix(mix(vec3(1.,.60,.27),vec3(1.,.77,.48),s2),vec3(.45,.62,1.),step(.93,s3));
  float brilho=(.55+.6*s3)/(1.+dot(dl,dl)*.32); if(cort>.5) brilho=.34;
  float fr=min(.6,.07+.8*pow(1.-nv,3.)); vec3 r=reflect(V,N); float nuvem=texture2D(uRuido,r.xy*.23+r.zz*.11+vMp.xy*.004).g;
  totalEmissiveRadiance=(sala*brilho*2.1+.09)*cl*luz+mVolta(r,mCeu(r+vec3(0.,(nuvem-.5)*.7,0.)),.6)*fr*(1.-.5*luz);
  c=mix(sala*.62*exp(-hit.z*.3),diffuseColor.rgb,.22)*(1.-fr); c*=.72+.28*smoothstep(0.,.22,min(h-vQ.y,min(vQ.x,w-vQ.x))); rug=.14; poro=0.;
#elif FAM==9
  float fr=min(.55,.09+.8*pow(1.-nv,3.)); vec3 r=reflect(V,N); totalEmissiveRadiance+=mVolta(r,mCeu(r),1.2)*fr; c*=1.-fr*.5; rug=.12; poro=0.;
#elif FAM==8
  float fr=.045+.75*pow(1.-nv,4.); c*=1.+m*.06; c=mix(c,vec3(.23,.2,.17),smoothstep(.55,.0,vMp.y-.2+g*.3)*.3); vec3 r=reflect(V,N); totalEmissiveRadiance+=mVolta(r,mCeu(r),2.5)*fr; rug=.3+g*.1; met=.12; poro=.08; nt=(fino.ba-.5)*.03;
#elif FAM==3
  // Telha capa e canal: ondas ao longo do beiral e fiadas subindo a água
  float longe=1.-smoothstep(.04,.16,px), x=vQ.x/.26, y=vQ.y/.42, fi=floor(y), fy=fract(y), ang=(x)*6.28318; vec2 cel=vec2(floor(x),fi);
  c*=1.+longe*(.17*sin(ang)-.05+(mh(cel)-.5)*.26-.3*smoothstep(.86,1.,fy)); c*=1.+m*.4+g*.2; c=mix(c,vec3(.12,.11,.08),smoothstep(.56,.8,macro.g+g*.25)*.32);
  nt=vec2(-cos(ang)*.5,(fy-.5)*-.22)*longe+(fino.ba-.5)*.3; rug=.8;
#elif FAM==2||FAM==11
  float grao=texture2D(uRuido,p*2.3).r-.5; c*=1.+m*.3+g*.16+grao*.34*perto; nt=(texture2D(uRuido,p*2.3).ba-.5)*.5+(fino.ba-.5)*.2; rug=.9;
#if FAM==2
  vec2 rc=p/vec2(9.,6.), ri=floor(rc), rf=(fract(rc)-.5)*vec2(9.,6.); float ra=mh(ri); vec2 tam=vec2(1.1+ra*8.,.8+mh(ri+3.)*1.3), rd=abs(rf-(vec2(mh(ri+1.),mh(ri+2.))-.5)*2.)-tam; float rm=max(rd.x,rd.y)+g*.12;
  if(ra<.2){ c*=1.-.2*smoothstep(px,-px,rm); c*=1.-.28*smoothstep(.05+px,.02,abs(rm))*(1.-smoothstep(.06,.2,px)); }
  float f=texture2D(uRuido,p*.075).g, linha=(1.-smoothstep(.0,.007+px*.06,abs(f-.5)))*smoothstep(.56,.7,texture2D(uRuido,p*.021+.4).g)*(1.-smoothstep(.03,.13,px)); c*=1.-.42*linha;
#else
  c=mix(c,vec3(.1,.105,.11),smoothstep(.5,.72,fino.r*.6+macro.r*.45)*.55); rug=.7;
#endif
#elif FAM==7
  c*=1.+m*.5+g*.45; c=mix(c,c*vec3(1.22,1.05,.62),smoothstep(.5,.75,texture2D(uRuido,p*.09).g)*.45); nt=(fino.ba-.5)*.9; rug=.95; poro=.2;
#elif FAM==4
  float veio=texture2D(uRuido,vec2(p.x*.25,p.y*3.)).r-.5; c*=1.+veio*.5+m*.2; nt=vec2(0.,veio*.4); rug=.75;
#elif FAM==5
  c*=1.+m*.08+g*.05; nt=(fino.ba-.5)*.05; rug=.46+g*.25+m*.2; met=.15; poro=.1;
#else
  // Reboco, calçada e piso
  c*=1.+m*(FAM==0?.13:.24)+g*(FAM==0?.09:.17); c*=mix(vec3(1.015,1.,.975),vec3(.98,1.,1.02),macro.r); nt=(fino.ba-.5)*(FAM==0?.34:.42); rug=FAM==0?.9:.82; rug+=g*.15;
#if FAM==1
  if(deitado){ vec2 l=p/1.2, i=floor(l), a=(.5-abs(fract(l)-.5))*1.2; float j=1.-smoothstep(.012,.022+px,min(a.x,a.y)), some=1.-smoothstep(.05,.2,px); c*=1.+(mh(i)-.5)*.15*(.35+.65*some); c*=1.-.36*j*some; nt*=1.-j; }
#endif
#if FAM==0
  c*=mix(.955,1.03,smoothstep(0.,45.,vMp.y));
  if(emPe>.7){
    float esc=texture2D(uRuido,vec2(p.x*.42,p.y*.03)).r, sobra=quad&&vQ.w<2.7&&vQ.z<2.8&&vQ.w>.9?1.-smoothstep(.0,1.5,vQ.w-vQ.y):0.;
    c*=1.-sobra*smoothstep(.42,.75,esc)*.24*(.45+.55*smoothstep(.42,.1,abs(abs(vQ.x-vQ.z*.5)-vQ.z*.5+.08)));       // escorrido sob o peitoril, mais forte nos cantos
    c*=1.-smoothstep(.55,.9,esc)*.055*(.5+macro.g);
    c=mix(c,vec3(.24,.20,.15),smoothstep(1.1,0.,chao+g*.9)*.2);
    if(quad&&min(vQ.z,vQ.w)<.24) c*=.84;                                // requadro do vão
    if(quad&&vQ.w<1.15&&vQ.w>.5) c=mix(c,vec3(.72,.70,.65),smoothstep(.07,.0,vQ.w-vQ.y+g*.12)*.16*perto);
  }
#endif
#endif
#if FAM==1||FAM==10||FAM==5||FAM==4
  if(quad){ vec2 a=min(vQ.xy,vQ.zw-vQ.xy); float b=smoothstep(.035,.0,min(a.x,a.y)+g*.07)*perto*step(.1,min(vQ.z,vQ.w)); c=mix(c,FAM==5?c*.72:c*1.22,b*.5); rug+=b*.15; }
#endif
#if FAM!=6
  c*=mix(1.,.66+.34*smoothstep(-.05,.5,chao),clamp(emPe*2.-1.,0.,1.)*step(-.2,chao)); if(N.y<-.5) c*=.8;       // contato com o chão e faces viradas para baixo
#endif
  // Chuva: escurece o que é poroso, deixa liso, e junta poça no que é plano
  if(uMolhado>.001){
    float mo=uMolhado*(deitado?1.:.7), poca=0.; vec3 Nn=N;
#if FAM==1||FAM==2||FAM==10||FAM==11
    if(N.y>.9){ float a=texture2D(uRuido,p*.055+.13).g*.8+macro.g*.2; poca=smoothstep(.6,.66,a+g*.05)*smoothstep(.2,.85,uMolhado); nt*=1.-poca; if(uChuva>.01&&px<.09) nt+=mPingo(p)*.16*uChuva*(.25+.75*poca)*(1.-smoothstep(.03,.09,px)); Nn=normalize(N+eT*nt.x+eB*nt.y); }
#endif
    c*=1.-mo*poro-poca*.22; rug=mix(rug,mix(rug*.5,.17,poca),mo);
    float f=(.03+.75*pow(1.-clamp(-dot(Nn,V),0.,1.),3.))*(poca*1.6+(poro>0.?.22:0.)*mo*(deitado?1.:.35)); vec3 r=reflect(V,Nn), rc=mCeu(r)*1.5;
#if defined(TEM_REFLEXO)&&FAM!=7
    if(refPlano.y==2.&&N.y>.9){ vec4 q=refLe(vMp,reflect(V,normalize(mix(N,Nn,.4))),mix(.2,.012,poca)); rc=mix(rc,q.rgb,q.a); refPeso=q.a*poca; }
#endif
    totalEmissiveRadiance+=rc*f;
  }
  diffuseColor.rgb=max(c,0.); roughnessFactor=clamp(rug,.05,1.); metalnessFactor=met;
#if NIV<1
  nt*=0.;
#endif
  normal=normalize((viewMatrix*vec4(N+eT*nt.x+eB*nt.y,0.)).xyz)*(dot(normal,(viewMatrix*vec4(N,0.)).xyz)<0.?-1.:1.);
}
`;

// Pele: a luz passa um pouco da linha da sombra, avermelhada, e o contorno pega a cor do céu
export function pele(F, m) {
  if (!m || m.userData.pele) return m; m.userData.pele = true;
  m.onBeforeCompile = s => {
    F.injeta(s); if (!F.nivel) return;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uCeuCor; uniform float uNoite;').replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS>0
  { float nl=dot(normal,directionalLights[0].direction), passa=smoothstep(-.55,.25,nl)*(1.-smoothstep(.05,.6,nl)); reflectedLight.directDiffuse+=directionalLights[0].color*diffuseColor.rgb*vec3(1.,.34,.2)*passa*.11; }
#endif
  { float b=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.); if(isOrthographic) b=pow(1.-clamp(normal.z,0.,1.),3.); reflectedLight.indirectDiffuse+=diffuseColor.rgb*(uCeuCor*.5+vec3(.4,.14,.09))*b*mix(.45,.12,uNoite); }`);
  };
  m.customProgramCacheKey = () => 'pele' + (F.nivel ? 1 : 0); m.needsUpdate = true; return m;
}

/* ---------- Fusão: menos chamadas de desenho com a mesma imagem ---------- */
// Cada prédio tem uma malha por cor, e cada andar, uma por acabamento. Aqui as que usam o mesmo programa viram uma malha só, com a cor no vértice.
// As originais continuam na cena para o clique, os cortes e o GLB: só saem da vista, por uma esfera de contorno que nunca está no quadro
// (o Raycaster usa a esfera da geometria, e não a da malha).
const LONGE = new T.Sphere(new T.Vector3(0, 1e7, 0), 0), LUZ_POSTE = '#d9dcdc', LADO = 256;
const some = (o, v) => { if (v) o.boundingSphere = LONGE; else delete o.boundingSphere; };
const u16 = v => Math.round(Math.min(1, Math.max(0, v)) * 65535), i16 = v => Math.round(Math.min(1, Math.max(-1, v)) * 32767);
const atributos = (g, l) => { for (const [k, a, n, norma] of l) g.setAttribute(k, new T.BufferAttribute(a, n, !!norma)); return g; };

// Texturas dos móveis, todas de 256 x 256, em camadas de uma textura só. A camada 0 é branca. Cada imagem vai direto para a placa, sem passar por um canvas.
function camadas(R) {
  const onde = new Map(), livres = []; let n = 1, tex = null, vazia = false;
  const nova = q => Object.assign(new T.DataArrayTexture(null, LADO, LADO, q), { colorSpace: T.SRGBColorSpace, wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, magFilter: T.LinearFilter, minFilter: T.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: Math.min(4, R.capabilities.getMaxAnisotropy()), needsUpdate: true, onUpdate() { vazia = true; } });
  // Com dataReady falso, o three.js só reserva o espaço
  const abre = t => { t.source.dataReady = false; R.initTexture(t); vazia = false; return t; }, liga = t => { const gl = R.getContext(); R.state.activeTexture(gl.TEXTURE0); R.state.bindTexture(gl.TEXTURE_2D_ARRAY, R.properties.get(t).__webglTexture); return gl; };
  const poe = (t, i, f, vira) => { const gl = liga(t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, vira); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, LADO, LADO, 1, gl.RGBA, gl.UNSIGNED_BYTE, f); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); }, fecha = t => { const gl = liga(t); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); R.state.unbindTexture(); };
  const pinta = (t, { i, de }) => poe(t, i, de.image, de.flipY), branca = t => poe(t, 0, new Uint8Array(LADO * LADO * 4).fill(255), false);
  return {
    get tex() { return tex; }, cabe: t => t.image?.width === LADO && t.image.height === LADO && !t.image.data && t.wrapS === T.RepeatWrapping && t.wrapT === T.RepeatWrapping && !t.repeat.x !== !t.offset.x && t.repeat.x === 1 && t.repeat.y === 1 && !t.offset.y && !t.rotation && t.colorSpace === T.SRGBColorSpace,
    // Reserva as camadas de uma lista de texturas; devolve quem ficou com qual. As que ninguém usa são reaproveitadas.
    pega(l) {
      const novas = [...new Map(l.map(t => [t.source.uuid, t])).values()], falta = novas.filter(t => !onde.has(t.source.uuid)); for (const t of novas) { const o = onde.get(t.source.uuid); if (o) o.usos++; }
      if (falta.length > livres.length + (tex?.image.depth || 0) - n) for (const [k, o] of onde) if (!o.usos) { livres.push(o.i); onde.delete(k); }
      for (const t of falta) onde.set(t.source.uuid, { i: livres.pop() ?? n++, usos: 1, de: t }); const minhas = new Set(falta.map(t => onde.get(t.source.uuid))); let solto = false;
      return {
        // Se a textura tem de crescer, a antiga segue valendo até a nova estar pronta
        *pinta() {
          let t = tex, faz = [...minhas]; if (!t || n > t.image.depth) { t = abre(nova(Math.min(256, Math.ceil(n / 64) * 64))); branca(t); faz = [...onde.values()]; }
          try { for (const o of faz) { pinta(t, o); minhas.delete(o); yield; } if (faz.length) fecha(t); } finally { if (t !== tex) { if (minhas.size) t.dispose(); else { tex?.dispose(); tex = t; } } }
        },
        de: t => onde.get(t.source.uuid).i, solta() { if (solto) return; solto = true; for (const t of novas) { const o = onde.get(t.source.uuid); if (!o) continue; o.usos--; if (minhas.has(o)) { onde.delete(t.source.uuid); livres.push(o.i); } } }
      };
    },
    // O navegador pode tirar a placa da página e devolver depois: o three.js reserva a textura de novo, e ela é pintada outra vez
    confere() { if (!vazia || !tex) return; vazia = false; branca(tex); for (const o of onde.values()) pinta(tex, o); fecha(tex); }, limpa() { tex?.dispose(); tex = null; onde.clear(); livres.length = 0; n = 1; }
  };
}

function fusao(F, familiaDe) {
  const { S } = F, grupo = new T.Group(), feitos = new Map(), pisos = new Map(), mats = new Map(), planos = new Map(), cam = camadas(S.render), fila = [], avisos = new Map(); let velho = false, obra = null, frio = false, desde = 0, enganchado = false; grupo.name = 'fundidos'; grupo.matrixAutoUpdate = false; F.grupo.add(grupo);
  const idPlano = p => { if (!planos.has(p)) planos.set(p, planos.size); return planos.get(p); };
  // Uma família e um corte por material. O corte copia os planos do material que a cena pôs nas malhas originais.
  const material = (fam, lado, corte) => {
    const k = fam + '|' + lado + (corte ? '|' + corte.clippingPlanes.map(idPlano) + corte.clipIntersection + corte.clipShadows : ''); let m = mats.get(k); if (m) return m;
    m = new T.MeshStandardMaterial({ vertexColors: true, roughness: .88, side: lado }); m.name = 'fundido_' + fam; familiaDe.veste(m, fam); if (corte) Object.assign(m, { clippingPlanes: corte.clippingPlanes, clipIntersection: corte.clipIntersection, clipShadows: corte.clipShadows }); mats.set(k, m); frio = true; return m;
  };
  const tira = f => { for (const m of f.malhas) { m.removeFromParent(); m.geometry.dispose(); } for (const o of f.originais) some(o, false); f.camadas?.solta(); f.alturas?.dispose(); };

  function fundePredio(g) {
    const por = new Map(), originais = []; for (const o of g.children) {
      const m = o.isMesh && (o.userData.inteiro || o.material); if (!m?.name || m.name === LUZ_POSTE || m.transparent || !o.visible || o.userData.portao || !o.castShadow || !o.geometry.attributes.aQ || o.position.lengthSq()) continue; const fam = familiaDe.qual(m); if (fam === undefined) continue; const k = fam * 4 + m.side; if (!por.has(k)) por.set(k, { fam, lado: m.side, l: [] }); por.get(k).l.push([o, m]);
    }
    const malhas = []; for (const { fam, lado, l } of por.values()) {
      let n = 0, v = 0; for (const [o] of l) n += o.geometry.attributes.position.count; const p = new Float32Array(n * 3), N = new Int16Array(n * 4), c = new Uint16Array(n * 4), q = new Float32Array(n * 4);
      for (const [o, m] of l) { const A = o.geometry.attributes, k = A.position.count, a = A.normal.array, r = u16(m.color.r), gg = u16(m.color.g), b = u16(m.color.b); p.set(A.position.array, v * 3); q.set(A.aQ.array, v * 4); for (let i = 0; i < k; i++) { const j = (v + i) * 4; N[j] = i16(a[i * 3]); N[j + 1] = i16(a[i * 3 + 1]); N[j + 2] = i16(a[i * 3 + 2]); c[j] = r; c[j + 1] = gg; c[j + 2] = b; c[j + 3] = 65535; } v += k; originais.push(o); some(o, true); }
      const o = new T.Mesh(atributos(new T.BufferGeometry(), [['position', p, 3], ['normal', N, 4, 1], ['color', c, 4, 1], ['aQ', q, 4]]), material(fam, lado)); o.userData = { fam, lado }; o.name = 'fundido_' + g.name; o.castShadow = o.receiveShadow = true; o.matrixAutoUpdate = false; o.raycast = () => { }; grupo.add(o); malhas.push(o);
    }
    return { malhas, originais, corte: null, cores: originais.map(o => o.material.name).join() };
  }

  // Andar: as malhas opacas viram poucos blocos, e a cada desenho lod.js escolhe os trechos à vista e o detalhe de cada um. Aspereza no alfa da cor; metal e camada em aCam.
  const piso = (lado) => {
    const k = 'piso' + lado; let m = mats.get(k); if (m) return m; m = new T.MeshStandardMaterial({ vertexColors: true, side: lado }); m.name = 'fundido_piso'; mats.set(k, m); frio = true; m.customProgramCacheKey = () => 'fundido_piso';
    m.onBeforeCompile = s => {
      F.injeta(s); semLote(s); s.uniforms.uCamadas = { get value() { return cam.tex; } }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aUv; varying vec3 vCam; varying float vMetal;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCam=vec3(aUv,aCam.x); vMetal=aCam.y/255.;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform mediump sampler2DArray uCamadas; varying vec3 vCam; varying float vMetal;').replace('#include <map_fragment>', 'diffuseColor*=texture(uCamadas,vec3(vCam.xy,floor(vCam.z+.5)));').replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vColor.a;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vMetal;');
    }; return m;
  };
  const NADA = 'normalMap roughnessMap metalnessMap emissiveMap aoMap alphaMap bumpMap lightMap displacementMap envMap'.split(' ');
  const serve = o => { const m = o.isMesh && o.material, G = o.geometry; return m && !Array.isArray(m) && m.type === 'MeshStandardMaterial' && !m.transparent && !m.alphaTest && !m.vertexColors && !m.flatShading && !Object.hasOwn(m, 'onBeforeCompile') && !m.emissive.getHex() && !NADA.some(k => m[k]) && !m.clippingPlanes && (G.junta || G.index && G.attributes.uv) && o.receiveShadow && !o.renderOrder && (!m.map || cam.cabe(m.map)); };
  // O que entra na fusão sai da vista na hora: assim ninguém calcula nem envia os vértices das originais.
  function separa(g) {
    const f = { malhas: [], originais: [], muros: [], l: [] }, olha = (p, muro) => { for (const o of p.children) if (o.visible && serve(o)) f.l.push({ o, muro }); }; olha(g, -1); for (const m of g.children) if (m.userData.muro || m.name === 'soleiras') { olha(m, f.muros.length); f.muros.push({ g: m }); } f.alturas = criaAlturas(f.muros);
    if (f.l.length < 12 || new Set(f.l.map(({ o }) => o.material.map?.source.uuid)).size > 250) f.l = []; for (const { o } of f.l) { some(o, true); f.originais.push(o); } return f;
  }
  // Manda uma malha para a placa sem desenhar nada
  const palco = new T.Scene(), olho = new T.OrthographicCamera(), leva = new T.Mesh(undefined, new T.MeshBasicMaterial()), alvo = new T.WebGLRenderTarget(1, 1); leva.frustumCulled = false; palco.add(leva);
  const envia = geo => { const R = S.render, volta = R.getRenderTarget(), sm = R.shadowMap.needsUpdate, cl = R.autoClear, { start, count } = geo.drawRange; leva.geometry = geo; geo.setDrawRange(0, 0); R.shadowMap.needsUpdate = false; R.autoClear = false; R.setRenderTarget(alvo); try { R.render(palco, olho); } finally { leva.geometry = null; R.setRenderTarget(volta); R.shadowMap.needsUpdate = sm; R.autoClear = cl; geo.setDrawRange(start, count); } };
  // Em pedaços: passo() para quando acaba o tempo do quadro. Um yield 'quadro' encerra o quadro, para os envios não se juntarem.
  function* fundePiso(g, f) {
    const res = f.camadas = cam.pega(f.l.map(({ o }) => o.material.map).filter(Boolean)); yield* res.pinta(); yield 'quadro'; for (const q of f.l) q.camada = q.o.material.map ? res.de(q.o.material.map) : 0;
    const r = yield* fundeAndar(f.l, f.muros, piso);
    f.l = []; f.malhas = r.malhas; // se o andar mudar durante os envios, para() já consegue liberar os buffers
    for (const o of r.malhas) { o.name = 'fundido_piso'; if (g.userData.soleiras) o.paredes = g.userData.muros; envia(o.geometry); yield 'quadro'; }
    g.add(...r.malhas); g.updateMatrixWorld(true); f.pede = r.pede;
  }
  // O mesmo Worker pode ler o próximo lote do IndexedDB enquanto simplifica o atual.
  function* afina(f) {
    let pendentes = 0;
    for (;;) {
      while (pendentes === 2) yield 'quadro';
      const p = f.pede(); if (!p) break;
      pendentes++; p.then(() => pendentes--);
    }
    while (pendentes) yield 'quadro';
    // No máximo dois blocos em voo. Só troca o índice de uma malha viva por quadro.
    const fila = [];
    for (let i = 0; i < f.malhas.length || fila.length;) {
      while (i < f.malhas.length && fila.length < 2) {
        const o = f.malhas[i++], item = { o, pronto: false };
        fila.push(item);
        o.refina().then(r => { item.r = r; item.pronto = true; });
      }
      const a = fila.shift();
      while (!a.pronto) yield 'quadro';
      a.o.aplica(a.r); yield 'quadro';
    }
    F.S.sujo = true;
  }
  const roda = (vai, ms) => { for (const ate = performance.now() + ms; performance.now() < ate;) { const r = vai.next(); if (r.done) return true; if (r.value === 'quadro') return false; } return false; };
  const para = () => { obra.vai?.return(); tira(obra.f); obra = null; };
  const larga = g => { const f = pisos.get(g); pisos.delete(g); if (f) { tira(f); f.reserva?.limpa(g); } if (obra?.g === g) para(); avisos.get(g)?.(); avisos.delete(g); const i = fila.indexOf(g); if (i >= 0) fila.splice(i, 1); };
  // A reserva fica fora da cena, mas usa as mesmas quatro vagas da fusão. Conta os buffers
  // fixos e, enquanto o Worker não termina, espaço para até cinco listas de índices.
  const pequeno = F.celular || navigator.deviceMemory <= 4, teto = (pequeno ? 64 : 128) * 2 ** 20;
  function reserva(g, e, jogo, limpa) {
    const f = pisos.get(g); if (!f?.malhas.length) return false;
    let bytes = 0;
    for (const o of f.malhas) {
      for (const a of Object.values(o.geometry.attributes)) bytes += a.array.byteLength;
      bytes += o.geometry.index.array.byteLength * (o.niveis === 1 ? 5 : 1);
    }
    if (bytes > teto) return false;
    g.removeFromParent(); f.reserva = { e, jogo, limpa, bytes }; pisos.delete(g); pisos.set(g, f);
    const guardados = [...pisos].filter(([, p]) => p.reserva);
    let total = guardados.reduce((s, [, p]) => s + p.reserva.bytes, 0);
    while (guardados.length > (pequeno ? 1 : 2) || total > teto) { const [v, p] = guardados.shift(); total -= p.reserva.bytes; larga(v); }
    return true;
  }
  function reservado(e, jogo, retira) {
    for (const [g, f] of pisos) if (f.reserva?.e === e && f.reserva?.jogo === jogo) {
      if (retira) { f.reserva = null; pisos.delete(g); pisos.set(g, f); }
      return g;
    }
  }
  const aVista = () => { const D = S.dentro; if (D) for (const g of D.malhas.values()) if (g.visible) return g; };
  // Enquanto o andar que se abriu não fica pronto, o último quadro continua na tela. Um andar montado antes da hora (aqueceFora) é fundido fora da cena.
  function engancha() {
    enganchado = true; const desenha = F.desenha, fora = F.aqueceFora; F.desenha = () => { if (obra?.visto && performance.now() - desde < 3000) { S.sujo = true; return; } desenha(); };
    if (fora) F.aqueceFora = async g => { if (F.nivel && g?.userData.muros && !pisos.has(g)) { const solta = () => larga(g); g.children.find(o => o.userData.muro)?.children[0]?.geometry.addEventListener('dispose', solta); fila.push(g); await Promise.race([new Promise(f => avisos.set(g, f)), new Promise(f => setTimeout(f, 8000))]); } const f = pisos.get(g), fez = new Set(), tipos = new Set(); for (const o of f?.originais || []) { const k = !!o.material.map + '|' + o.material.side; if (tipos.has(k)) fez.add(o); tipos.add(k); }      /* uma de cada tipo ainda é compilada: as portas do jogo usam os mesmos shaders */ return fora(f ? { traverse: q => g.traverse(o => fez.has(o) || q(o)), traverseVisible() { } } : g); };
  }

  // Em terceira pessoa, só os cômodos com linha de vista pelos vãos, e as portas deles
  function comodos() { const J = F.jogo(); veComodos(J); for (const p of J?.portas || []) { const v = visto(p.i.X, p.i.Z); if (v !== (p.aVista ?? true)) { p.aVista = v; p.g.traverse(o => { if (o.isMesh) some(o, !v); }); } } }
  function veComodos(J) {
    const D = S.dentro, A = J?.andar; if (!A || !D?.aberto || !S.cam.isPerspectiveCamera || Math.abs(A.y - (D.k ? D.h + .02 : .28)) > .01) return poeVisiveis(null, null);
    A.vaos ||= A.infos.filter(i => /^(porta|passagem|janela)/.test(i.o.modulo)).map(i => ({ x: i.X, z: i.Z, giro: i.giro, L: i.L })); const g = aVista(), abertas = []; if (g) for (const m of g.children) if ((!m.visible || m.scale.y < 1) && m.userData.muro?.[0] === 'm') abertas.push(m.userData.muro); S.cam.updateMatrixWorld(); poeVisiveis(A.salas, comodosVisiveis(A.salas, A.vaos, S.cam.position, A.y, abertas, campo(S.cam)));
  }

  return {
    // Só refaz o prédio que mudou: cada grupo da cena é desenhado uma vez e trocado inteiro
    reserva, reservado,
    refez() { velho = true; for (const [g, f] of pisos) if (f.reserva) larga(g); },
    funde() { velho = false; if (!F.nivel) return; const vivos = new Set([...S.fixos, ...S.predios.values()].filter(g => !g.position.lengthSq() && !g.rotation.y)); /* as torres do bairro são giradas: ficam como estão */ vivos.forEach(g => { if (g.name === 'plantas') vivos.delete(g); }); for (const [g, f] of feitos) if (!vivos.has(g)) { tira(f); feitos.delete(g); } for (const g of vivos) if (!feitos.has(g)) feitos.set(g, fundePredio(g)); },
    nivel(n) { velho = true; if (n) return; for (const f of feitos.values()) tira(f); for (const g of pisos.keys()) larga(g); if (obra) para(); for (const f of avisos.values()) f(); avisos.clear(); fila.length = 0; feitos.clear(); pisos.clear(); cam.limpa(); poeVisiveis(null, null); },
    passo() {
      if (!enganchado) engancha(); if (velho) this.funde(); cam.confere(); AJUSTE.camera = S.cam; const D = S.dentro, vivas = D ? [...D.malhas.values()] : [], g = aVista();
      for (const [p, f] of pisos) if (!f.reserva && (f.entrou ||= vivas.includes(p)) && !vivas.includes(p)) larga(p);
      comodos(); this.abre(g); if (!obra && fila.length) { const q = fila.shift(); obra = { g: q, f: separa(q) }; obra.vai = fundePiso(q, obra.f); }
      if (!obra) {
        let f = pisos.get(g); if (!f?.afina) { f = null; for (const p of pisos.values()) if (p.afina) { f = p; break; } }
        if (f && roda(f.afina, S.jogo ? 1.5 : 3)) f.afina = null;
        return;
      }
      let fim = true; try { fim = !obra.f.l.length && !obra.f.malhas.length || roda(obra.vai, S.jogo ? 2 : obra.visto ? 14 : 4); } catch (x) { console.error('fusão do andar', x); tira(obra.f); obra.f = { malhas: [], originais: [] }; } if (!fim) return;
      const { g: q, f } = obra; obra = null; pisos.delete(q); pisos.set(q, f); if (f.pede) f.afina = afina(f); avisos.get(q)?.(); avisos.delete(q); for (const [v] of pisos) { if (pisos.size < 5) break; if (v !== g && v !== q) larga(v); }
      if (frio) { frio = false; if (q === g) F.segura(F.aqueceFora(q)); } if (q === g) S.render.shadowMap.needsUpdate = true;
    },
    // Um andar que acabou de aparecer passa na frente. Chamado também antes do desenho, para as originais nunca chegarem a ser vistas.
    abre(g) { if (!g || pisos.has(g) || obra?.visto && obra.g === g) return; if (obra?.g === g) { obra.visto = true; desde = performance.now(); return; } if (obra) { const q = obra.g; para(); if (avisos.has(q)) fila.unshift(q); } const i = fila.indexOf(g); if (i >= 0) fila.splice(i, 1); desde = performance.now(); obra = { g, visto: true, f: separa(g) }; obra.vai = fundePiso(g, obra.f); },
    // Logo antes do desenho: acompanha quem a cena escondeu ou cortou
    sincroniza() {
      const v = aVista(); this.abre(v); const p = pisos.get(v); if (p?.alturas) poeAlturas(p.alturas, p.muros);
      for (const [g, f] of feitos) { const o = f.originais[0]; if (!o) continue; const c = o.userData.inteiro ? o.material : null; if (c !== f.corte) { f.corte = c; for (const m of f.malhas) m.material = material(m.userData.fam, m.userData.lado, c); } for (const m of f.malhas) m.visible = g.visible; }
// Os materiais cortados ficam guardados: são poucos, e recompilar a cada entrada num prédio trava
    }
  };
}

export function cria(F) {
  const { S, Q } = F, familia = new Map(), usados = new Set(), uRuido = { value: ruido() }, compila = [], chave = [], niv = () => F.nivel > 1 ? F.q?.pos ?? 2 : 0; let espera = 0;      // detalhe do shader: acompanha o pós, que é o outro custo por pixel
  for (const [f, l] of GRUPOS) for (const c of l.split(' ')) familia.set(c, f);
  for (const l of Q.lotes) if (!familia.has(l.cor)) familia.set(l.cor, CALCADA); for (const q of Q.quadras) { familia.set(q[4], PISO); familia.set(q[5], PISO); } for (const b of Q.baixos) if (b.laje) familia.set(b.laje, PISO);
  const remenda = (m, folhas) => {
    const c = m?.name; if (!c || usados.has(m) || folhas.has(c) || PULA.test(c) || !m.isMeshStandardMaterial || Object.hasOwn(m, 'onBeforeCompile')) return;
    const f = familia.get(c) ?? REBOCO;
    compila[f] ||= s => {
      F.injeta(s); if (!F.nivel) return; s.uniforms.uRuido = uRuido;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aQ; varying vec4 vQ; varying vec3 vMp, vMn;').replace('#include <project_vertex>', '#include <project_vertex>\nvQ=aQ; vMp=(modelMatrix*vec4(transformed,1.)).xyz; vMn=mat3(modelMatrix)*objectNormal;');
      s.fragmentShader = `#define FAM ${f}\n#define NIV ${niv()}\n` + s.fragmentShader.replace('#include <common>', '#include <common>' + PARS).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>' + CORPO);
    };
    // `this` pode ser um clone com corte: guardamos para recompilar quando a qualidade mudar
    chave[f] ||= function () { usados.add(this); return 'mat' + f + 'n' + (F.nivel && niv()); };
    m.onBeforeCompile = compila[f]; m.customProgramCacheKey = chave[f]; m.needsUpdate = true; usados.add(m);
  };
  // Um material fundido usa o mesmo programa da família, com a cor no vértice
  const funde = fusao(F, { qual: m => usados.has(m) && Object.hasOwn(m, 'onBeforeCompile') && !m.onBeforeCompile.veg ? familia.get(m.name) ?? REBOCO : undefined, veste(m, f) { m.onBeforeCompile = compila[f]; m.customProgramCacheKey = chave[f]; usados.add(m); }, larga: m => usados.delete(m) });
  const antes = S.cena.onBeforeRender; S.cena.onBeforeRender = function (...a) { antes.apply(this, a); if (F.nivel) funde.sincroniza(); };
  return {
    reserva: funde.reserva, reservado: funde.reservado,
    refez() {
      const folhas = new Set(); for (const g of S.fixos) if (g.name === 'plantas') g.traverse(o => o.isMesh && folhas.add((o.userData.inteiro || o.material).name));
      for (const m of F.materiais.values()) remenda(m, folhas);
      for (const g of [...S.fixos, ...S.predios.values()]) if (g.name !== 'plantas') g.traverse(o => { if (!o.isMesh || !o.material?.name) return; remenda(o.material, folhas); mede(o.geometry, VIDROS.includes(o.material.name)); }); funde.refez();
    },
    nivel(n) { for (const m of usados) m.needsUpdate = true; funde.nivel(n); },
    passo(dt) { funde.passo(); if ((espera -= dt) > 0) return; espera = .5; const m = window.jogo?.p?.mats?.pele; if (m) pele(F, m); }
  };
}
