import * as THREE from 'three';
import { smooth } from './util.js';

export const lathe = (pts, seg = 64) => new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(...p)), seg);

export function scatter(geo, mat, list, order = 'XYZ') {
  const m = new THREE.InstancedMesh(geo, mat, list.length), o = new THREE.Object3D(); o.rotation.order = order;
  list.forEach((t, i) => {
    o.position.set(...t.p); o.rotation.set(...(t.r || [0, 0, 0]));
    Array.isArray(t.s) ? o.scale.set(...t.s) : o.scale.setScalar(t.s);
    o.updateMatrix(); m.setMatrixAt(i, o.matrix);
    if (t.c) m.setColorAt(i, new THREE.Color(t.c));
  });
  m.castShadow = m.receiveShadow = true;
  return m;
}

/** 단면을 돌려 만든 도자기 그릇 */
export const dish = (pts, china, seg = 80) => { const m = new THREE.Mesh(lathe(pts, seg), china); m.castShadow = m.receiveShadow = true; return m; };

/** 가로 V 칸, 세로 U 칸으로 훑은 점들을 면으로 잇는다 */
export function grid(U, V, pos, { col, uv } = {}) {
  const g = new THREE.BufferGeometry(), idx = [];
  for (let i = 0; i < U; i++) for (let j = 0; j < V; j++) { const a = i * (V + 1) + j, b = a + V + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (col) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** 잎의 재질. 색은 scatter 의 c 로 준다 */
export const herb = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, side: THREE.DoubleSide });
/** 가장자리가 구불거리는 잎 한 장 */
export function leafGeometry() {
  const W = 8, L = 16, g = new THREE.PlaneGeometry(1, 1, W, L), p = g.attributes.position, col = [];
  const a = new THREE.Color(), rib = new THREE.Color('#dbe8b0'), edge = new THREE.Color('#ffffff');
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) * 2, v = p.getY(i) + 0.5;
    const w = Math.pow(Math.sin(Math.PI * Math.min(0.98, v * 0.86 + 0.1)), 0.7) * (0.4 + 0.025 * Math.sin(v * 19));
    const e = Math.abs(u);
    p.setXYZ(i, u * w, v - 0.5, 0.2 * u * u + 0.3 * (v - 0.4) * (v - 0.4) + e * e * 0.06 * Math.sin(v * 15 + u * 2));
    a.copy(rib).lerp(edge, smooth(0.0, 0.32, e) * 0.95 + 0.05);
    col.push(a.r, a.g, a.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
