// 几何拼装工具：按材质键收集并合并为少量 Mesh / InstancedMesh（沿用旧原型已验证的合批思路）
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp, lerp, smoothstep, rng } from '../core/math.js';

export { clamp, lerp, smoothstep, rng };

export function box(w, h, d, x = 0, y = 0, z = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return g;
}

// 按世界尺寸缩放 Box 的 UV（面序：+x,-x,+y,-y,+z,-z）
export function boxUV(g, w, h, d, pu, pv = pu) {
  const uv = g.attributes.uv;
  const set = (i0, su, sv) => {
    for (let i = i0; i < i0 + 4; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  };
  set(0, d / pu, h / pv); set(4, d / pu, h / pv);
  set(8, w / pu, d / pu); set(12, w / pu, d / pu);
  set(16, w / pu, h / pv); set(20, w / pu, h / pv);
  return g;
}

export function cyl(r, h, x = 0, y = 0, z = 0, seg = 12, rTop = r) {
  const g = new THREE.CylinderGeometry(rTop, r, h, seg);
  g.translate(x, y, z);
  return g;
}

export function mat4(x, y, z, ry = 0, sx = 1, sy = sx, sz = sx) {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)),
    new THREE.Vector3(sx, sy, sz)
  );
}

// 沿任意方向拉伸的方块（起点 p0，终点 p1，截面 w×h）
export function beam(p0, p1, w, h) {
  const dir = new THREE.Vector3().subVectors(p1, p0);
  const len = dir.length();
  const g = new THREE.BoxGeometry(w, h, len);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.normalize());
  g.applyQuaternion(q);
  const mid = new THREE.Vector3().addVectors(p0, p1).multiplyScalar(0.5);
  g.translate(mid.x, mid.y, mid.z);
  return g;
}

export class Builder {
  constructor() {
    this.parts = {};
    this.insts = {};
    this.stack = [new THREE.Matrix4()];
  }
  get m() { return this.stack[this.stack.length - 1]; }
  push(m) { this.stack.push(this.m.clone().multiply(m)); return this; }
  pop() { this.stack.pop(); return this; }
  add(key, geo) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) {
      if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    }
    g.applyMatrix4(this.m);
    const rec = (this.parts[key] ||= { key, items: [] });
    rec.items.push(g);
    return this;
  }
  inst(key, proto, matrix, color) {
    const mm = this.m.clone().multiply(matrix);
    const groupKey = `${key}|${proto.uuid}`;
    const rec = (this.insts[groupKey] ||= { key, proto, mats: [], colors: [] });
    rec.mats.push(mm);
    rec.colors.push(color || null);
    return this;
  }
  build(mats, { cast = true } = {}) {
    const group = new THREE.Group();
    let tris = 0;
    for (const k in this.parts) {
      const rec = this.parts[k];
      if (!mats[rec.key]) { console.warn('缺少材质', rec.key); continue; }
      const geo = mergeGeometries(rec.items, false);
      geo.computeBoundingSphere();
      geo.computeBoundingBox();
      tris += geo.attributes.position.count / 3;
      const mesh = new THREE.Mesh(geo, mats[rec.key]);
      mesh.matrixAutoUpdate = false;
      if (cast) mesh.layers.enable(1);
      group.add(mesh);
    }
    for (const k in this.insts) {
      const rec = this.insts[k];
      if (!mats[rec.key]) { console.warn('缺少材质', rec.key); continue; }
      const im = new THREE.InstancedMesh(rec.proto, mats[rec.key], rec.mats.length);
      for (let i = 0; i < rec.mats.length; i++) {
        im.setMatrixAt(i, rec.mats[i]);
        if (rec.colors[i]) im.setColorAt(i, rec.colors[i]);
      }
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.matrixAutoUpdate = false;
      im.computeBoundingSphere();
      if (cast) im.layers.enable(1);
      tris += (rec.proto.index ? rec.proto.index.count : rec.proto.attributes.position.count) / 3 * rec.mats.length;
      group.add(im);
    }
    group.updateMatrixWorld(true);
    group.userData.tris = tris;
    return group;
  }
}
