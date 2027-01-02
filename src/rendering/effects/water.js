// Water effects for tiled pools, low mist, gutter runoff, rain, and splashes.
// The pool surface is an opaque plane. The shader traces the refracted ray to a wall or the bottom, so the terrain needs no cutout.
// The uniforms from F.u use the g prefix here to avoid redeclaring names used by fog chunks.
import { createRiver } from './river.js';

const POOL_TERRAIN_COLORS = ['#4db4cf', '#66c6dc'],
  POOL_SURFACE_HEIGHT = 0.327,
  POOL_MARGIN = 0.13,
  CURB_COLOR = '#dedad0';
const seededRandom = (s) => () => {
  s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const COMMON = `
uniform float gTempo,gNoite,gNuvem,gChuva,gNivel;uniform vec3 gSol,gSolCor,gCeuCor,gNevoaCor,gEu;uniform vec2 gVento;uniform sampler2D tOnda;
vec3 olhar(vec3 p){return isOrthographic?normalize(vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2])):normalize(cameraPosition-p);}
vec3 acaso(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
`;
const COLOR_OUTPUT =
  '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n#include <fog_fragment>\n';

/* Pool */
const POOL_VERTEX = `
attribute vec4 aCx,aViz;attribute float aLado;varying vec3 vP;flat varying vec4 vCx,vViz;flat varying float vLado;
#include <common>
#include <fog_pars_vertex>
#include <shadowmap_pars_vertex>
void main(){vCx=aCx;vViz=aViz;vLado=aLado;vec3 transformed=position,transformedNormal=normalize(normalMatrix*vec3(0.,1.,0.));vec4 worldPosition=modelMatrix*vec4(position,1.),mvPosition=viewMatrix*worldPosition;vP=worldPosition.xyz;gl_Position=projectionMatrix*mvPosition;
#include <shadowmap_vertex>
#include <fog_vertex>
}`;
const POOL_FRAGMENT = `
varying vec3 vP;flat varying vec4 vCx,vViz;flat varying float vLado;uniform vec4 uAneis[12];uniform float uCeuVivo,uWaterMirror,uWindLevel;
#include <common>
#include <packing>
#include <fog_pars_fragment>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
${COMMON}
bool viz(vec2 p){return vViz.z>vViz.x&&p.x>vViz.x-.01&&p.x<vViz.z+.01&&p.y>vViz.y-.01&&p.y<vViz.w+.01;}
float caixa(vec2 p,vec2 d,vec4 b,out float eixo){d+=vec2(1e-5);vec2 t=(mix(b.xy,b.zw,step(0.,d))-p)/d;eixo=step(t.y,t.x);return max(0.,min(t.x,t.y));}
// Distance to the wall, crossing into the neighboring pool when the two touch.
float parede(vec2 p,vec2 d,out float eixo){float t=caixa(p,d,vCx,eixo);if(viz(p+d*(t+.002))){t+=.002;t+=caixa(p+d*t,d,vViz,eixo);}return t;}
float lado(float d,vec2 q,float along,vec2 r){return viz(q)?length(vec2(d,min(abs(along-r.x)+step(abs(r.x-(r.x==vViz.y?vCx.y:vCx.x)),.02)*99.,abs(along-r.y)+step(abs(r.y-(r.y==vViz.w?vCx.w:vCx.z)),.02)*99.))):d;}
float borda(vec2 p){vec4 d=vec4(p-vCx.xy,vCx.zw-p);return min(min(lado(d.x,vec2(vCx.x,p.y),p.y,vViz.yw),lado(d.z,vec2(vCx.z,p.y),p.y,vViz.yw)),min(lado(d.y,vec2(p.x,vCx.y),p.x,vViz.xz),lado(d.w,vec2(p.x,vCx.w),p.x,vViz.xz)));}
vec3 onda(vec2 p){return texture2D(tOnda,p).xyz*2.-1.;}
// The wind pushes the flow, and the pump return slowly circulates water around the center.
vec2 fluxo(vec2 p){vec2 c=(vCx.xy+vCx.zw)*.5,h=(vCx.zw-vCx.xy)*.5,q=(p-c)/h;return gVento*uWindLevel*.12+vec2(-q.y,q.x)*.16*(1.-.5*dot(q,q));}
vec2 pingos(vec2 p,float cel,float vel){vec2 g=vec2(0.),id=floor(p/cel);float t=gTempo*vel;for(int k=0;k<2;k++){vec2 c=id+float(k)*vec2(131.,57.);float f=acaso(vec3(c,3.)).x+t,n=floor(f);f-=n;vec3 r=acaso(vec3(c,mod(n,97.)));if(r.z>gChuva*.85)continue;vec2 d=p-(id+.3+.4*r.xy)*cel;float l=length(d),R=f*cel*.42;g+=d/max(l,.004)*sin((l-R)*170.*.35/cel)*smoothstep(.09*cel,0.,abs(l-R))*(1.-f)*(1.-f);}return g;}
float caustica(vec2 uv){vec2 p=mod(uv*6.2832,6.2832)-250.,i=p;float c=1.,T=gTempo*.55;for(int n=0;n<4;n++){float t=T*(1.-3.5/float(n+1));i=p+vec2(cos(t-i.x)+sin(t+i.y),sin(t-i.y)+cos(t+i.x));c+=1./length(vec2(p.x/(sin(i.x+t)/.005),p.y/(cos(i.y+t)/.005)));}c=1.17-pow(c*.25,1.4);return pow(abs(c),8.);}
vec3 azulejo(vec2 q,float px,vec3 cor,float tam){vec2 id=floor(q/tam),f=abs(fract(q/tam)-.5);float j=1.-smoothstep(.46-px/tam,.475+px/tam,max(f.x,f.y)),v=acaso(vec3(id,7.)).x,some=smoothstep(.6,.15,px/tam);return mix(cor,mix(vec3(.80,.86,.86),cor*(.95+.09*v),j),some);}
float lampadas(vec3 h,vec4 b,float l,out float perto){vec2 t=b.zw-b.xy;bool z=t.y>t.x;float c=z?h.z-b.y:h.x-b.x,L=z?t.y:t.x,n=max(1.,floor(L/3.2)),u=(clamp(floor(c/L*n),0.,n-1.)+.5)*L/n,w=l>.5?(z?b.z:b.w):(z?b.x:b.y),e=(z?h.x:h.z)-w,s=0.;perto=9.;
for(float k=-1.;k<2.;k++){float uu=u+k*L/n;if(uu<0.||uu>L)continue;float d=length(vec3(e,c-uu,h.y+.38));perto=min(perto,d);s+=1./(1.+d*d*1.1);}return s;}
void main(){
  vec3 V=olhar(vP),D=-V,L=normalize(gSol),P=vP;D.y=min(D.y,-.03);float px=max(length(dFdx(vP.xz)),length(dFdy(vP.xz)))*.7,ex,eixo,dia=mix(1.,uCeuVivo,gNoite),sombra=SOMBRA_SOL;
  float alto=smoothstep(-.02,.18,L.y);vec3 sol=gSolCor*sombra*alto*(1.-gNoite*.85)*(1.-.75*gChuva)*.95,amb=(mix(gCeuCor,vec3(dot(gCeuCor,vec3(.333))),.45)*.62+.10)*dia*(1.-.25*gChuva);
  float tb=parede(P.xz,D.xz,ex),tn=${POOL_MARGIN.toFixed(3)}/-D.y;vec3 cor,luzNoite=vec3(.16,.78,.92)*gNoite;
  if(tb<tn){vec3 h=P+D*tb;float a=ex>.5?h.x:h.z;vec3 n=ex>.5?vec3(0.,0.,-sign(D.z)):vec3(-sign(D.x),0.,0.);cor=azulejo(vec2(a,h.y-vP.y),px,vec3(.10,.34,.50),.065)*(amb+sol*max(0.,dot(n,L))+luzNoite*.35)*mix(1.,.72,smoothstep(0.,.13,vP.y-h.y));}
  else{
    vec3 W=P+D*tn;vec2 w=W.xz;float d=borda(w);
    // Waves use two flow phases at three scales.
    vec2 fl=fluxo(w);float f0=fract(gTempo*.22),f1=fract(f0+.5),m=abs(f0*2.-1.);vec3 o=mix(onda((w-fl*f0*4.5)*.19),onda((w-fl*f1*4.5)*.19+.37),m);
    vec2 vento=gVento*uWindLevel;
    vec3 o2=onda(w*.53+vec2(gTempo*.035,-gTempo*.028)+o.xy*.05);vec3 o3=gNivel>1.5?onda(w*1.35-vec2(gTempo*.09,gTempo*.05)*(.6+vento)):vec3(0.);
    float vv=.6+.5*length(vento);vec2 g=(o.xy*.10+o2.xy*.05+o3.xy*.018)*vv;float crista=0.;
    for(int i=0;i<12;i++){vec4 a=uAneis[i];float t=gTempo-a.z;if(a.w<=0.||t<0.||t>3.2)continue;vec2 q=w-a.xy;float l=length(q),R=t*1.05,k=exp(-pow((l-R)*3.4,2.))*exp(-t*1.25)*a.w/(1.+R*.6);g+=q/max(l,.03)*sin((l-R)*19.)*k*.42;crista+=k*(.5+.5*sin((l-R)*19.));}
    float nada=step(gEu.y,-.3);{vec2 q=w-gEu.xz;float l=length(q);g+=nada*q/max(l,.03)*sin(l*15.-gTempo*8.)*.13*exp(-l*1.5);}
    if(gChuva>.02)g+=(pingos(w,.36,1.5)+pingos(w+.17,.23,1.9))*.38*smoothstep(.12,.03,px);
    vec3 N=normalize(vec3(-g.x,1.,-g.y)),R=refract(D,N,.752);
    // The bottom slopes along the long axis and stays flat where pools meet.
    vec2 tam=vCx.zw-vCx.xy;bool z=tam.y>tam.x;float inc=vViz.z>vViz.x?0.:.75/max(tam.x,tam.y);vec2 gr=z?vec2(0.,inc):vec2(inc,0.);float prof=1.2+dot(w-vCx.xy,gr),tf=prof/max(.05,-R.y-dot(gr,R.xz)),tw=parede(w,R.xz,eixo);bool lateral=tw<tf;float t=min(tw,tf);
    vec3 H=vec3(w,0.).xzy+R*t;float fundo=-H.y;vec3 n=lateral?(eixo>.5?vec3(0.,0.,-sign(R.z)):vec3(-sign(R.x),0.,0.)):vec3(0.,1.,0.);
    vec2 q=lateral?vec2(eixo>.5?H.x:H.z,H.y):H.xz;vec3 base=vec3(.56,.84,.88);if(lateral)base=mix(base,vec3(.09,.33,.52),smoothstep(.31,.2,fundo));else{float e=min(min(H.x-vCx.x,vCx.z-H.x),min(H.z-vCx.y,vCx.w-H.z));if(vViz.z<=vViz.x)base=mix(base,vec3(.12,.42,.60),smoothstep(.46,.54,e)*smoothstep(.8,.72,e));}
    vec3 az=azulejo(q,px*1.3,base,.25);
    // Sunlight underwater, including shadows from the rim and caustics.
    vec3 S=refract(-normalize(vec3(L.x,max(L.y,.12),L.z)),vec3(0.,1.,0.),.752);float ts=fundo/-S.y,es,livre=smoothstep(-.12,.22,parede(H.xz-S.xz*.001,-S.xz,es)-ts-.05),ca=.32;
    if(gNivel>1.5){vec2 c=(H-S*ts).xz*.42+g*.25;ca=caustica(c)*.8+caustica(c.yx*.71+.3)*.35;}
    float rasa=lateral?max(0.,dot(n,-S))*.9:max(.35,-S.y);vec3 luz=amb*exp(-fundo*.22)*(lateral?.78:1.)+sol*rasa*livre*(.5+ca*2.3*exp(-fundo*.2));
    float quina=lateral?smoothstep(0.,.5,prof-fundo+.12):smoothstep(0.,.45,parede(H.xz,vec2(-1.,0.),es))*smoothstep(0.,.45,parede(H.xz,vec2(1.,0.),es))*smoothstep(0.,.45,parede(H.xz,vec2(0.,-1.),es))*smoothstep(0.,.45,parede(H.xz,vec2(0.,1.),es));luz*=.72+.28*quina;
    if(nada>.5){vec2 k=(H-S*ts*.7).xz-gEu.xz;luz*=1.-.5*exp(-dot(k,k)*3.2);}
    float p1,p2=9.,la=lampadas(H,vCx,vLado,p1),lv=lampadas(vec3(w.x,-.45,w.y),vCx,vLado,p2);if(vViz.z>vViz.x){float a,b;la+=lampadas(H,vViz,1.-vLado,a);lv+=lampadas(vec3(w.x,-.45,w.y),vViz,1.-vLado,b);p1=min(p1,a);}
    luz+=luzNoite*la*(1.+ca*1.5);cor=az*luz+vec3(.75,1.,.98)*gNoite*smoothstep(.17,.09,p1)*2.2;
    float cam=t+fundo*.5;vec3 abs3=exp(-vec3(.46,.085,.055)*cam);vec3 turva=vec3(.015,.30,.40)*(amb*.95+sol*.5)+vec3(.02,.42,.55)*gNoite*lv*.85;cor=cor*abs3+turva*(1.-exp(-cam*.24));
    // Surface lighting combines a Fresnel sky reflection, sun glitter, and foam.
    float nv=max(dot(N,V),.02),fr=.02+.98*pow(1.-nv,5.);vec3 E=reflect(D,N);E.y=abs(E.y);float nu=smoothstep(.62-gNuvem*.5,.95,onda(w*.012+E.xz*.21+vento*gTempo*.003).z*.5+.5);vec3 ceu=mix(gNevoaCor,gCeuCor,smoothstep(0.,.65,E.y));ceu=mix(ceu,gNevoaCor*1.08,nu*.6)*dia;
#ifdef TEM_REFLEXO
    if(uWaterMirror>0.&&refPlano.y==1.&&refPlano.z>0.){vec3 Er=reflect(D,normalize(vec3(-g.x*.45,1.,-g.y*.45)));Er.y=max(abs(Er.y),.04);vec4 rr=refLe(vP,Er,.012);ceu=mix(ceu,rr.rgb,min(1.,rr.a*(.75+.25*uWaterMirror)));}
#endif
    cor=mix(cor,ceu,clamp(fr*1.5+.05+.16*smoothstep(.02,.13,dot(g,normalize(V.xz+1e-4))),0.,1.));
    vec3 Nb=normalize(vec3(-g.x*3.2-o3.y*.16,1.,-g.y*3.2+o3.x*.16)),M=normalize(L+V);float hb=max(dot(Nb,M),0.),br=pow(hb,420.)*5.+pow(hb,60.)*.16;br*=1.+2.*smoothstep(.35,.8,o3.z);cor+=gSolCor*br*sombra*alto*(1.-gNoite*.8)*(1.-gChuva*.85);
    float es2=texture2D(tOnda,w*1.1+o.xy*.12+fl*gTempo*.12).z,esp=smoothstep(.16,.0,d+(es2-.5)*.17)*.42+smoothstep(.018+px,.0,d)*.16;{float l=length(w-gEu.xz);esp+=nada*smoothstep(.5,.2,l)*smoothstep(.42,.7,es2)*.6;}esp+=min(.35,crista*.4)*smoothstep(.45,.75,es2);
    cor=mix(cor,(amb*1.15+sol*.65+luzNoite*.6),clamp(esp,0.,.8));
    cor*=1.-.35*smoothstep(.12,.0,d)*(1.-esp);
  }
  gl_FragColor=vec4(cor,1.);${COLOR_OUTPUT}}`;

/* Low mist and gutter runoff */
const PLANE_VERTEX = `attribute vec4 aD;varying vec4 vD;varying vec3 vP;varying vec2 vUv;
#include <common>
#include <fog_pars_vertex>
void main(){vD=aD;vUv=uv;vec3 transformed=position;vec4 worldPosition=modelMatrix*vec4(position,1.),mvPosition=viewMatrix*worldPosition;vP=worldPosition.xyz;gl_Position=projectionMatrix*mvPosition;
#include <fog_vertex>
}`;
const MIST_FRAGMENT = `varying vec4 vD;varying vec3 vP;varying vec2 vUv;uniform float uForca;
#include <common>
#include <fog_pars_fragment>
${COMMON}
void main(){vec2 p=vP.xz,a=min(vUv,1.-vUv)*vD.xy;float b=smoothstep(0.,1.9,a.x)*smoothstep(0.,1.9,a.y);vec2 v=gVento*gTempo;float n=texture2D(tOnda,p*.085+v*.006+vD.z*.31).z*.6+texture2D(tOnda,p*.21-v.yx*.009+vD.z*.17).z*.4;
float k=uForca*b*smoothstep(.36,.72,n)*(1.-vD.z*.75)*mix(.27,.3,gNoite);if(k<.004)discard;vec3 c=mix(gNevoaCor*.95+.05,vec3(.30,.43,.52),gNoite*.85);gl_FragColor=vec4(c,k);${COLOR_OUTPUT}}`;
const GUTTER_FRAGMENT = `varying vec4 vD;varying vec3 vP;varying vec2 vUv;
#include <common>
#include <fog_pars_fragment>
${COMMON}
void main(){float u=vUv.x,v=vUv.y;vec2 a=texture2D(tOnda,vec2(u*.32-gTempo*.34,v*.22+u*.02)).xy*2.-1.,b=texture2D(tOnda,vec2(u*.9-gTempo*.8,v*.5+.3)).xy*2.-1.;float h=texture2D(tOnda,vec2(u*.16-gTempo*.17,v*.12)).z,larg=.42+.5*h;
float k=smoothstep(larg,larg-.35,v);vec3 N=normalize(vec3(a.x*.16+b.x*.12,1.,a.y*.16+b.y*.12)),V=olhar(vP),E=reflect(-V,N);float fr=.05+.95*pow(1.-max(dot(N,V),0.),5.);
vec3 ceu=mix(gNevoaCor,gCeuCor,smoothstep(0.,.7,E.y))*mix(1.,.45,gNoite);float fio=smoothstep(.60,.80,texture2D(tOnda,vec2(u*.55-gTempo*.62,v*.75)).z)*smoothstep(.75,.2,v);
vec3 c=mix(vec3(.13,.15,.16),ceu,clamp(fr*1.6+.12,0.,1.))+ceu*fio*.2;gl_FragColor=vec4(c,k*smoothstep(.05,.55,gChuva)*(.6+fio*.12));${COLOR_OUTPUT}}`;

/* Rain, splash rings, and droplets are computed in the vertex shader */
const RAIN_COMMON = `uniform vec3 uAlvo,uLado;uniform vec4 uBase;uniform float uPx;uniform sampler2D tAlto;varying vec2 vUv;varying float vA;
#include <common>
#include <fog_pars_vertex>
${COMMON}
float alto(vec2 p){vec2 q=(p-uBase.xy)/(uBase.zw-uBase.xy);return q.x<0.||q.y<0.||q.x>1.||q.y>1.?-99.:textureLod(tAlto,vec2(q.x,1.-q.y),0.).r;}
vec2 volta(vec2 r){return uAlvo.xz+(fract((r*uLado.xz-uAlvo.xz)/uLado.xz)-.5)*uLado.xz;}
`;
const RAIN_VERTEX = `attribute vec4 aR;${RAIN_COMMON}
void main(){vUv=uv;float esc=uLado.x/34.,vel=12.+4.*aR.w;vec3 v=vec3(gVento.x*2.6,-vel,gVento.y*2.6);vec3 p=aR.xyz*uLado+v*gTempo;p=uAlvo+(fract((p-uAlvo)/uLado)-.5)*uLado;
vec3 e=normalize(v),V=olhar(p),s=normalize(cross(e,V));float L=(.42+.4*aR.w)*pow(esc,.55),g=max(.0065,uPx*.62);vec3 transformed=p+e*(uv.y-.5)*L+s*(uv.x-.5)*2.*g;
vA=step(aR.w,.25+gChuva)*smoothstep(0.,.15,gChuva)*(isOrthographic?1.:smoothstep(.6,2.5,distance(p,cameraPosition)));if(p.y<alto(p.xz)+L*.4)vA=0.;
vec4 worldPosition=vec4(transformed,1.),mvPosition=viewMatrix*worldPosition;gl_Position=vA<=0.?vec4(2.,2.,2.,1.):projectionMatrix*mvPosition;
#include <fog_vertex>
}`;
const RAIN_FRAGMENT = `varying vec2 vUv;varying float vA;
#include <common>
#include <fog_pars_fragment>
${COMMON}
void main(){float k=smoothstep(0.,.5,.5-abs(vUv.x-.5))*smoothstep(0.,.8,1.-vUv.y)*smoothstep(0.,.1,vUv.y);gl_FragColor=vec4(mix(vec3(.80,.87,.93),vec3(.46,.55,.70),gNoite),k*vA*.46);${COLOR_OUTPUT}}`;
const SPLASH_RING_VERTEX = `attribute vec4 aR;attribute float aTipo;varying float vT,vF;${RAIN_COMMON}
void main(){vUv=uv;vT=aTipo;float c=aR.z+gTempo*(1.9+aR.w),n=floor(c);vF=c-n;vec3 r=acaso(vec3(aR.xy*511.,mod(n,89.)));vec2 q=volta(r.xy);float y=alto(q);vec3 p=vec3(q.x,y+.012,q.y),V=olhar(p),s=normalize(cross(vec3(0.,1.,0.),V));float tam=(.055+.06*aR.w);
vec3 transformed=aTipo<.5?p+vec3(uv.x-.5,0.,uv.y-.5)*tam*1.9:p+s*(uv.x-.5)*tam*1.5+vec3(0.,uv.y*tam*1.15,0.);transformed+=V*.03;
vA=step(r.z,gChuva)*step(-1.,y)*smoothstep(uLado.x*.5,uLado.x*.4,distance(q,uAlvo.xz));vec4 worldPosition=vec4(transformed,1.),mvPosition=viewMatrix*worldPosition;gl_Position=vA<=0.||vF>.62?vec4(2.,2.,2.,1.):projectionMatrix*mvPosition;vF/=.62;
#include <fog_vertex>
}`;
const SPLASH_RING_FRAGMENT = `varying vec2 vUv;varying float vA,vT,vF;
#include <common>
#include <fog_pars_fragment>
${COMMON}
void main(){float k;if(vT<.5){float l=length(vUv-.5)*2.;k=smoothstep(.16,0.,abs(l-vF*.85))*(1.-vF)*.34;}else{vec2 q=vec2((vUv.x-.5)*2.,vUv.y);k=0.;for(int i=0;i<5;i++){float f=float(i)-2.,v=1.-abs(f)*.16;vec2 c=vec2(f*.36*vF,v*3.4*vF*(1.-vF)*.95);k+=smoothstep(.13,.0,length((q-c)*vec2(1.,.75)));}k*=(1.-vF)*.5;}
if(k<.01)discard;gl_FragColor=vec4(mix(vec3(.88,.94,.98),vec3(.50,.60,.74),gNoite),min(1.,k)*vA);${COLOR_OUTPUT}}`;
const DROPLET_VERTEX = `attribute vec4 aP,aV;uniform float uPx;varying vec2 vUv;varying float vA;
#include <common>
#include <fog_pars_vertex>
${COMMON}
void main(){vUv=uv;float t=gTempo-aP.w,vida=.95;vec3 v=aV.xyz-vec3(0.,9.8*t,0.),p=aP.xyz+aV.xyz*t-vec3(0.,4.9*t*t,0.);vA=t<0.||t>vida||p.y<aP.y-.04?0.:1.-smoothstep(.55,1.,t/vida);
vec3 V=olhar(p),e=normalize(v-V*dot(v,V)+vec3(0.,1e-4,0.)),s=normalize(cross(e,V));float g=max(aV.w,uPx*.9);vec3 transformed=p+s*(uv.x-.5)*2.*g+e*(uv.y-.5)*2.*g*(1.+min(1.6,length(v)*.4));vec4 worldPosition=vec4(transformed,1.),mvPosition=viewMatrix*worldPosition;gl_Position=vA<=0.?vec4(2.,2.,2.,1.):projectionMatrix*mvPosition;
#include <fog_vertex>
}`;
const DROPLET_FRAGMENT = `varying vec2 vUv;varying float vA;
#include <common>
#include <fog_pars_fragment>
${COMMON}
void main(){float l=length(vUv-.5)*2.,k=smoothstep(1.,.45,l);if(k<.01)discard;vec3 c=mix(vec3(.72,.90,.96),vec3(1.),smoothstep(.5,.1,length(vUv-vec2(.4,.62))*2.));gl_FragColor=vec4(c*mix(1.,.6,gNoite),k*vA*.85);${COLOR_OUTPUT}}`;

export function cria(F) {
  const { T, S, Q } = F,
    G = new T.Group(),
    R = seededRandom(20260),
    vec = (a, b, c) => new T.Vector3(a, b, c);
  G.name = 'agua';
  F.grupo.add(G);

  // Tiling texture with the slope (r, g) and height (b) of a sum of waves.
  const N = 128,
    textureData = new Uint8Array(N * N * 4),
    ks = [];
  for (let i = 0; i < 46; i++) {
    const a = R() * 6.283,
      m = 2 + Math.pow(R(), 1.6) * 13,
      x = Math.round(Math.cos(a) * m),
      y = Math.round(Math.sin(a) * m),
      l = Math.hypot(x, y) || 1;
    ks.push([x, y, R() * 6.283, 1 / Math.pow(l, 0.95)]);
  }
  {
    const H = new Float32Array(N * N * 3),
      mx = [0, 0, 0];
    for (let y = 0, o = 0; y < N; y++)
      for (let x = 0; x < N; x++, o += 3) {
        for (const [a, b, f, p] of ks) {
          const w = ((a * x + b * y) / N) * 6.2832 + f,
            c = Math.cos(w) * p;
          H[o] += a * c;
          H[o + 1] += b * c;
          H[o + 2] += Math.sin(w) * p;
        }
        for (let k = 0; k < 3; k++) mx[k] = Math.max(mx[k], Math.abs(H[o + k]));
      }
    for (let i = 0; i < N * N; i++) {
      for (let k = 0; k < 3; k++) textureData[i * 4 + k] = 127.5 + (H[i * 3 + k] / mx[k]) * 127;
      textureData[i * 4 + 3] = 255;
    }
  }
  const tOnda = new T.DataTexture(textureData, N, N);
  tOnda.wrapS = tOnda.wrapT = T.RepeatWrapping;
  tOnda.magFilter = T.LinearFilter;
  tOnda.minFilter = T.LinearMipmapLinearFilter;
  tOnda.generateMipmaps = true;
  tOnda.anisotropy = 8;
  tOnda.needsUpdate = true;

  const sharedUniforms = { tOnda: { value: tOnda } };
  for (const k in F.u) sharedUniforms['g' + k.slice(1)] = F.u[k];
  const rippleRings = Array.from({ length: 12 }, () => new T.Vector4()),
    B = Q.base,
    uPx = { value: 0.02 },
    uAlvo = { value: vec(0, 0, 0) },
    uLado = { value: vec(34, 18, 34) },
    uForca = { value: 0 },
    uCeuVivo = { value: 1 },
    uWaterMirror = { value: 1 },
    uWindLevel = { value: 1 };
  const surfaceUniforms = { uCeuVivo, uWaterMirror, uWindLevel };
  const heightTarget = new T.WebGLRenderTarget(1024, 1024, {
    type: T.HalfFloatType,
    format: T.RGBAFormat,
    minFilter: T.NearestFilter,
    magFilter: T.NearestFilter,
  });
  const rainUniforms = {
    uAlvo,
    uLado,
    uPx,
    uBase: { value: new T.Vector4(B[0], -B[3], B[2], -B[1]) },
    tAlto: { value: heightTarget.texture },
  };
  const createMaterial = (name, vertexShader, fragmentShader, u = {}, op = {}) => {
    const m = new T.ShaderMaterial({
      name: 'agua-' + name,
      vertexShader,
      fragmentShader,
      fog: true,
      ...op,
      uniforms: {
        ...T.UniformsUtils.clone(T.UniformsLib.fog),
        ...(op.lights && T.UniformsUtils.clone(T.UniformsLib.lights)),
        ...sharedUniforms,
        ...u,
      },
    });
    m.onBeforeCompile = (s) => F.injeta(s);
    return m;
  };
  const river = createRiver(
    F,
    G,
    POOL_SURFACE_HEIGHT,
    createMaterial,
    COMMON,
    COLOR_OUTPUT,
    surfaceUniforms,
  );
  // The sky supplies a local shadow map with a penumbra. Otherwise use the Three.js shadow mask.
  const sunShadow =
    '\n#if defined(USE_FOG)&&defined(USE_SHADOWMAP)&&NUM_DIR_LIGHT_SHADOWS>1\n#define SOMBRA_SOL ' +
    (T.ShaderChunk.shadowmap_pars_fragment.includes('float ceuSombra')
      ? 'ceuSombra(max(.1,normalize(gSol).y))'
      : 'getShadowMask()') +
    '\n#else\n#define SOMBRA_SOL getShadowMask()\n#endif\n';
  const TRANSPARENT_OPTIONS = { transparent: true, depthWrite: false, side: T.DoubleSide },
    createMesh = (name, geo, mat, order) => {
      const m = new T.Mesh(geo, mat);
      m.name = 'agua-' + name;
      m.frustumCulled = false;
      m.renderOrder = order;
      G.add(m);
      return m;
    };
  const createGeometry = (at, idx) => {
    const g = new T.BufferGeometry();
    for (const [k, [l, n]] of Object.entries(at))
      g.setAttribute(k, new T.Float32BufferAttribute(l, n));
    if (idx) g.setIndex(idx);
    return g;
  };

  /* Pools and mist */
  const cx = Q.piscinas.map(([a, b, c, d]) => [a, -d, c, -b]),
    pos = [],
    aC = [],
    aV = [],
    aL = [],
    ix = [],
    nP = [],
    nD = [],
    nU = [],
    nI = [];
  cx.forEach((q, i) => {
    const v = cx.find(
        (o, j) =>
          j !== i &&
          o[0] <= q[2] + 0.01 &&
          o[2] >= q[0] - 0.01 &&
          o[1] <= q[3] + 0.01 &&
          o[3] >= q[1] - 0.01,
      ) || [0, 0, 0, 0],
      z = q[3] - q[1] > q[2] - q[0],
      n = pos.length / 3,
      touchesNeighbor =
        v[2] > v[0] && (z ? Math.abs(v[0] - q[2]) < 0.02 : Math.abs(v[1] - q[3]) < 0.02);
    for (const [x, y] of [
      [0, 1],
      [2, 1],
      [2, 3],
      [0, 3],
    ]) {
      pos.push(q[x], POOL_SURFACE_HEIGHT, q[y]);
      aC.push(...q);
      aV.push(...v);
      aL.push(touchesNeighbor ? 0 : 1);
    }
    ix.push(n, n + 2, n + 1, n, n + 3, n + 2);
    const s = 1.7,
      w = q[2] - q[0] + 2 * s,
      h = q[3] - q[1] + 2 * s;
    for (let k = 0; k < 6; k++) {
      const m = nP.length / 3,
        a = POOL_SURFACE_HEIGHT + 0.06 + k * 0.13;
      for (const [x, y] of [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ]) {
        nP.push(q[0] - s + w * x, a, q[1] - s + h * y);
        nD.push(w, h, k / 5, i);
        nU.push(x, y);
      }
      nI.push(m, m + 2, m + 1, m, m + 3, m + 2);
    }
  });
  const poolMesh = createMesh(
    'piscinas',
    createGeometry({ position: [pos, 3], aCx: [aC, 4], aViz: [aV, 4], aLado: [aL, 1] }, ix),
    createMaterial(
      'piscina',
      POOL_VERTEX,
      sunShadow + POOL_FRAGMENT,
      { uAneis: { value: rippleRings }, ...surfaceUniforms },
      { lights: true },
    ),
    800,
  );
  /* Render after other opaque objects so hidden water is skipped and reflexos.js can detect visible water. */ poolMesh.receiveShadow = true;
  const mistMesh = createMesh(
    'nevoa',
    createGeometry({ position: [nP, 3], aD: [nD, 4], uv: [nU, 2] }, nI),
    createMaterial('nevoa', PLANE_VERTEX, MIST_FRAGMENT, { uForca }, TRANSPARENT_OPTIONS),
    6,
  );
  const gutterMesh = createMesh(
    'sarjeta',
    new T.BufferGeometry(),
    createMaterial(
      'sarjeta',
      PLANE_VERTEX,
      GUTTER_FRAGMENT,
      {},
      {
        ...TRANSPARENT_OPTIONS,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -2,
      },
    ),
    1,
  );
  gutterMesh.visible = false;

  // The runoff follows the vertical curb faces from the ground mesh.
  function buildGutter() {
    const m = S.fixos[0]?.children.find(
      (o) => (o.userData.inteiro || o.material).name === CURB_COLOR,
    );
    if (!m) return;
    const p = m.geometry.attributes.position.array,
      P = [],
      U = [],
      D = [],
      I = [];
    let u = 0,
      ux = null,
      uz = null;
    for (let i = 0; i + 17 < p.length; i += 18) {
      const ax = p[i],
        ay = p[i + 1],
        az = p[i + 2],
        bx = p[i + 3],
        by = p[i + 4],
        bz = p[i + 5];
      if (ay !== 0 || by !== 0 || Math.abs(p[i + 7] - F.PISO) > 0.001) {
        if (p[i + 7] !== p[i + 1]) i -= 9;
        continue;
      }
      const dx = bx - ax,
        dz = bz - az,
        l = Math.hypot(dx, dz);
      if (l < 0.05) continue;
      const nx = -dz / l,
        nz = dx / l,
        L = 0.62,
        mx = (ax + bx) / 2 + nx,
        mz = (az + bz) / 2 + nz;
      if (ux === null || Math.hypot(ax - ux, az - uz) > 0.01) u = 0;
      ux = bx;
      uz = bz;
      if (mx < B[0] || mx > B[2] || mz < -B[3] || mz > -B[1]) {
        u += l;
        continue;
      }
      const n = P.length / 3;
      P.push(
        ax,
        0.042,
        az,
        bx,
        0.042,
        bz,
        bx + nx * L,
        0.042,
        bz + nz * L,
        ax + nx * L,
        0.042,
        az + nz * L,
      );
      U.push(u, 0, u + l, 0, u + l, 1, u, 1);
      for (let k = 0; k < 4; k++) D.push(0, 0, 0, 0);
      I.push(n, n + 1, n + 2, n, n + 2, n + 3);
      u += l;
    }
    gutterMesh.geometry.dispose();
    gutterMesh.geometry = createGeometry({ position: [P, 3], uv: [U, 2], aD: [D, 4] }, I);
  }

  /* Rain */
  const inst = (n, quads) => {
    const g = new T.InstancedBufferGeometry(),
      p = [],
      u = [],
      t = [],
      i = [];
    for (let q = 0; q < quads; q++) {
      const a = q * 4;
      for (const [x, y] of [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ]) {
        p.push(0, 0, 0);
        u.push(x, y);
        t.push(q);
      }
      i.push(a, a + 1, a + 2, a, a + 2, a + 3);
    }
    g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(u, 2));
    g.setAttribute('aTipo', new T.Float32BufferAttribute(t, 1));
    g.setIndex(i);
    g.instanceCount = n;
    return g;
  };
  const randomAttribute = (n) =>
      new T.InstancedBufferAttribute(Float32Array.from({ length: n * 4 }, R), 4),
    RAIN_COUNTS = [1300, 3000, 5200],
    RING_COUNTS = [220, 500, 900];
  let q = 2; // q selects counts from the wildlife quality setting.
  const gC = inst(RAIN_COUNTS[2], 1),
    gK = inst(RING_COUNTS[2], 2);
  gC.setAttribute('aR', randomAttribute(RAIN_COUNTS[2]));
  gK.setAttribute('aR', randomAttribute(RING_COUNTS[2]));
  const rainStreaks = createMesh(
      'chuva',
      gC,
      createMaterial('chuva', RAIN_VERTEX, RAIN_FRAGMENT, rainUniforms, TRANSPARENT_OPTIONS),
      8,
    ),
    splashRings = createMesh(
      'coroas',
      gK,
      createMaterial(
        'coroas',
        SPLASH_RING_VERTEX,
        SPLASH_RING_FRAGMENT,
        rainUniforms,
        TRANSPARENT_OPTIONS,
      ),
      7,
    );
  rainStreaks.visible = splashRings.visible = false;

  // A top-down height map locates rain impacts on streets, roofs, and cars and detects overhead cover.
  const heightCamera = new T.OrthographicCamera(
    (B[0] - B[2]) / 2,
    (B[2] - B[0]) / 2,
    (B[3] - B[1]) / 2,
    (B[1] - B[3]) / 2,
    1,
    260,
  );
  heightCamera.position.set((B[0] + B[2]) / 2, 200, -(B[1] + B[3]) / 2);
  heightCamera.up.set(0, 0, -1);
  heightCamera.lookAt(heightCamera.position.x, 0, heightCamera.position.z);
  heightCamera.updateMatrixWorld();
  const heightMaterial = new T.ShaderMaterial({
    side: T.DoubleSide,
    vertexShader:
      'varying float vY;void main(){vec4 p=vec4(position,1.);\n#ifdef USE_INSTANCING\np=instanceMatrix*p;\n#endif\np=modelMatrix*p;vY=p.y;gl_Position=projectionMatrix*viewMatrix*p;}',
    fragmentShader: 'varying float vY;void main(){gl_FragColor=vec4(vY,0.,0.,1.);}',
  });
  let heightMapDirty = true;
  function renderHeightMap() {
    heightMapDirty = false;
    const r = S.render,
      c = S.cena,
      some = [
        ...F.grupo.children.filter((o) => o.name !== 'fundidos'),
        S.jogo && F.jogo()?.p?.g,
        S.jogo && F.jogo()?.camada,
      ].filter(Boolean),
      antes = some.map((o) => o.visible),
      torres = [...S.predios.values(), ...S.fixos],
      tv = torres.map((o) => o.visible),
      fundo = c.background,
      fog = c.fog,
      sm = r.shadowMap.needsUpdate,
      alvo = r.getRenderTarget(),
      cc = r.getClearColor(new T.Color()),
      ca = r.getClearAlpha(),
      ce = r.localClippingEnabled;
    some.forEach((o) => {
      o.visible = false;
    });
    torres.forEach((o) => {
      o.visible = true;
    });
    c.background = null;
    c.fog = null;
    c.overrideMaterial = heightMaterial;
    r.shadowMap.needsUpdate = false;
    r.localClippingEnabled = false;
    r.setRenderTarget(heightTarget);
    r.setClearColor('#000', 1);
    r.clear();
    try {
      r.render(c, heightCamera);
    } finally {
      r.setRenderTarget(alvo);
      r.setClearColor(cc, ca);
      r.localClippingEnabled = ce;
      r.shadowMap.needsUpdate = sm;
      c.overrideMaterial = null;
      c.background = fundo;
      c.fog = fog;
      some.forEach((o, i) => {
        o.visible = antes[i];
      });
      torres.forEach((o, i) => {
        o.visible = tv[i];
      });
    }
  }

  /* Splashes use a fixed ring buffer of droplets with trajectories computed in the shader. */
  const MAX = 260,
    gG = inst(MAX, 1),
    aP = new T.InstancedBufferAttribute(new Float32Array(MAX * 4).fill(-99), 4),
    aVel = new T.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  gG.setAttribute('aP', aP);
  gG.setAttribute('aV', aVel);
  let nextDroplet = 0,
    lastSplash = -9,
    rippleIndex = 0;
  const dropletMesh = createMesh(
    'gotas',
    gG,
    createMaterial('gotas', DROPLET_VERTEX, DROPLET_FRAGMENT, { uPx }, TRANSPARENT_OPTIONS),
    7,
  );
  dropletMesh.visible = false;
  const insidePool = (x, z) => cx.some((q) => x > q[0] && x < q[2] && z > q[1] && z < q[3]),
    addRipple = (x, z, f) => {
      rippleRings[rippleIndex++ % 12].set(x, z, F.u.uTempo.value, f);
    };
  function splash(x, y, z, f = 1) {
    if (F.calmo || !F.nivel) return;
    const t = F.u.uTempo.value,
      n = Math.round(Math.min(60, 7 + 26 * f) * [0.5, 0.75, 1][q]);
    for (let i = 0; i < n; i++, nextDroplet = (nextDroplet + 1) % MAX) {
      const a = R() * 6.283,
        h = (0.35 + R() * 1.1) * Math.sqrt(f),
        r = 0.1 + R() * 0.16;
      aP.setXYZW(nextDroplet, x + Math.cos(a) * r, y, z + Math.sin(a) * r, t + R() * 0.05);
      aVel.setXYZW(
        nextDroplet,
        Math.cos(a) * h,
        (1.3 + R() * 2.2) * Math.sqrt(f),
        Math.sin(a) * h,
        0.009 + R() * 0.016,
      );
    }
    aP.needsUpdate = aVel.needsUpdate = true;
    lastSplash = t;
    if (insidePool(x, z)) addRipple(x, z, Math.min(1.6, 0.5 + f * 0.6));
  }

  let wasSwimming = false,
    swimDistance = 0,
    swimTime = 0,
    ax = 0,
    az = 0;
  const raycaster = new T.Raycaster(),
    screenCenter = new T.Vector2(),
    groundPlane = new T.Plane(vec(0, 1, 0), -1),
    targetPoint = vec(0, 0, 0);
  const updateTerrainPools = () => {
    for (const o of S.fixos[0]?.children || [])
      if (POOL_TERRAIN_COLORS.includes((o.userData.inteiro || o.material)?.name))
        o.visible = !F.nivel;
  };
  if (!F.mobileUi) {
    S.render.domElement.addEventListener('webglcontextlost', () => {
      // Release the old framebuffer while keeping the rain materials' texture reference.
      heightTarget.dispose();
      heightMapDirty = true;
    });
  }
  return {
    refez() {
      updateTerrainPools();
      buildGutter();
      river.sync();
      heightMapDirty = true;
    },
    nivel(n) {
      q = n < 2 ? 0 : (F.q?.vida ?? 2);
      uWaterMirror.value = n ? (F.q?.waterMirror ?? 1) : 0;
      uWindLevel.value = [0, 1, 1.45][F.q?.wind ?? 1];
      river.sync();
      updateTerrainPools();
      gC.instanceCount = n ? RAIN_COUNTS[q] : 0;
      gK.instanceCount = n ? RING_COUNTS[q] : 0;
      heightMapDirty = true;
    },
    evento(name, d) {
      if (name === 'respingo') splash(d.x, d.y ?? 0.05, d.z, d.forca ?? 1);
    },
    passo(dt, t) {
      const u = F.u,
        J = F.jogo(),
        c = S.cam,
        h = F.hora,
        outdoors = !S.dentro,
        smoothStep = (a, b, v) => T.MathUtils.smoothstep(v, a, b);
      river.sync();
      poolMesh.visible = S.fixos[0]?.visible !== false;
      uCeuVivo.value = F.modulos.ceu?.passo ? 1 : 0.3;
      uForca.value =
        Math.max(smoothStep(4, 5.6, h) * (1 - smoothStep(7.2, 9, h)), u.uNoite.value * 0.4) *
        (1 - u.uChuva.value * 0.8);
      mistMesh.visible = poolMesh.visible && uForca.value > 0.02;
      // Center and size of the camera view.
      const orthographic = c.isOrthographicCamera;
      let viewHeight;
      if (orthographic) {
        viewHeight = (c.top - c.bottom) / c.zoom;
        if (J) targetPoint.copy(J.pos);
        else {
          raycaster.setFromCamera(screenCenter, c);
          raycaster.ray.intersectPlane(groundPlane, targetPoint);
        }
      } else {
        const d = J ? c.position.distanceTo(J.pos) : 20;
        viewHeight = 2 * d * Math.tan((c.fov * Math.PI) / 360);
        c.getWorldDirection(targetPoint);
        targetPoint.y = 0;
        targetPoint.normalize().multiplyScalar(11).add(c.position);
      }
      uPx.value = viewHeight / Math.max(1, S.canvas.clientHeight);
      const rainWidth = orthographic
        ? 34 *
          Math.pow(1.6, Math.max(0, Math.ceil(Math.log((viewHeight * 2) / 34) / Math.log(1.6))))
        : 30;
      uLado.value.set(rainWidth, Math.max(18, rainWidth * 0.5), rainWidth);
      uAlvo.value.copy(targetPoint);
      uAlvo.value.y = Math.max(0, uAlvo.value.y) + uLado.value.y * 0.32;
      const isRaining = u.uChuva.value > 0.02 && !F.calmo && outdoors;
      rainStreaks.visible = isRaining;
      splashRings.visible = isRaining && rainWidth < 90;
      gutterMesh.visible = u.uChuva.value > 0.06 && outdoors;
      if (isRaining && heightMapDirty) renderHeightMap();
      // Handle entry, swimming, and exit.
      const isSwimming = !!J?.agua;
      if (J) {
        const P = J.pos,
          distanceMoved = Math.hypot(P.x - ax, P.z - az);
        ax = P.x;
        az = P.z;
        if (isSwimming !== wasSwimming) {
          splash(P.x, POOL_SURFACE_HEIGHT - 0.08, P.z, isSwimming ? 1.8 : 0.7);
          swimDistance = 0;
        } else if (isSwimming) {
          swimDistance += Math.min(0.5, distanceMoved);
          swimTime += dt;
          if (swimDistance > 0.42) {
            swimDistance = 0;
            addRipple(P.x, P.z, 0.75);
            splash(
              P.x + Math.sin(J.rumo || 0) * 0.35,
              POOL_SURFACE_HEIGHT - 0.08,
              P.z + Math.cos(J.rumo || 0) * 0.35,
              0.16,
            );
          } else if (swimTime > 1.3) {
            swimTime = 0;
            addRipple(P.x, P.z, 0.4);
          }
        }
      }
      wasSwimming = isSwimming;
      dropletMesh.visible = t - lastSplash < 1.1;
    },
  };
}
