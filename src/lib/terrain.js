import * as THREE from 'three';

const CELL = 0.1, X = 9, Z = 7, NX = (2 * X) / CELL, NZ = (2 * Z) / CELL;

/** 상자처럼 꼭짓점이 모서리에만 있는 모양은 속까지 촘촘히 채운다 */
function points(geo) {
  const p = geo.attributes.position;
  if (p.count > 24) return p;
  geo.computeBoundingBox();
  const { min, max } = geo.boundingBox, n = ['x', 'y', 'z'].map((k) => Math.max(1, Math.ceil((max[k] - min[k]) / CELL))), out = [];
  for (let i = 0; i <= n[0]; i++) for (let j = 0; j <= n[1]; j++) for (let k = 0; k <= n[2]; k++) out.push(min.x + ((max.x - min.x) * i) / n[0], min.y + ((max.y - min.y) * j) / n[1], min.z + ((max.z - min.z) * k) / n[2]);
  return new THREE.Float32BufferAttribute(out, 3);
}

/** 식탁에 놓인 것들의 높이 지도. 손에 든 성냥과 초가 음식을 뚫고 지나가지 않게 하는 데 쓴다 */
export class Terrain {
  constructor() { this.h = new Float32Array(NX * NZ); }

  /** 물건의 꼭짓점을 격자에 찍는다. 빈칸이 남지 않도록 둘레 한 칸까지 같은 높이로 본다 */
  add(object) {
    object.updateMatrixWorld(true);
    const v = new THREE.Vector3(), m = new THREE.Matrix4();
    object.traverse((o) => {
      if (!o.isMesh) return;
      const p = points(o.geometry), n = o.isInstancedMesh ? o.count : 1, step = p.count > 600 && o.geometry.attributes.position === p ? 3 : 1;
      for (let k = 0; k < n; k++) {
        if (o.isInstancedMesh) { o.getMatrixAt(k, m); m.premultiply(o.matrixWorld); } else m.copy(o.matrixWorld);
        for (let i = 0; i < p.count; i += step) {
          v.fromBufferAttribute(p, i).applyMatrix4(m);
          const x = Math.floor((v.x + X) / CELL), z = Math.floor((v.z + Z) / CELL);
          for (let a = Math.max(0, x - 1); a <= Math.min(NX - 1, x + 1); a++) for (let b = Math.max(0, z - 1); b <= Math.min(NZ - 1, z + 1); b++) { const c = b * NX + a; if (v.y > this.h[c]) this.h[c] = v.y; }
        }
      }
    });
  }

  at(x, z) {
    const a = Math.floor((x + X) / CELL), b = Math.floor((z + Z) / CELL);
    return a < 0 || b < 0 || a >= NX || b >= NZ ? 0 : this.h[b * NX + a];
  }
}
