// Block materials cover procedural textures, weathering, window interiors, rain, and skin. Shaders use world space because meshes
// provide only positions and normals. Each color belongs to a material family that shares a shader program.
import * as T from 'three';
import {
  AJUSTE,
  campo,
  comodosVisiveis,
  criaAlturas,
  fundeAndar,
  poeAlturas,
  poeVisiveis,
  semLote,
  visto,
} from '../lod.js';

const WINDOW_COLORS = ['#5f7785', '#6d8794', '#54697a', '#7c95a0', '#4b5f6e'];
const PLASTER = 0,
  SIDEWALK = 1,
  ASPHALT = 2,
  ROOF_TILE = 3,
  WOOD = 4,
  METAL = 5,
  WINDOW = 6,
  GRASS = 7,
  CAR = 8,
  GLASS = 9,
  FLOOR = 10,
  ROAD_MARKING = 11;
const MATERIAL_FAMILIES = [
  [SIDEWALK, '#c6c1b5 #e9e2d3'],
  [ASPHALT, '#55595d #8f9191'],
  [ROOF_TILE, '#c0663f #a65332 #3f7fb3'],
  [WOOD, '#7b6a58'],
  [WINDOW, WINDOW_COLORS.join(' ')],
  [GRASS, '#88a36d #86a76a #86a06c'],
  [CAR, '#e9e9e6 #c4c8cb #9aa0a5 #3a3e43 #24272b #b23a35 #34537e #d8d3c4'],
  [GLASS, '#2c363e #506674'],
  [ROAD_MARKING, '#e2b84a #eceae3 #ecebe6'],
  [
    METAL,
    '#f4f4f1 #d6d5ce #b7b6ae #6f7a80 #8c9195 #dfe1df #e4e6e4 #5560a0 #4f7fb0 #f3f2ee #5d6b62 #f4f2ec #d5574b #e9b441 #4aa3c4/folha #6b7b85 #8d9296 #d9dcdc #8fa39a #33373a #e8ecef #b9bdc0 #1d1f21 #f3efdc #a32b28 #fbfaf6',
  ],
  [
    FLOOR,
    '#dedad0 #6f6357 #f3f1ea #dbb98a #b4b1a9 #c6c3ba #a89e8f #c4bbac #94897a #b8ae9f #9f9484 #877d70 #b5ad9c #cbc4b4 #a9a69d #c9bfae #f2efe8',
  ],
];
const EXCLUDED_COLORS = /^#(4db4cf|66c6dc|9db3a5|4f7d47|639256)|\/vidro/; // Pools, screens, and hedges are handled by other modules.

// Tileable noise stores fine grain in R, blotches in G, and the grain normal in BA. Mipmaps average out detail at a distance.
function buildNoiseTexture(anisotropy, n = 256) {
  let s = 7;
  const random = () => (
    (s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5) | 0),
    ((s >>> 8) & 65535) / 65535
  );
  const fbm = (p, octaves) => {
    const r = new Float32Array(n * n);
    let peso = 1;
    for (let o = 0; o < octaves; o++, p *= 2, peso *= 0.55) {
      const g = Float32Array.from({ length: p * p }, random),
        k = p / n;
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
          const X = x * k,
            Y = y * k,
            i = X | 0,
            j = Y | 0,
            a = X - i,
            b = Y - j,
            u = a * a * (3 - 2 * a),
            v = b * b * (3 - 2 * b),
            i1 = (i + 1) % p,
            j1 = ((j + 1) % p) * p,
            j0 = j * p;
          r[y * n + x] +=
            peso *
            ((g[j0 + i] * (1 - u) + g[j0 + i1] * u) * (1 - v) +
              (g[j1 + i] * (1 - u) + g[j1 + i1] * u) * v);
        }
    }
    let a = 1e9,
      b = -1e9;
    for (const v of r) {
      a = Math.min(a, v);
      b = Math.max(b, v);
    }
    return r.map((v) => (v - a) / (b - a));
  };
  const f = fbm(24, 4),
    g = fbm(4, 6),
    d = new Uint8Array(n * n * 4),
    em = (x, y) => f[((y + n) % n) * n + ((x + n) % n)],
    c = (v) => Math.max(0, Math.min(255, 127.5 + v * 420));
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      d.set(
        [f[i] * 255, g[i] * 255, c(em(x - 1, y) - em(x + 1, y)), c(em(x, y - 1) - em(x, y + 1))],
        i * 4,
      );
    }
  const t = new T.DataTexture(d, n, n);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.magFilter = T.LinearFilter;
  t.minFilter = T.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = anisotropy;
  t.needsUpdate = true;
  return t;
}

// Store face-local coordinates and dimensions in meters for edges, sills, tile courses, and window cells. Negative height marks triangles.
function addFaceDimensions(geo, isWindow) {
  if (geo.attributes.aQ || geo.index || !geo.attributes.normal) return;
  const p = geo.attributes.position.array,
    N = geo.attributes.normal.array,
    n = p.length / 3,
    q = new Float32Array(n * 4),
    samePosition = (a, b) =>
      p[a * 3] === p[b * 3] && p[a * 3 + 1] === p[b * 3 + 1] && p[a * 3 + 2] === p[b * 3 + 2];
  for (let i = 0; i + 2 < n;) {
    const quad = i + 5 < n && samePosition(i, i + 3) && samePosition(i + 2, i + 4),
      k = quad ? 6 : 3,
      a = i * 3;
    let ux = p[a + 3] - p[a],
      uy = p[a + 4] - p[a + 1],
      uz = p[a + 5] - p[a + 2];
    const w = Math.hypot(ux, uy, uz) || 1;
    ux /= w;
    uy /= w;
    uz /= w;
    const nx = N[a],
      ny = N[a + 1],
      nz = N[a + 2],
      vx = ny * uz - nz * uy,
      vy = nz * ux - nx * uz,
      vz = nx * uy - ny * ux;
    let h = 0;
    for (let j = i; j < i + k; j++) {
      const x = p[j * 3] - p[a],
        y = p[j * 3 + 1] - p[a + 1],
        z = p[j * 3 + 2] - p[a + 2];
      q[j * 4] = x * ux + y * uy + z * uz;
      h = Math.max(h, (q[j * 4 + 1] = x * vx + y * vy + z * vz));
    }
    let s = 0;
    if (isWindow) {
      s = Math.sin(p[a] * 12.9898 + p[a + 1] * 78.233 + p[a + 2] * 37.719) * 43758.5453;
      s = Math.floor((s - Math.floor(s)) * 1024) * 32;
    }
    for (let j = i; j < i + k; j++) {
      q[j * 4 + 2] = w + s;
      q[j * 4 + 3] = quad ? h : -h;
    }
    i += k;
  }
  geo.setAttribute('aQ', new T.BufferAttribute(q, 4));
}

const PARS = `
uniform sampler2D uRuido; uniform float uTempo, uNoite, uChuva, uMolhado; uniform vec3 uCeuCor, uNevoaCor;
uniform float uSurfaceRelief, uStainedGlass;
varying vec4 vQ; varying vec3 vMp, vMn;
#if FAM==1
uniform bool uSidewalkSeams;
#endif
#if FAM==6
vec3 mLeadCoverage(vec3 distanceToLead, vec3 footprint){
  const float width=.019;
  return clamp((.5*(width+footprint)-distanceToLead)/footprint,vec3(0.),min(vec3(1.),width/footprint));
}
#endif
float mh(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec3 mCeu(vec3 r){ vec3 c=mix(uNevoaCor,uCeuCor,smoothstep(0.,.7,r.y)); c=mix(uNevoaCor*vec3(.42,.43,.45),c,smoothstep(-.75,.15,r.y)); 
#ifdef USE_ENVMAP
  return c*.45;                         // The sky module supplies environment reflections and darkens colors at night.
#else
  return c*mix(1.,.3,uNoite);
#endif
}
vec2 mPingo(vec2 p){ vec2 s=vec2(0.); for(int i=0;i<2;i++){ vec2 q=p*(i==0?2.3:3.7)+float(i)*7.3, c=floor(q); float a=mh(c), t=fract(uTempo*(.9+a*.5)+a*9.), l; vec2 d=fract(q)-.5-(vec2(a,mh(c+5.7))-.5)*.4; l=length(d); s+=d/max(l,.01)*sin((l-t*.45)*50.)*smoothstep(.09,0.,abs(l-t*.42))*(1.-t); } return s; }
`;
const MATERIAL_FRAGMENT_BODY = `
#ifdef TEM_REFLEXO
#define mVolta(r,c,l) refVolta(vMp,r,l,c)
#else
#define mVolta(r,c,l) (c)
#endif
{
  vec3 N=normalize(vMn), V=isOrthographic?-vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]):normalize(vMp-cameraPosition);
  bool deitado=abs(N.y)>.7; vec3 eT=deitado&&FAM!=3?vec3(1.,0.,0.):normalize(cross(vec3(0.,1.,0.),N)+vec3(1e-5,0.,0.)), eB=cross(N,eT);
  vec2 p=vec2(dot(vMp,eT),dot(vMp,eB)), nt=vec2(0.); float px=length(fwidth(vMp))*.7, perto=1.-smoothstep(.02,.1,px), nv=clamp(-dot(N,V),0.,1.);
  // Differentiate the projected coordinates before branching on surface detail.
  vec2 pDx=dFdx(p), pDy=dFdy(p);
  vec3 c=diffuseColor.rgb; float rug=.88, met=0., poro=.34;
#if FAM!=6&&FAM!=9
  vec4 fino=texture2D(uRuido,p*.6), macro=texture2D(uRuido,p*.037+vec2(.31,.17));
  float m=macro.g-.5, g=fino.r-.5;
#endif
#if FAM!=6&&FAM!=7&&FAM!=8&&FAM!=9
  bool useRelief=uSurfaceRelief>=.5;
#if NIV<1
#if FAM==1||FAM==2||FAM==11
  // Wet ground uses the slope for reflections even when the base normal is flat.
  useRelief=useRelief&&(uSurfaceRelief>=1.5||uMolhado>.001);
#else
  useRelief=uSurfaceRelief>=1.5;
#endif
#endif
#endif
  bool quad=vQ.w>0.; float emPe=1.-abs(N.y), chao=vMp.y-.15;
#if FAM==6
  // Fake room interiors: trace the view ray through the pane into a wall, floor, ceiling, piece of furniture, or curtain.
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
  bool strongGlass=uStainedGlass>1.5;
  vec2 faceDx=vec2(0.), faceDy=vec2(0.);
  if(strongGlass){
    faceDx=dFdx(vQ.xy);
    faceDy=dFdy(vQ.xy);
  }
  if(uStainedGlass>.5&&quad&&emPe>.8&&min(w,h)>.24&&px<.16){
    // Tint the opaque window shading so stained glass stays in the opaque pass.
    vec2 size=vec2(w,h), cell=size/clamp(floor(size/.4+.5),2.,8.);
    vec2 panel=(vQ.xy-size*.5)/cell, lattice=.5*vec2(panel.x+panel.y,panel.x-panel.y)+.5;
    vec2 edge=min(fract(lattice),1.-fract(lattice)), border=min(vQ.xy,size-vQ.xy);
    float latticeToMeters=2./length(1./cell);
    float borderDistance=abs(min(border.x,border.y)-.065);
    float fade=1.-smoothstep(.045,.16,px);
    float lead;
    if(strongGlass){
      // Project the screen footprint onto each seam before wrapping the lattice.
      vec2 dx=faceDx/cell, dy=faceDy/cell;
      vec2 latticeFootprint=.5*(abs(vec2(dx.x+dx.y,dx.x-dx.y))+abs(vec2(dy.x+dy.y,dy.x-dy.y)));
      vec2 borderFootprint=abs(faceDx)+abs(faceDy);
      float borderWidth=border.x<border.y?borderFootprint.x:borderFootprint.y;
      vec3 coverage=mLeadCoverage(vec3(edge*latticeToMeters,borderDistance),
        max(vec3(latticeFootprint*latticeToMeters,borderWidth),vec3(.005)));
      lead=max(max(coverage.x,coverage.y),coverage.z);
      fade*=1.-smoothstep(.25,.75,max(latticeFootprint.x,latticeFootprint.y));
    } else {
      float seam=min(2.*min(edge.x,edge.y)/length(1./cell),borderDistance);
      lead=1.-smoothstep(.007,.012+.25*px,seam);
    }
    float tone=mh(floor(lattice)+vec2(id,s3*19.));
    vec3 pigment=tone<.24?vec3(.64,.33,.10):tone<.48?vec3(.10,.38,.32):tone<.66?vec3(.13,.27,.51):vec3(.53,.53,.40);
    float tint=(strongGlass?.88:.44)*fade*(1.-fr);
    float leadWeight=(lead*fade)*(strongGlass?.93:.58);
    float g=textureGrad(uRuido,p*.6,pDx*.6,pDy*.6).r-.5;
    c=mix(mix(c,pigment*(.62+.45*g),tint),vec3(.06,.055,.05),leadWeight);
    totalEmissiveRadiance*=mix(mix(vec3(1.),sqrt(pigment)*1.45,tint),vec3(.28),leadWeight);
    rug=mix(rug,.48,leadWeight);
  }
#elif FAM==9
  float fr=min(.55,.09+.8*pow(1.-nv,3.)); vec3 r=reflect(V,N); totalEmissiveRadiance+=mVolta(r,mCeu(r),1.2)*fr; c*=1.-fr*.5; rug=.12; poro=0.;
#elif FAM==8
  float fr=.045+.75*pow(1.-nv,4.); c*=1.+m*.06; c=mix(c,vec3(.23,.2,.17),smoothstep(.55,.0,vMp.y-.2+g*.3)*.3); vec3 r=reflect(V,N); totalEmissiveRadiance+=mVolta(r,mCeu(r),2.5)*fr; rug=.3+g*.1; met=.12; poro=.08;
#if NIV>=1
  nt=(fino.ba-.5)*.03;
#endif
#elif FAM==3
  // Barrel tiles run along the eaves, with staggered courses up the roof slope.
  float longe=1.-smoothstep(.04,.16,px);
  if(longe>0.){
    float x=vQ.x/.26, y=vQ.y/.42, fy=fract(y), ang=x*6.28318;
    vec2 cel=floor(vec2(x,y));
    c*=1.+longe*(.17*sin(ang)-.05+(mh(cel)-.5)*.26-.3*smoothstep(.86,1.,fy));
    if(useRelief) nt=vec2(-cos(ang)*.5,(fy-.5)*-.22)*longe;
  }
  c*=1.+m*.4+g*.2; c=mix(c,vec3(.12,.11,.08),smoothstep(.56,.8,macro.g+g*.25)*.32);
  if(useRelief) nt+=(fino.ba-.5)*.3;
  rug=.8;
#elif FAM==2||FAM==11
  vec4 grain=vec4(.5);
  if(perto>0.||useRelief) grain=textureGrad(uRuido,p*2.3,pDx*2.3,pDy*2.3);
  c*=1.+m*.3+g*.16+(grain.r-.5)*.34*perto;
  if(useRelief) nt=(grain.ba-.5)*.5+(fino.ba-.5)*.2;
  rug=.9;
#if FAM==2
  vec2 rc=p/vec2(9.,6.), ri=floor(rc); float ra=mh(ri);
  if(ra<.2){
    vec2 rf=(fract(rc)-.5)*vec2(9.,6.), tam=vec2(1.1+ra*8.,.8+mh(ri+3.)*1.3);
    vec2 rd=abs(rf-(vec2(mh(ri+1.),mh(ri+2.))-.5)*2.)-tam;
    float rm=max(rd.x,rd.y)+g*.12;
    c*=1.-.2*smoothstep(px,-px,rm);
    if(px<.2) c*=1.-.28*smoothstep(.05+px,.02,abs(rm))*(1.-smoothstep(.06,.2,px));
  }
  if(px<.13){
    float f=textureGrad(uRuido,p*.075,pDx*.075,pDy*.075).g;
    float linha=(1.-smoothstep(.0,.007+px*.06,abs(f-.5)))*
      smoothstep(.56,.7,textureGrad(uRuido,p*.021+.4,pDx*.021,pDy*.021).g)*(1.-smoothstep(.03,.13,px));
    c*=1.-.42*linha;
  }
#else
  c=mix(c,vec3(.1,.105,.11),smoothstep(.5,.72,fino.r*.6+macro.r*.45)*.55); rug=.7;
#endif
#elif FAM==7
  c*=1.+m*.5+g*.45; c=mix(c,c*vec3(1.22,1.05,.62),smoothstep(.5,.75,texture2D(uRuido,p*.09).g)*.45); rug=.95; poro=.2;
#if NIV>=1
  nt=(fino.ba-.5)*.9;
#endif
#elif FAM==4
  float veio=texture2D(uRuido,vec2(p.x*.25,p.y*3.)).r-.5; c*=1.+veio*.5+m*.2; if(useRelief) nt=vec2(0.,veio*.4); rug=.75;
#elif FAM==5
  c*=1.+m*.08+g*.05; if(useRelief) nt=(fino.ba-.5)*.05; rug=.46+g*.25+m*.2; met=.15; poro=.1;
#else
  // Plaster, sidewalk, and flooring.
  c*=1.+m*(FAM==0?.13:.24)+g*(FAM==0?.09:.17); c*=mix(vec3(1.015,1.,.975),vec3(.98,1.,1.02),macro.r); if(useRelief) nt=(fino.ba-.5)*(FAM==0?.34:.42); rug=FAM==0?.9:.82; rug+=g*.15;
#if FAM==1
  if(uSidewalkSeams&&deitado){ vec2 l=p/1.2, i=floor(l), a=(.5-abs(fract(l)-.5))*1.2; float j=1.-smoothstep(.012,.022+px,min(a.x,a.y)), some=1.-smoothstep(.05,.2,px); c*=1.+(mh(i)-.5)*.15*(.35+.65*some); c*=1.-.36*j*some; if(useRelief) nt*=1.-j; }
#endif
#if FAM==0
  c*=mix(.955,1.03,smoothstep(0.,45.,vMp.y));
  if(emPe>.7){
    vec2 runoffScale=vec2(.42,.03);
    float esc=textureGrad(uRuido,p*runoffScale,pDx*runoffScale,pDy*runoffScale).r, sobra=quad&&vQ.w<2.7&&vQ.z<2.8&&vQ.w>.9?1.-smoothstep(.0,1.5,vQ.w-vQ.y):0.;
    c*=1.-sobra*smoothstep(.42,.75,esc)*.24*(.45+.55*smoothstep(.42,.1,abs(abs(vQ.x-vQ.z*.5)-vQ.z*.5+.08)));       // Runoff under the sill, strongest near the corners.
    c*=1.-smoothstep(.55,.9,esc)*.055*(.5+macro.g);
    c=mix(c,vec3(.24,.20,.15),smoothstep(1.1,0.,chao+g*.9)*.2);
    if(quad&&min(vQ.z,vQ.w)<.24) c*=.84;                                // Opening trim.
    if(perto>0.&&quad&&vQ.w<1.15&&vQ.w>.5) c=mix(c,vec3(.72,.70,.65),smoothstep(.07,.0,vQ.w-vQ.y+g*.12)*.16*perto);
  }
#endif
#endif
#if FAM==1||FAM==5||FAM==4
  if(quad&&perto>0.){ vec2 a=min(vQ.xy,vQ.zw-vQ.xy); float b=smoothstep(.035,.0,min(a.x,a.y)+g*.07)*perto*step(.1,min(vQ.z,vQ.w)); c=mix(c,FAM==5?c*.72:c*1.22,b*.5); rug+=b*.15; }
#endif
#if FAM!=6
  c*=mix(1.,.66+.34*smoothstep(-.05,.5,chao),clamp(emPe*2.-1.,0.,1.)*step(-.2,chao)); if(N.y<-.5) c*=.8;       // Ground contact and downward-facing surfaces.
#endif
#if FAM!=6&&FAM!=7&&FAM!=8&&FAM!=9
  float reliefRoughness=0.;
  if(uSurfaceRelief>1.5){
    nt*=1.+.85*(1.-smoothstep(.055,.22,px));
    // Three's geometryRoughness sees the unperturbed normal. Measure the procedural slope before rain ripples.
    vec2 dx=dFdx(nt), dy=dFdy(nt);
    reliefRoughness=.08*smoothstep(.0004,.04,max(dot(dx,dx),dot(dy,dy)));
  }
#endif
  // Rain darkens porous surfaces, smooths them, and pools on flat surfaces.
  float wetness=uMolhado;
#ifdef WINDOW_LIGHTING
  if(windowInsideRoom) wetness=0.;
#endif
  if(wetness>.001){
    float mo=wetness*(deitado?1.:.7), poca=0.; vec3 Nn=N;
#if FAM==1||FAM==2||FAM==11
    if(N.y>.9){
      if(wetness>.2){
        float a=textureGrad(uRuido,p*.055+.13,pDx*.055,pDy*.055).g*.8+macro.g*.2;
        poca=smoothstep(.6,.66,a+g*.05)*smoothstep(.2,.85,wetness);
        nt*=1.-poca;
      }
      if(uChuva>.01&&px<.09) nt+=mPingo(p)*.16*uChuva*(.25+.75*poca)*(1.-smoothstep(.03,.09,px));
      Nn=normalize(N+eT*nt.x+eB*nt.y);
    }
#endif
    c*=1.-mo*poro-poca*.22; rug=mix(rug,mix(rug*.5,.17,poca),mo);
#if FAM!=6&&FAM!=9
    float f=(.03+.75*pow(1.-clamp(-dot(Nn,V),0.,1.),3.))*(poca*1.6+(poro>0.?.22:0.)*mo*(deitado?1.:.35)); vec3 r=reflect(V,Nn), rc=mCeu(r)*1.5;
#if defined(TEM_REFLEXO)&&FAM!=7
    if(refPlanoMolhado.y==2.&&refPlanoMolhado.z>0.&&N.y>.9){ vec4 q=refLeMolhado(vMp,reflect(V,normalize(mix(N,Nn,.4))),mix(.2,.012,poca)); rc=mix(rc,q.rgb,q.a); refPeso=q.a*poca; }
#endif
    totalEmissiveRadiance+=rc*f;
#endif
  }
#if FAM!=6&&FAM!=7&&FAM!=8&&FAM!=9
  rug+=reliefRoughness*(1.-wetness);
#endif
  diffuseColor.rgb=max(c,0.); roughnessFactor=clamp(rug,.05,1.); metalnessFactor=met;
#if NIV<1
#if FAM!=6&&FAM!=7&&FAM!=8&&FAM!=9
  if(uSurfaceRelief<1.5) nt=vec2(0.);
#endif
#endif
  normal=normalize((viewMatrix*vec4(N+eT*nt.x+eB*nt.y,0.)).xyz)*(dot(normal,(viewMatrix*vec4(N,0.)).xyz)<0.?-1.:1.);
}
`;

// Skin uses a reddish light spill along shadow edges and a rim tinted by the sky.
export function pele(F, m) {
  if (!m || m.userData.pele) return m;
  m.userData.pele = true;
  m.onBeforeCompile = (s) => {
    F.injeta(s);
    if (!F.nivel) return;
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform vec3 uCeuCor; uniform float uNoite;',
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
#ifdef WINDOW_LIGHTING
  if ( ! windowInsideRoom ) {
#endif
#if NUM_DIR_LIGHTS>0
  { float nl=dot(normal,directionalLights[0].direction), passa=smoothstep(-.55,.25,nl)*(1.-smoothstep(.05,.6,nl)); reflectedLight.directDiffuse+=directionalLights[0].color*diffuseColor.rgb*vec3(1.,.34,.2)*passa*.11; }
#endif
  { float b=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.); if(isOrthographic) b=pow(1.-clamp(normal.z,0.,1.),3.); reflectedLight.indirectDiffuse+=diffuseColor.rgb*(uCeuCor*.5+vec3(.4,.14,.09))*b*mix(.45,.12,uNoite); }
#ifdef WINDOW_LIGHTING
  }
#endif`,
      );
  };
  m.customProgramCacheKey = () => 'pele' + (F.nivel ? 1 : 0);
  F.S.windowLighting.enable(m);
  return m;
}

/* ---------- Mesh merging ---------- */
// Buildings have one mesh per color and floors one per finish. Merge meshes using the same shader program and store color per vertex.
// Keep the originals for picking, clipping, and GLB export. An offscreen mesh bounding sphere hides them from rendering.
// Raycasting still uses the geometry's bounding sphere.
const OFFSCREEN_SPHERE = new T.Sphere(new T.Vector3(0, 1e7, 0), 0),
  STREETLIGHT_COLOR = '#d9dcdc',
  TEXTURE_SIZE = 256;
const setMergedSourceHidden = (o, v) => {
  if (v) o.boundingSphere = OFFSCREEN_SPHERE;
  else delete o.boundingSphere;
};
const u16 = (v) => Math.round(Math.min(1, Math.max(0, v)) * 65535),
  i16 = (v) => Math.round(Math.min(1, Math.max(-1, v)) * 32767);
const setAttributes = (g, l) => {
  for (const [k, a, n, normalized] of l)
    g.setAttribute(k, new T.BufferAttribute(a, n, !!normalized));
  return g;
};
const FACE_VERTEX_ORDER = [0, 1, 2, 5];
function sameVertexData(array, size, a, b) {
  for (let i = 0; i < size; i++) if (array[a * size + i] !== array[b * size + i]) return false;
  return true;
}
function isMergeableQuad(positions, normals, dimensions, i) {
  return (
    sameVertexData(positions, 3, i, i + 3) &&
    sameVertexData(positions, 3, i + 2, i + 4) &&
    sameVertexData(normals, 3, i, i + 3) &&
    sameVertexData(normals, 3, i + 2, i + 4) &&
    sameVertexData(dimensions, 4, i, i + 3) &&
    sameVertexData(dimensions, 4, i + 2, i + 4)
  );
}

// Pack 256 × 256 furniture textures into a texture array. Layer 0 is white. Upload each image directly to the GPU.
function camadas(R) {
  const MAX_LAYERS = 256,
    layers = new Map(),
    freeLayers = [],
    imageSource = new T.Texture(),
    destination = new T.Vector3(),
    context = R.getContext();
  let whiteSource,
    nextLayer = 1,
    atlas = null,
    contextGeneration = 0,
    atlasGeneration = 0;
  const onContextRestored = () => contextGeneration++;
  const createAtlas = (depth) => {
    const texture = Object.assign(new T.DataArrayTexture(null, TEXTURE_SIZE, TEXTURE_SIZE, depth), {
      colorSpace: T.SRGBColorSpace,
      wrapS: T.RepeatWrapping,
      wrapT: T.RepeatWrapping,
      magFilter: T.LinearFilter,
      minFilter: T.LinearMipmapLinearFilter,
      generateMipmaps: true,
      mipmapsAutoUpdate: false,
      unpackAlignment: 4,
      anisotropy: Math.min(4, R.capabilities.getMaxAnisotropy()),
    });
    // Allocate the full mip chain without a CPU atlas or an initial mipmap generation.
    texture.source.dataReady = false;
    texture.needsUpdate = true;
    return texture;
  };
  const upload = (texture, layer, last) => {
    const map = layer?.map;
    // An uninitialized source keeps r188 on the direct image upload path even when the map is already rendered.
    imageSource.image = map?.image ?? null;
    const source = map
      ? imageSource
      : (whiteSource ||= new T.DataTexture(
          new Uint8Array(TEXTURE_SIZE * TEXTURE_SIZE * 4).fill(255),
          TEXTURE_SIZE,
          TEXTURE_SIZE,
        ));
    texture.flipY = map?.flipY ?? false;
    texture.mipmapsAutoUpdate = last;
    try {
      R.copyTextureToTexture(source, texture, null, destination.set(0, 0, layer?.index ?? 0));
    } finally {
      texture.mipmapsAutoUpdate = false;
      texture.flipY = false;
      imageSource.image = null;
    }
  };
  const restoreAtlas = () => {
    if (!atlas || atlasGeneration === contextGeneration || context.isContextLost()) return;
    R.initTexture(atlas);
    const ready = [...layers.values()].filter((layer) => layer.ready);
    upload(atlas, null, !ready.length);
    for (const [index, layer] of ready.entries()) upload(atlas, layer, index === ready.length - 1);
    if (!context.isContextLost()) atlasGeneration = contextGeneration;
  };
  return {
    get tex() {
      return atlas;
    },
    cabe: (t) =>
      t.image?.width === TEXTURE_SIZE &&
      t.image.height === TEXTURE_SIZE &&
      !t.image.data &&
      t.wrapS === T.RepeatWrapping &&
      t.wrapT === T.RepeatWrapping &&
      !t.repeat.x !== !t.offset.x &&
      t.repeat.x === 1 &&
      t.repeat.y === 1 &&
      !t.offset.y &&
      !t.rotation &&
      t.colorSpace === T.SRGBColorSpace,
    // Reserve and return the layers for the textures. Reuse layers with no remaining references.
    pega(maps) {
      const requested = new Map(maps.map((map) => [map.source.uuid, map])),
        missing = [...requested].filter(([key]) => !layers.has(key)),
        evictable = [...layers].filter(([key, layer]) => !layer.refs && !requested.has(key));
      if (1 + layers.size + missing.length - evictable.length > MAX_LAYERS) return null;
      if (missing.length > freeLayers.length + (atlas?.image.depth ?? 0) - nextLayer) {
        for (const [key, layer] of evictable) {
          freeLayers.push(layer.index);
          layers.delete(key);
        }
      }
      for (const [key, map] of missing)
        layers.set(key, { index: freeLayers.pop() ?? nextLayer++, refs: 0, map, ready: false });
      const pending = missing.map(([key]) => layers.get(key));
      for (const key of requested.keys()) layers.get(key).refs++;
      let released = false;
      return {
        // A replacement becomes visible only after every layer and its mipmaps are ready.
        *pinta() {
          const replacing = !atlas || nextLayer > atlas.image.depth;
          if (!replacing && !pending.length) return;
          const target = replacing ? createAtlas(Math.ceil(nextLayer / 64) * 64) : atlas,
            uploads = replacing ? [null, ...layers.values()] : pending;
          if (!atlas) R.domElement.addEventListener('webglcontextrestored', onContextRestored);
          try {
            let generation = -1,
              index = 0;
            while (index < uploads.length) {
              if (context.isContextLost()) {
                yield 'quadro';
                continue;
              }
              if (generation !== contextGeneration) {
                generation = contextGeneration;
                index = 0;
                if (replacing) R.initTexture(target);
                else restoreAtlas();
                if (context.isContextLost()) continue;
              }
              upload(target, uploads[index], index === uploads.length - 1);
              if (context.isContextLost()) continue;
              if (++index < uploads.length) yield;
            }
            if (replacing) {
              atlas?.dispose();
              atlas = target;
              atlasGeneration = generation;
            }
            for (const layer of pending) layer.ready = true;
          } finally {
            if (target !== atlas) target.dispose();
            if (!atlas) R.domElement.removeEventListener('webglcontextrestored', onContextRestored);
          }
        },
        de: (map) => layers.get(map.source.uuid).index,
        solta() {
          if (released) return;
          released = true;
          for (const key of requested.keys()) {
            const layer = layers.get(key);
            if (!--layer.refs && !layer.ready) {
              layers.delete(key);
              freeLayers.push(layer.index);
            }
          }
        },
      };
    },
    confere: restoreAtlas,
    limpa() {
      R.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      atlas?.dispose();
      atlas = null;
      whiteSource = null;
      layers.clear();
      freeLayers.length = 0;
      nextLayer = 1;
    },
  };
}

function createMeshMerger(F, familyHooks) {
  const { S } = F,
    grupo = new T.Group(),
    feitos = new Map(),
    pisos = new Map(),
    mats = new Map(),
    planos = new Map(),
    cam = camadas(S.render),
    fila = [],
    avisos = new Map();
  let velho = false,
    obra = null,
    frio = false,
    desde = 0,
    hooksInstalled = false;
  grupo.name = 'fundidos';
  grupo.matrixAutoUpdate = false;
  F.grupo.add(grupo);
  const planeId = (p) => {
    if (!planos.has(p)) planos.set(p, planos.size);
    return planos.get(p);
  };
  // Each material has one family and one clipping setup copied from the original scene material.
  const material = (fam, lado, corte) => {
    const k =
      fam +
      '|' +
      lado +
      (corte
        ? '|' + corte.clippingPlanes.map(planeId) + corte.clipIntersection + corte.clipShadows
        : '');
    let m = mats.get(k);
    if (m) return m;
    m = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, side: lado });
    m.name = 'fundido_' + fam;
    familyHooks.veste(m, fam);
    if (corte)
      Object.assign(m, {
        clippingPlanes: corte.clippingPlanes,
        clipIntersection: corte.clipIntersection,
        clipShadows: corte.clipShadows,
      });
    mats.set(k, m);
    frio = true;
    return m;
  };
  const tira = (f) => {
    for (const m of f.malhas) {
      m.removeFromParent();
      m.geometry.dispose();
    }
    for (const o of f.originais) setMergedSourceHidden(o, false);
    f.camadas?.solta();
    f.alturas?.dispose();
  };

  function mergeBuilding(g) {
    const por = new Map(),
      originais = [];
    for (const o of g.children) {
      const m = o.isMesh && (o.userData.inteiro || o.material);
      if (
        !m?.name ||
        m.name === STREETLIGHT_COLOR ||
        m.transparent ||
        !o.visible ||
        o.userData.portao ||
        !o.castShadow ||
        !o.geometry.attributes.aQ ||
        o.position.lengthSq()
      )
        continue;
      const fam = familyHooks.qual(m);
      if (fam === undefined) continue;
      const k = fam * 4 + m.side;
      if (!por.has(k)) por.set(k, { fam, lado: m.side, l: [] });
      por.get(k).l.push([o, m]);
    }
    const malhas = [];
    for (const { fam, lado, l } of por.values()) {
      let n = 0,
        indexCount = 0,
        v = 0,
        x = 0;
      for (const [o] of l) {
        const { position, normal, aQ } = o.geometry.attributes;
        indexCount += position.count;
        n += position.count;
        for (let i = 0; i + 5 < position.count;) {
          if (isMergeableQuad(position.array, normal.array, aQ.array, i)) {
            n -= 2;
            i += 6;
          } else i += 3;
        }
      }
      const p = new Float32Array(n * 3),
        N = new Int16Array(n * 4),
        c = new Uint16Array(n * 4),
        q = new Float32Array(n * 4),
        indices = n > 65535 ? new Uint32Array(indexCount) : new Uint16Array(indexCount);
      for (const [o, m] of l) {
        const { position, normal, aQ } = o.geometry.attributes,
          k = position.count,
          positions = position.array,
          normals = normal.array,
          dimensions = aQ.array,
          r = u16(m.color.r),
          gg = u16(m.color.g),
          b = u16(m.color.b);
        // Color is constant per source mesh, so the other three attributes determine reuse.
        for (let i = 0; i < k;) {
          const quad = i + 5 < k && isMergeableQuad(positions, normals, dimensions, i),
            count = quad ? 4 : Math.min(3, k - i);
          for (let j = 0; j < count; j++) {
            const source = i + FACE_VERTEX_ORDER[j],
              a = source * 3,
              e = (v + j) * 3,
              from = source * 4,
              to = (v + j) * 4;
            p[e] = positions[a];
            p[e + 1] = positions[a + 1];
            p[e + 2] = positions[a + 2];
            N[to] = i16(normals[a]);
            N[to + 1] = i16(normals[a + 1]);
            N[to + 2] = i16(normals[a + 2]);
            c[to] = r;
            c[to + 1] = gg;
            c[to + 2] = b;
            c[to + 3] = 65535;
            q[to] = dimensions[from];
            q[to + 1] = dimensions[from + 1];
            q[to + 2] = dimensions[from + 2];
            q[to + 3] = dimensions[from + 3];
          }
          indices[x++] = v;
          if (count > 1) indices[x++] = v + 1;
          if (count > 2) indices[x++] = v + 2;
          if (quad) {
            indices[x++] = v;
            indices[x++] = v + 2;
            indices[x++] = v + 3;
          }
          v += count;
          i += quad ? 6 : count;
        }
        originais.push(o);
        setMergedSourceHidden(o, true);
      }
      const geometry = setAttributes(new T.BufferGeometry(), [
        ['position', p, 3],
        ['normal', N, 4, 1],
        ['color', c, 4, 1],
        ['aQ', q, 4],
      ]);
      geometry.setIndex(new T.BufferAttribute(indices, 1));
      const o = new T.Mesh(geometry, material(fam, lado));
      o.userData = { fam, lado };
      o.name = 'fundido_' + g.name;
      o.castShadow = o.receiveShadow = true;
      o.matrixAutoUpdate = false;
      o.raycast = () => {};
      grupo.add(o);
      malhas.push(o);
    }
    return { malhas, originais, corte: null, cores: originais.map((o) => o.material.name).join() };
  }

  // Merge opaque floor meshes into batches. lod.js selects visible sections and their detail per draw. Color alpha stores roughness. aCam supplies metalness and texture layer.
  const piso = (lado) => {
    const k = 'piso' + lado;
    let m = mats.get(k);
    if (m) return m;
    m = new T.MeshStandardMaterial({ vertexColors: true, side: lado });
    m.name = 'fundido_piso';
    mats.set(k, m);
    frio = true;
    m.customProgramCacheKey = () => 'fundido_piso';
    m.onBeforeCompile = (s) => {
      F.injeta(s);
      semLote(s);
      s.uniforms.uCamadas = {
        get value() {
          return cam.tex;
        },
      };
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nattribute vec2 aUv; varying vec3 vCam; varying float vMetal;',
        )
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvCam=vec3(aUv,aCam.x); vMetal=aCam.y/255.;',
        );
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nuniform mediump sampler2DArray uCamadas; varying vec3 vCam; varying float vMetal;',
        )
        .replace(
          '#include <map_fragment>',
          'diffuseColor*=texture(uCamadas,vec3(vCam.xy,floor(vCam.z+.5)));',
        )
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vColor.a;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vMetal;');
    };
    S.windowLighting.enable(m);
    return m;
  };
  const UNSUPPORTED_MAPS =
    'normalMap roughnessMap metalnessMap emissiveMap aoMap alphaMap bumpMap lightMap displacementMap envMap'.split(
      ' ',
    );
  const isMergeable = (o) => {
    const m = o.isMesh && o.material,
      G = o.geometry;
    return (
      m &&
      !Array.isArray(m) &&
      m.type === 'MeshStandardMaterial' &&
      !m.transparent &&
      !m.alphaTest &&
      !m.vertexColors &&
      !m.flatShading &&
      !Object.hasOwn(m, 'onBeforeCompile') &&
      !m.emissive.getHex() &&
      !UNSUPPORTED_MAPS.some((k) => m[k]) &&
      !m.clippingPlanes &&
      (G.junta || (G.index && G.attributes.uv)) &&
      o.receiveShadow &&
      !o.renderOrder &&
      (!m.map || cam.cabe(m.map))
    );
  };
  // Hide original meshes as soon as merging takes them on, avoiding vertex processing and uploads for those meshes.
  function collectFloorMeshes(g) {
    const f = { malhas: [], originais: [], muros: [], l: [] },
      olha = (p, muro) => {
        for (const o of p.children) if (o.visible && isMergeable(o)) f.l.push({ o, muro });
      };
    olha(g, -1);
    for (const m of g.children)
      if (m.userData.muro) {
        olha(m, f.muros.length);
        f.muros.push({ g: m });
      }
    f.alturas = criaAlturas(f.muros);
    if (f.l.length < 12 || new Set(f.l.map(({ o }) => o.material.map?.source.uuid)).size > 250)
      f.l = [];
    for (const { o } of f.l) {
      setMergedSourceHidden(o, true);
      f.originais.push(o);
    }
    return f;
  }
  // Upload a mesh to the GPU without drawing its triangles.
  const palco = new T.Scene(),
    olho = new T.OrthographicCamera(),
    leva = new T.Mesh(undefined, new T.MeshBasicMaterial()),
    alvo = new T.WebGLRenderTarget(1, 1);
  leva.frustumCulled = false;
  palco.add(leva);
  const uploadGeometry = (geo) => {
    const R = S.render,
      volta = R.getRenderTarget(),
      sm = R.shadowMap.needsUpdate,
      cl = R.autoClear,
      { start, count } = geo.drawRange;
    leva.geometry = geo;
    geo.setDrawRange(0, 0);
    R.shadowMap.needsUpdate = false;
    R.autoClear = false;
    R.setRenderTarget(alvo);
    try {
      R.render(palco, olho);
    } finally {
      leva.geometry = null;
      R.setRenderTarget(volta);
      R.shadowMap.needsUpdate = sm;
      R.autoClear = cl;
      geo.setDrawRange(start, count);
    }
  };
  // Advance in time slices. Yield 'quadro' to end the current frame and spread out uploads.
  function* mergeFloor(g, f) {
    const res = (f.camadas = cam.pega(f.l.map(({ o }) => o.material.map).filter(Boolean)));
    if (!res) {
      for (const o of f.originais) setMergedSourceHidden(o, false);
      f.originais = [];
      f.l = [];
      return;
    }
    yield* res.pinta();
    yield 'quadro';
    for (const q of f.l) q.camada = q.o.material.map ? res.de(q.o.material.map) : 0;
    const r = yield* fundeAndar(f.l, f.muros, piso);
    f.l = [];
    f.malhas = r.malhas; // If the floor changes during uploads, cancellation can already dispose of these buffers.
    for (const o of r.malhas) {
      o.name = 'fundido_piso';
      if (g.userData.donos) o.paredes = g.userData.muros;
      uploadGeometry(o.geometry);
      yield 'quadro';
    }
    g.add(...r.malhas);
    g.updateMatrixWorld(true);
    f.pede = r.pede;
  }
  // The same worker can read the next batch from IndexedDB while simplifying the current one.
  function* afina(f) {
    let pendentes = 0;
    for (;;) {
      while (pendentes === 2) yield 'quadro';
      const p = f.pede();
      if (!p) break;
      pendentes++;
      p.then(() => pendentes--);
    }
    while (pendentes) yield 'quadro';
    // Keep at most two batches in flight and replace the index of one live mesh per frame.
    const fila = [];
    for (let i = 0; i < f.malhas.length || fila.length;) {
      while (i < f.malhas.length && fila.length < 2) {
        const o = f.malhas[i++],
          item = { o, pronto: false };
        fila.push(item);
        o.refina().then((r) => {
          item.r = r;
          item.pronto = true;
        });
      }
      const a = fila.shift();
      while (!a.pronto) yield 'quadro';
      a.o.aplica(a.r);
      yield 'quadro';
    }
    F.S.sujo = true;
  }
  const runSlice = (vai, ms) => {
    for (const ate = performance.now() + ms; performance.now() < ate;) {
      const r = vai.next();
      if (r.done) return true;
      if (r.value === 'quadro') return false;
    }
    return false;
  };
  const para = () => {
    obra.vai?.return();
    tira(obra.f);
    obra = null;
  };
  const larga = (g) => {
    const f = pisos.get(g);
    pisos.delete(g);
    if (f) {
      tira(f);
      f.reserva?.limpa(g);
    }
    if (obra?.g === g) para();
    avisos.get(g)?.();
    avisos.delete(g);
    const i = fila.indexOf(g);
    if (i >= 0) fila.splice(i, 1);
  };
  // Offscene reservations use the same four merge slots. Count fixed buffers and budget up to five index lists while the worker is still running.
  const lowMemory = F.celular || navigator.deviceMemory <= 4,
    byteBudget = (lowMemory ? 64 : 128) * 2 ** 20;
  function reserva(g, e, jogo, limpa) {
    const f = pisos.get(g);
    if (!f?.malhas.length) return false;
    let bytes = 0;
    for (const o of f.malhas) {
      for (const a of Object.values(o.geometry.attributes)) bytes += a.array.byteLength;
      bytes += o.geometry.index.array.byteLength * (o.niveis === 1 ? 5 : 1);
    }
    if (bytes > byteBudget) return false;
    g.removeFromParent();
    f.reserva = { e, jogo, limpa, bytes };
    pisos.delete(g);
    pisos.set(g, f);
    const reservedFloors = [...pisos].filter(([, p]) => p.reserva);
    let total = reservedFloors.reduce((s, [, p]) => s + p.reserva.bytes, 0);
    while (reservedFloors.length > (lowMemory ? 1 : 2) || total > byteBudget) {
      const [v, p] = reservedFloors.shift();
      total -= p.reserva.bytes;
      larga(v);
    }
    return true;
  }
  function reservado(e, jogo, retira) {
    for (const [g, f] of pisos)
      if (f.reserva?.e === e && f.reserva?.jogo === jogo) {
        if (retira) {
          f.reserva = null;
          pisos.delete(g);
          pisos.set(g, f);
        }
        return g;
      }
  }
  const aVista = () => {
    const D = S.dentro;
    if (D) for (const g of D.malhas.values()) if (g.visible) return g;
  };
  // Keep the last frame on screen while the open floor merges. aqueceFora also supports merging a preloaded floor outside the scene.
  function installHooks() {
    hooksInstalled = true;
    const desenha = F.desenha,
      fora = F.aqueceFora;
    F.desenha = () => {
      if (obra?.visto && performance.now() - desde < 3000) {
        S.sujo = true;
        return;
      }
      desenha();
    };
    if (fora)
      F.aqueceFora = async (g) => {
        if (F.nivel && g?.userData.muros && !pisos.has(g)) {
          const solta = () => larga(g);
          g.children
            .find((o) => o.userData.muro)
            ?.children[0]?.geometry.addEventListener('dispose', solta);
          fila.push(g);
          await Promise.race([
            new Promise((f) => avisos.set(g, f)),
            new Promise((f) => setTimeout(f, 8000)),
          ]);
        }
        const f = pisos.get(g),
          fez = new Set(),
          tipos = new Set();
        for (const o of f?.originais || []) {
          const k = !!o.material.map + '|' + o.material.side;
          if (tipos.has(k)) fez.add(o);
          tipos.add(k);
        }
        /* Compile one of each material type because gameplay doors share these shaders. */ return fora(
          f ? { traverse: (q) => g.traverse((o) => fez.has(o) || q(o)), traverseVisible() {} } : g,
        );
      };
  }

  // In third person, show only the rooms and doors visible through openings.
  function updateRoomsAndDoors() {
    const J = F.jogo();
    updateRoomVisibility(J);
    for (const p of J?.portas || []) {
      const v = visto(p.i.X, p.i.Z);
      if (v !== (p.aVista ?? true)) {
        p.aVista = v;
        p.g.traverse((o) => {
          if (o.isMesh) setMergedSourceHidden(o, !v);
        });
      }
    }
  }
  function updateRoomVisibility(J) {
    const D = S.dentro,
      A = J?.andar;
    if (
      !A ||
      !D?.aberto ||
      !S.cam.isPerspectiveCamera ||
      Math.abs(A.y - (D.k ? D.h + 0.02 : 0.28)) > 0.01
    )
      return poeVisiveis(null, null);
    A.vaos ||= A.infos
      .filter((i) => /^(porta|passagem|janela)/.test(i.o.modulo))
      .map((i) => ({ x: i.X, z: i.Z, giro: i.giro, L: i.L }));
    const g = aVista(),
      abertas = [];
    if (g)
      for (const m of g.children)
        if ((!m.visible || m.scale.y < 1) && m.userData.muro?.[0] === 'm')
          abertas.push(m.userData.muro);
    S.cam.updateMatrixWorld();
    poeVisiveis(
      A.salas,
      comodosVisiveis(A.salas, A.vaos, S.cam.position, A.y, abertas, campo(S.cam)),
    );
  }

  return {
    // Rebuild only changed buildings, replacing each scene group's merged meshes together.
    reserva,
    reservado,
    refez() {
      velho = true;
      for (const [g, f] of pisos) if (f.reserva) larga(g);
    },
    funde() {
      velho = false;
      if (!F.nivel) return;
      const vivos = new Set(
        [...S.fixos, ...S.predios.values()].filter((g) => !g.position.lengthSq() && !g.rotation.y),
      );
      /* Leave rotated neighborhood towers as they are. */ vivos.forEach((g) => {
        if (g.name === 'plantas') vivos.delete(g);
      });
      for (const [g, f] of feitos)
        if (!vivos.has(g)) {
          tira(f);
          feitos.delete(g);
        }
      for (const g of vivos) if (!feitos.has(g)) feitos.set(g, mergeBuilding(g));
    },
    nivel(n) {
      velho = true;
      if (n) return;
      for (const f of feitos.values()) tira(f);
      for (const g of pisos.keys()) larga(g);
      if (obra) para();
      for (const f of avisos.values()) f();
      avisos.clear();
      fila.length = 0;
      feitos.clear();
      pisos.clear();
      cam.limpa();
      poeVisiveis(null, null);
    },
    passo() {
      if (!hooksInstalled) installHooks();
      if (velho) this.funde();
      cam.confere();
      AJUSTE.camera = S.cam;
      const D = S.dentro,
        vivas = D ? [...D.malhas.values()] : [],
        g = aVista();
      for (const [p, f] of pisos)
        if (!f.reserva && (f.entrou ||= vivas.includes(p)) && !vivas.includes(p)) larga(p);
      updateRoomsAndDoors();
      this.abre(g);
      if (!obra && fila.length) {
        const q = fila.shift();
        obra = { g: q, f: collectFloorMeshes(q) };
        obra.vai = mergeFloor(q, obra.f);
      }
      if (!obra) {
        let f = pisos.get(g);
        if (!f?.afina) {
          f = null;
          for (const p of pisos.values())
            if (p.afina) {
              f = p;
              break;
            }
        }
        if (f && runSlice(f.afina, S.jogo ? 1.5 : 3)) f.afina = null;
        return;
      }
      let fim = true;
      try {
        fim =
          (!obra.f.l.length && !obra.f.malhas.length) ||
          runSlice(obra.vai, S.jogo ? 2 : obra.visto ? 14 : 4);
      } catch (x) {
        console.error('fusão do andar', x);
        tira(obra.f);
        obra.f = { malhas: [], originais: [] };
      }
      if (!fim) return;
      const { g: q, f } = obra;
      obra = null;
      pisos.delete(q);
      pisos.set(q, f);
      if (f.pede) f.afina = afina(f);
      avisos.get(q)?.();
      avisos.delete(q);
      for (const [v] of pisos) {
        if (pisos.size < 5) break;
        if (v !== g && v !== q) larga(v);
      }
      if (frio) {
        frio = false;
        if (q === g) F.segura(F.aqueceFora(q));
      }
      if (q === g) S.render.shadowMap.needsUpdate = true;
    },
    // Prioritize a newly visible floor before rendering so its original meshes never appear.
    abre(g) {
      if (!g || pisos.has(g) || (obra?.visto && obra.g === g)) return;
      if (obra?.g === g) {
        obra.visto = true;
        desde = performance.now();
        return;
      }
      if (obra) {
        const q = obra.g;
        para();
        if (avisos.has(q)) fila.unshift(q);
      }
      const i = fila.indexOf(g);
      if (i >= 0) fila.splice(i, 1);
      desde = performance.now();
      obra = { g, visto: true, f: collectFloorMeshes(g) };
      obra.vai = mergeFloor(g, obra.f);
    },
    // Sync visibility and clipping with scene changes just before rendering.
    sincroniza() {
      const v = aVista();
      this.abre(v);
      const p = pisos.get(v);
      if (p?.alturas) poeAlturas(p.alturas, p.muros);
      for (const [g, f] of feitos) {
        const o = f.originais[0];
        if (!o) continue;
        const c = o.userData.inteiro ? o.material : null;
        if (c !== f.corte) {
          f.corte = c;
          for (const m of f.malhas) m.material = material(m.userData.fam, m.userData.lado, c);
        }
        for (const m of f.malhas) m.visible = g.visible;
      }
      // Cache clipped materials to avoid shader recompilation each time the player enters a building.
    },
  };
}

// Glass shading ignores the quality level. Windows only vary the room detail above level 1.
function familyDetail(family, detail) {
  if (family === WINDOW) return detail > 1 ? 2 : 1;
  if (family === GLASS) return 1;
  return Math.min(detail, 1);
}

export function cria(F) {
  const { S, Q } = F,
    familyByColor = new Map(),
    patchedMaterials = new Set(),
    noiseAnisotropy = () => (F.movel ? 2 : 4),
    noise = buildNoiseTexture(noiseAnisotropy()),
    uRuido = { value: noise },
    uSurfaceRelief = { value: F.q?.relief ?? 1 },
    uStainedGlass = { value: F.q?.stainedGlass ?? 0 },
    compileFamily = [],
    chave = [],
    niv = () => (F.nivel > 1 ? (F.q?.pos ?? 2) : 0),
    shaderLevel = () => (F.nivel ? niv() : -1);
  let previousShaderLevel = shaderLevel();
  let skinUpdateDelay = 0; // Shader detail follows post-processing quality, which also has a per-pixel cost.
  for (const [f, l] of MATERIAL_FAMILIES) for (const c of l.split(' ')) familyByColor.set(c, f);
  for (const l of Q.lotes) if (!familyByColor.has(l.cor)) familyByColor.set(l.cor, SIDEWALK);
  for (const q of Q.quadras) {
    familyByColor.set(q[4], FLOOR);
    familyByColor.set(q[5], FLOOR);
  }
  for (const b of Q.baixos) if (b.laje) familyByColor.set(b.laje, FLOOR);
  function markCityReceiver(renderer, scene, camera, geometry, object, group) {
    F.modulos.reflexos?.markCityReceiver?.(scene, camera, geometry, object, group);
  }
  const patchMaterial = (m, leafMaterials) => {
    const c = m?.name;
    if (
      !c ||
      patchedMaterials.has(m) ||
      leafMaterials.has(c) ||
      EXCLUDED_COLORS.test(c) ||
      !m.isMeshStandardMaterial ||
      Object.hasOwn(m, 'onBeforeCompile')
    )
      return;
    const f = familyByColor.get(c) ?? PLASTER,
      shaderFamily = f === FLOOR ? SIDEWALK : f;
    compileFamily[f] ||= (s) => {
      F.injeta(s);
      s.uniforms.uRuido = uRuido;
      s.uniforms.uSurfaceRelief = uSurfaceRelief;
      s.uniforms.uStainedGlass = uStainedGlass;
      if (shaderFamily === SIDEWALK) s.uniforms.uSidewalkSeams = { value: f === SIDEWALK };
      if (!F.nivel) return;
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nattribute vec4 aQ; varying vec4 vQ; varying vec3 vMp, vMn;',
        )
        .replace(
          '#include <project_vertex>',
          '#include <project_vertex>\nvQ=aQ; vMp=(modelMatrix*vec4(transformed,1.)).xyz; vMn=mat3(modelMatrix)*objectNormal;',
        );
      s.fragmentShader =
        `#define FAM ${shaderFamily}\n#define NIV ${familyDetail(f, niv())}\n` +
        s.fragmentShader
          .replace('#include <common>', '#include <common>' + PARS)
          .replace(
            '#include <emissivemap_fragment>',
            '#include <emissivemap_fragment>' + MATERIAL_FRAGMENT_BODY,
          );
    };
    const reflectsCity = f === WINDOW || f === CAR || f === GLASS;
    // Track clipped clones and batch materials for changes to the shader variant.
    chave[f] ||= function () {
      patchedMaterials.add(this);
      // Clipped and neighborhood materials call the base cache key with their own material.
      if (reflectsCity && this.onBeforeRender === T.Material.prototype.onBeforeRender)
        this.onBeforeRender = markCityReceiver;
      const detail = shaderLevel();
      return detail < 0 ? 'mat-off' : 'mat' + shaderFamily + 'n' + familyDetail(f, detail);
    };
    if (reflectsCity && m.onBeforeRender === T.Material.prototype.onBeforeRender)
      m.onBeforeRender = markCityReceiver;
    m.onBeforeCompile = compileFamily[f];
    m.customProgramCacheKey = chave[f];
    m.needsUpdate = true;
    patchedMaterials.add(m);
  };
  // Merged materials use the family's existing program with vertex colors.
  const funde = createMeshMerger(F, {
    qual: (m) =>
      patchedMaterials.has(m) && Object.hasOwn(m, 'onBeforeCompile') && !m.onBeforeCompile.veg
        ? (familyByColor.get(m.name) ?? PLASTER)
        : undefined,
    veste(m, f) {
      m.onBeforeCompile = compileFamily[f];
      m.customProgramCacheKey = chave[f];
      patchedMaterials.add(m);
      if (f === WINDOW || f === CAR || f === GLASS) m.onBeforeRender = markCityReceiver;
    },
    larga: (m) => patchedMaterials.delete(m),
  });
  const previousBeforeRender = S.cena.onBeforeRender;
  S.cena.onBeforeRender = function (...a) {
    previousBeforeRender.apply(this, a);
    if (F.nivel) funde.sincroniza();
  };
  return {
    reserva: funde.reserva,
    reservado: funde.reservado,
    prepareCharacter: (character) => pele(F, character.mats.pele),
    refez() {
      const leafMaterials = new Set();
      for (const g of S.fixos)
        if (g.name === 'plantas')
          g.traverse((o) => o.isMesh && leafMaterials.add((o.userData.inteiro || o.material).name));
      for (const m of F.materiais.values()) patchMaterial(m, leafMaterials);
      for (const g of [...S.fixos, ...S.predios.values()])
        if (g.name !== 'plantas')
          g.traverse((o) => {
            if (!o.isMesh || !o.material?.name) return;
            patchMaterial(o.material, leafMaterials);
            addFaceDimensions(o.geometry, WINDOW_COLORS.includes(o.material.name));
          });
      funde.refez();
    },
    nivel(level) {
      uSurfaceRelief.value = F.q?.relief ?? 1;
      uStainedGlass.value = F.q?.stainedGlass ?? 0;
      const detail = shaderLevel(),
        activationChanged = detail < 0 !== previousShaderLevel < 0;
      if (detail !== previousShaderLevel) {
        previousShaderLevel = detail;
        for (const m of patchedMaterials) m.needsUpdate = true;
        if (activationChanged) funde.nivel(level);
      }
      // Disabling effects restores the source meshes before the lightweight batches take over.
      S.liteCity?.setActive(!level);
    },
    passo(dt) {
      const anisotropy = noiseAnisotropy();
      if (noise.anisotropy !== anisotropy) {
        noise.anisotropy = anisotropy;
        noise.needsUpdate = true;
      }
      funde.passo();
      if ((skinUpdateDelay -= dt) > 0) return;
      skinUpdateDelay = 0.5;
      const m = window.jogo?.p?.mats?.pele;
      if (m) pele(F, m);
    },
  };
}
