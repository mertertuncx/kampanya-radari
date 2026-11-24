/* ============================================================
   Kampanya Evreni — GLSL + three.js materyal fabrikaları (Scene A).
   Saf: her fabrika parametreleri alır, bir Material döndürür. three.js
   sembolleri ADLANDIRILMIŞ import edilir — ad alanı (import * as THREE)
   değer olarak dolaşırsa paketleyici tree-shaking yapamaz, tüm kütüphane
   iner. Geometriler + per-vertex tamponlar bileşende (veri-temelli)
   kurulur. Renkler önceden kurulmuş Color (lineer) olarak geçirilir
   → palet kontrolü çağırana ait. Kaynak: newdesign "Kampanya Evreni" export'u.
   ============================================================ */

import { ShaderMaterial, AdditiveBlending, BackSide } from 'three'

/** Paylaşılan değer-gürültüsü (value-noise) + fbm — gezegen/sis shader'larında. */
const NOISE_GLSL = `
  vec3 hash3(vec3 p){ p=vec3(dot(p,vec3(127.1,311.7,74.7)),dot(p,vec3(269.5,183.3,246.1)),dot(p,vec3(113.5,271.9,124.6))); return -1.0+2.0*fract(sin(p)*43758.5453123); }
  float noise(vec3 p){ vec3 i=floor(p),f=fract(p); vec3 u=f*f*(3.0-2.0*f);
    return mix(mix(mix(dot(hash3(i+vec3(0,0,0)),f-vec3(0,0,0)),dot(hash3(i+vec3(1,0,0)),f-vec3(1,0,0)),u.x),
                   mix(dot(hash3(i+vec3(0,1,0)),f-vec3(0,1,0)),dot(hash3(i+vec3(1,1,0)),f-vec3(1,1,0)),u.x),u.y),
               mix(mix(dot(hash3(i+vec3(0,0,1)),f-vec3(0,0,1)),dot(hash3(i+vec3(1,0,1)),f-vec3(1,0,1)),u.x),
                   mix(dot(hash3(i+vec3(0,1,1)),f-vec3(0,1,1)),dot(hash3(i+vec3(1,1,1)),f-vec3(1,1,1)),u.x),u.y),u.z); }
  float fbm(vec3 p){ float v=0.0,a=0.5; for(int i=0;i<5;i++){ v+=a*noise(p); p*=2.02; a*=0.5; } return v; }
`

/**
 * Gezegen (hub) yüzeyi — prosedürel gaz-devi shader'ı: fbm kuşakları, fırtına
 * lekeleri, gündüz/gece terminatörü, speküler + fresnel kenar ışığı.
 * @param {{colA:object, colB:object, light:object, seed:number}} p (Color/Vector3)
 */
export function makePlanetMaterial({ colA, colB, light, seed }) {
  return new ShaderMaterial({
    uniforms: {
      uColA: { value: colA }, uColB: { value: colB }, uLight: { value: light },
      uTime: { value: 0 }, uSeed: { value: seed }, uDim: { value: 1 },
    },
    vertexShader: `varying vec3 vN,vV,vP; void main(){ vN=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.0); vV=normalize(-mv.xyz); vP=normalize(position); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 uColA,uColB,uLight; uniform float uTime,uSeed,uDim; varying vec3 vN,vV,vP;
      ${NOISE_GLSL}
      float fbm6(vec3 p){ float v=0.0,a=0.55; for(int i=0;i<6;i++){ v+=a*noise(p); p=p*2.04+vec3(1.7,4.2,2.3); a*=0.5; } return v; }
      void main(){
        vec3 Nn=normalize(vN); vec3 L=normalize(uLight); vec3 sp=vP;
        float t=uTime*0.035 + uSeed;
        vec3 q=vec3(fbm6(sp*2.2+vec3(0.0,t,0.0)), fbm6(sp*2.2+vec3(5.2,1.3,t)), fbm6(sp*2.2+vec3(1.7,9.2,0.0)));
        float warp=fbm6(sp*2.7 + q*1.7 + vec3(0.0,t*1.2,0.0));
        float belts=sin(sp.y*9.0 + warp*6.5 + uSeed*3.0)*0.5+0.5;
        float detail=fbm6(sp*5.6 + q*2.2)*0.5+0.5;
        float mixv=clamp(belts*0.62 + warp*0.5 + detail*0.16, 0.0, 1.0);
        vec3 base=mix(uColA, uColB, mixv);
        vec3 hi=mix(uColB, vec3(1.0,0.97,1.0), 0.42);
        base=mix(base, hi, smoothstep(0.60,0.93,belts)*0.55);
        float storm=smoothstep(0.80,0.97,fbm6(sp*3.0+vec3(2.0,4.0,1.0)));
        base=mix(base, uColA*1.25, storm*0.45);
        float diff=dot(Nn,L);
        float term=smoothstep(-0.28,0.52,diff);
        vec3 night=base*0.05;
        vec3 lit=base*(0.12 + 1.05*term);
        vec3 col=mix(night, lit, term);
        vec3 H=normalize(L+vV); float spec=pow(max(dot(Nn,H),0.0),64.0)*term;
        col+=vec3(0.9,0.95,1.0)*spec*0.45;
        float fres=pow(1.0-max(dot(Nn,vV),0.0),3.4);
        col+=mix(uColB,vec3(0.86,0.78,1.0),0.5)*fres*0.65*(0.3+0.7*term);
        col*=uDim;
        gl_FragColor=vec4(col,1.0);
      }`,
  })
}

/** Atmosfer kabuğu — gezegenin biraz büyüğü, BackSide fresnel hâlesi. */
export function makeAtmosphereMaterial({ col, light }) {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, side: BackSide,
    uniforms: { uCol: { value: col }, uLight: { value: light }, uDim: { value: 1 } },
    vertexShader: `varying vec3 vN,vV,vW; void main(){ vN=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.0); vV=normalize(-mv.xyz); vW=normalize(position); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 uCol,uLight; uniform float uDim; varying vec3 vN,vV,vW;
      void main(){ vec3 Nn=normalize(vN);
        float fres=pow(1.0-max(dot(Nn,vV),0.0),2.7);
        float lit=0.4+0.6*smoothstep(-0.35,0.65,dot(normalize(vW),normalize(uLight)));
        float a=fres*lit; if(a<0.003)discard;
        gl_FragColor=vec4(uCol*(0.65+lit*0.7), a*0.85*uDim); }`,
  })
}

/** Uydu (kampanya) noktaları — per-vertex renk/boyut/dim, yumuşak çekirdek+hâle. */
export function makeSatelliteMaterial(pixelRatio) {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending,
    uniforms: { uPR: { value: pixelRatio }, uTime: { value: 0 } },
    vertexShader: `uniform float uPR,uTime; attribute vec3 aColor; attribute float aSize,aDim; varying vec3 vColor; varying float vDim;
      void main(){ vColor=aColor; vDim=aDim; vec4 mv=modelViewMatrix*vec4(position,1.0);
        float tw=0.86+0.14*sin(uTime*3.0+aSize*9.0);
        gl_PointSize=aSize*uPR*tw*(330.0/-mv.z); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying vec3 vColor; varying float vDim; void main(){ vec2 c=gl_PointCoord-0.5; float d=length(c);
      float core=pow(smoothstep(0.5,0.0,d),1.5); float halo=smoothstep(0.5,0.05,d)*0.4; float a=(core+halo)*vDim; if(a<0.004)discard;
      gl_FragColor=vec4(vColor*(1.1+core*0.6),a); }`,
  })
}

/** Bağlantı çizgileri (hub→uydu) — alt-bölünmüş, boyunca akan ışık darbesi. */
export function makeLineMaterial() {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `attribute vec3 aColor; attribute float aParam,aSeed,aDim; uniform float uTime; varying vec3 vColor; varying float vGlow,vDim;
      void main(){ vDim=aDim; float base=0.18+aParam*0.12;
        float fl=fract(aParam - uTime*0.32 + aSeed*7.0);
        float bump=exp(-pow((fl-0.5)*5.0,2.0));
        vGlow=base+bump*1.2; vColor=aColor;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `varying vec3 vColor; varying float vGlow,vDim; void main(){ gl_FragColor=vec4(vColor*vGlow*1.4, clamp(vGlow,0.0,1.0)*0.55*vDim); }`,
  })
}

/** Sosyal nabız ping halkası — billboard düzlem, genişleyip sönen annulus. */
export function makeRingMaterial(col) {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending,
    uniforms: { uCol: { value: col }, uProg: { value: 0 }, uDim: { value: 1 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `varying vec2 vUv; uniform vec3 uCol; uniform float uProg,uDim; void main(){ float d=length(vUv-0.5)*2.0; float ringR=(1.0+1.9*uProg)/2.95; float w=0.018; float ring=smoothstep(w,0.0,abs(d-ringR)); float fade=pow(1.0-uProg,1.7); float a=ring*fade*uDim; if(a<0.003)discard; gl_FragColor=vec4(uCol,a*0.34); }`,
  })
}

/** Arka plan yıldız alanı — derinlik için ışıldayan noktalar. */
export function makeBgStarMaterial(pixelRatio) {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { uPR: { value: pixelRatio }, uTime: { value: 0 } },
    vertexShader: `uniform float uPR,uTime; attribute vec3 aColor; attribute float aSize; varying vec3 vC; varying float vT; void main(){ vC=aColor; vT=0.6+0.4*sin(uTime*1.6+aSize*12.0); vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=aSize*uPR*(360.0/-mv.z); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying vec3 vC; varying float vT; void main(){ float d=length(gl_PointCoord-0.5); float a=pow(smoothstep(0.5,0.0,d),1.6); if(a<0.004)discard; gl_FragColor=vec4(vC*(0.7+vT*0.6),a*vT); }`,
  })
}

/** Yumuşak hacimsel sis düzlemi — kümenin arkasında mor/teal derinlik. */
export function makeHazeMaterial() {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `varying vec2 vUv; uniform float uTime; ${NOISE_GLSL}
      void main(){ vec2 p=(vUv-0.5)*vec2(2.2,1.7);
        float n=fbm(vec3(p*1.5, uTime*0.012))*0.5+0.5; n=pow(n,2.0);
        float r=length(p); float vig=smoothstep(1.15,0.15,r);
        vec3 violet=vec3(0.26,0.13,0.46), teal=vec3(0.07,0.26,0.34);
        vec3 c=mix(violet,teal, fbm(vec3(p*0.85+9.0,uTime*0.01))*0.5+0.5);
        gl_FragColor=vec4(c*n*vig*0.5, n*vig*0.34); }`,
  })
}
