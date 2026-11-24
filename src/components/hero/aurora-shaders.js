/* ============================================================
   Hero "Pulse Nebula" — GLSL kaynakları (yıldız + nabız katmanı).
   ============================================================ */

// ─── Yıldız shader'ı: perspektif boyut + derinlik düşüşü + nabız dalgası ───
export const STAR_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uSize;
  uniform float uPulse;        // 0..1 nabız zarfı
  attribute float aScale;
  attribute float aPhase;
  attribute float aRadius;     // normalize yarıçap (0..1) — dalga gecikmesi için
  attribute vec3 aColor;
  varying vec3 vColor;
  varying float vFog;
  varying float vBeat;
  void main() {
    vColor = aColor;
    vec3 pos = position;
    // Parçacık başına yumuşak yörünge salınımı (canlılık)
    float drift = uTime * 0.32 + aPhase;
    pos.x += sin(drift) * 1.3;
    pos.y += cos(drift * 0.8) * 1.3;
    pos.z += sin(drift * 0.6) * 1.3;

    // Nabız dalgası: merkezden dışa yarıçapa göre gecikmeli geçen halka
    float wave = sin((uPulse * 6.2831853) - aRadius * 5.0);
    float beat = smoothstep(0.55, 1.0, wave);  // keskin tepe → "atış" hissi
    vBeat = beat;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    // Perspektif boyut: yakın = büyük, uzak = küçük; nabızda hafif şişme
    float size = uSize * aScale * (1.0 + beat * 0.35);
    gl_PointSize = size * uPixelRatio * (140.0 / -mvPosition.z);

    // Derinlik sisi: uzaktaki yıldızlar sönümlenir (3D derinlik okunur)
    vFog = smoothstep(-280.0, -40.0, mvPosition.z);
  }
`

// Sıkı parlak çekirdek (disk) + küçük yumuşak hâle → ayrık YILDIZ, wash değil.
export const STAR_FRAG = /* glsl */ `
  precision highp float;
  uniform float uIntensity;
  varying vec3 vColor;
  varying float vFog;
  varying float vBeat;
  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;
    // İki bölgeli düşüş: sıkı parlak disk (0..0.16) + ince hâle (0.16..0.5)
    float core = 1.0 - smoothstep(0.0, 0.16, d);
    float halo = (1.0 - smoothstep(0.16, 0.5, d)) * 0.32;
    float shape = core + halo;
    float bright = 1.0 + vBeat * 1.1;          // nabızda parla
    float alpha = shape * vFog * uIntensity * bright;
    vec3 col = vColor * (0.75 + core * 0.9) * bright;
    gl_FragColor = vec4(col, alpha);
  }
`

// ─── Nabız shader'ı: yörüngede dönen, akış-çizgili (comet) parçacıklar ───
export const PULSE_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uSize;
  uniform float uPulse;
  attribute float aScale;
  attribute float aRadius;     // yörünge yarıçapı (dünya birimi)
  attribute float aSpeed;      // yörünge hızı (işaretli → iki yön)
  attribute float aPhase;      // başlangıç açısı
  attribute float aZ;          // disk içi z konumu
  attribute float aNorm;       // normalize yarıçap (0..1) dalga için
  attribute vec3 aColor;
  varying vec3 vColor;
  varying float vFog;
  varying float vBeat;
  void main() {
    vColor = aColor;
    // Yavaş yörünge — sinyal akışı
    float ang = aPhase + uTime * aSpeed;
    vec3 pos = vec3(cos(ang) * aRadius, sin(ang) * aRadius, aZ);

    float wave = sin((uPulse * 6.2831853) - aNorm * 5.0);
    float beat = smoothstep(0.5, 1.0, wave);
    vBeat = beat;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    float size = uSize * aScale * (1.0 + beat * 0.5);
    gl_PointSize = size * uPixelRatio * (150.0 / -mvPosition.z);
    vFog = smoothstep(-280.0, -40.0, mvPosition.z);
  }
`

// Nabız parçacığı: yıldızdan daha parlak ve daha geniş hâle (canlı sinyal).
export const PULSE_FRAG = /* glsl */ `
  precision highp float;
  uniform float uIntensity;
  varying vec3 vColor;
  varying float vFog;
  varying float vBeat;
  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;
    float core = 1.0 - smoothstep(0.0, 0.12, d);
    float halo = (1.0 - smoothstep(0.12, 0.5, d)) * 0.5;
    float shape = core + halo;
    float bright = 1.15 + vBeat * 1.4;
    float alpha = shape * vFog * uIntensity * bright;
    vec3 col = vColor * (0.85 + core * 0.7) * bright;
    gl_FragColor = vec4(col, alpha);
  }
`
