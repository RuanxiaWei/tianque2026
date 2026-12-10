// 自建两级阴影：近级（跟随玩家，0.16 m/纹素，栏杆/廊柱/人物）+ 远级（巨构光楔，1.3 m/纹素）
// 云海不投影，但会采样远级阴影，从而被巨柱与丹崖的斜影切开。
import * as THREE from 'three';
import { U } from './glsl.js';
import { depthMat } from './painterly.js';

const NEAR_SIZE = 2048;
const FAR_SIZE = 4096;
const NEAR_HALF = 170;
const FAR_HALF = 2700;
export const SHADOW_LAYER = 1;

function makeTarget(size) {
  const depth = new THREE.DepthTexture(size, size);
  depth.minFilter = THREE.NearestFilter;
  depth.magFilter = THREE.NearestFilter;
  const rt = new THREE.WebGLRenderTarget(size, size, {
    format: THREE.RedFormat, type: THREE.UnsignedByteType,
    depthBuffer: true, depthTexture: depth, stencilBuffer: false,
    generateMipmaps: false,
  });
  return rt;
}

export class SunShadow {
  constructor() {
    this.near = makeTarget(NEAR_SIZE);
    this.far = makeTarget(FAR_SIZE);
    this.camNear = new THREE.OrthographicCamera(-NEAR_HALF, NEAR_HALF, NEAR_HALF, -NEAR_HALF, 1, 4000);
    this.camFar = new THREE.OrthographicCamera(-FAR_HALF, FAR_HALF, FAR_HALF, -FAR_HALF, 1, 24000);
    this.camNear.layers.set(SHADOW_LAYER);
    this.camFar.layers.set(SHADOW_LAYER);
    this.mat = depthMat();
    this.bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    this.farCenter = new THREE.Vector3(1e9, 0, 0);
    this.farDir = new THREE.Vector3();
    this.farDirty = true;
    this.frame = 0;
    U.uShadowNear.value = this.near.depthTexture;
    U.uShadowFar.value = this.far.depthTexture;
    U.uShadowParams.value.set(1 / NEAR_SIZE, 1 / FAR_SIZE, 0.0004, 2.2);
  }

  _place(cam, center, dir, back) {
    cam.position.copy(center).addScaledVector(dir, back);
    cam.up.set(0, 1, 0);
    if (Math.abs(dir.y) > 0.99) cam.up.set(0, 0, 1);
    cam.lookAt(center);
    cam.updateMatrixWorld(true);
    cam.updateProjectionMatrix();
  }

  update(renderer, scene, focus, dir) {
    this.frame++;
    const r = renderer;
    const prevTarget = r.getRenderTarget();
    const prevOverride = scene.overrideMaterial;
    const prevAuto = scene.matrixWorldAutoUpdate;
    scene.overrideMaterial = this.mat;
    scene.matrixWorldAutoUpdate = false;

    // 近级：每帧
    this._place(this.camNear, focus, dir, 1800);
    r.setRenderTarget(this.near);
    r.clear(true, true, false);
    r.render(scene, this.camNear);
    U.uShadowNearMat.value.copy(this.bias).multiply(this.camNear.projectionMatrix).multiply(this.camNear.matrixWorldInverse);

    // 远级：中心移动超过 600 m 或光向变化超过阈值才重绘
    const moved = this.farCenter.distanceTo(focus) > 600;
    const turned = this.farDir.angleTo(dir) > 0.004;
    if (moved || turned || this.farDirty) {
      if (moved) this.farCenter.copy(focus);
      this.farDir.copy(dir);
      this.farDirty = false;
      this._place(this.camFar, this.farCenter, dir, 12000);
      r.setRenderTarget(this.far);
      r.clear(true, true, false);
      r.render(scene, this.camFar);
      U.uShadowFarMat.value.copy(this.bias).multiply(this.camFar.projectionMatrix).multiply(this.camFar.matrixWorldInverse);
    }

    scene.overrideMaterial = prevOverride;
    scene.matrixWorldAutoUpdate = prevAuto;
    r.setRenderTarget(prevTarget);
  }
}
