import * as THREE from 'three';

/** 0..1 값 노이즈 n2. 앞에 h2(vec2) 가 있어야 한다 */
export const N2 = /* glsl */`
  float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }`;
export const NOISE = /* glsl */`
  float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }${N2}`;

/** 셰이더가 색에 투명도를 미리 곱해 내보내는 재질. 불빛은 더하고 연기와 유리는 덮는 일을 한 번에 한다 */
export const PREMULTIPLIED = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
