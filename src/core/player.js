// 纯步行控制器：1.45 m/s 常速 / Shift 2.8 m/s，平滑走廊约束，无任何游戏化 UI
import { clamp, lerp, smoothstep } from './math.js';
import { sampleRoute, projectToRoute, halfWidth, ROUTE_S_MIN, ROUTE_S_MAX, ROUTE_LENGTH } from './route.js';

export const WALK_SPEED = 1.45;   // m/s，约 5.2 km/h
export const BRISK_SPEED = 2.8;   // m/s，Shift 轻快行进
export const EYE_HEIGHT = 1.68;

export class Player {
  constructor(camera, dom) {
    this.camera = camera;
    this.dom = dom;
    this.s = 0;            // 里程
    this.lat = 0;          // 横向偏移（左为正）
    this.x = 0; this.z = 0; this.y = 48;
    this.yaw = 0;          // 朝向：0 = 正北（-Z），顺时针为正
    this.pitch = 0;
    this.speed = 0;        // 当前速率（平滑）
    this.bob = 0;          // 步伐相位
    this.walked = 0;       // 累计步行距离
    this.keys = new Set();
    this.locked = false;
    this.dragging = false;
    this.enabled = true;
    this._tmp = {};
    this._bind();
    this.jump(0);
  }

  _bind() {
    const dom = this.dom;
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());

    dom.addEventListener('click', () => {
      if (!this.locked && dom.requestPointerLock) {
        const p = dom.requestPointerLock();
        if (p && p.catch) p.catch(() => {});
      }
    });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === dom;
    });
    document.addEventListener('mousemove', (e) => {
      if (!this.enabled) return;
      if (this.locked) {
        this.yaw += e.movementX * 0.0021;
        this.pitch = clamp(this.pitch - e.movementY * 0.0021, -1.45, 1.45);
      } else if (this.dragging) {
        this.yaw += e.movementX * 0.0035;
        this.pitch = clamp(this.pitch - e.movementY * 0.0035, -1.45, 1.45);
      }
    });
    dom.addEventListener('mousedown', () => { this.dragging = true; });
    window.addEventListener('mouseup', () => { this.dragging = false; });
  }

  // 跳到指定里程（开发期验收用）
  jump(s, { yawOffset = 0, pitch = 0, lat = 0 } = {}) {
    this.s = clamp(s, ROUTE_S_MIN, ROUTE_S_MAX);
    const p = sampleRoute(this.s, this._tmp);
    this.lat = clamp(lat, -(halfWidth(this.s) - 0.05), halfWidth(this.s) - 0.05);
    this.x = p.x + p.nx * this.lat;
    this.z = p.z + p.nz * this.lat;
    this.y = p.y;
    this.yaw = Math.atan2(p.tx, -p.tz) + yawOffset;
    this.pitch = pitch;
    this.speed = 0;
    this._apply(0);
  }

  update(dt) {
    if (!this.enabled) { this._apply(0); return; }
    const k = this.keys;
    let fwd = 0, strafe = 0, turn = 0;
    if (k.has('KeyW') || k.has('ArrowUp')) fwd += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) fwd -= 1;
    if (k.has('KeyD')) strafe += 1;
    if (k.has('KeyA')) strafe -= 1;
    if (k.has('ArrowLeft')) turn -= 1;
    if (k.has('ArrowRight')) turn += 1;
    if (turn) this.yaw += turn * 1.1 * dt;

    const brisk = k.has('ShiftLeft') || k.has('ShiftRight');
    const target = (fwd || strafe) ? (brisk ? BRISK_SPEED : WALK_SPEED) : 0;
    // 起步/收步缓动，避免机械感
    this.speed = lerp(this.speed, target, 1 - Math.exp(-dt * 4.5));

    if (this.speed > 1e-3) {
      const len = Math.hypot(fwd, strafe) || 1;
      const fx = Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      const rx = Math.cos(this.yaw), rz = Math.sin(this.yaw);
      const vx = (fx * fwd + rx * strafe) / len, vz = (fz * fwd + rz * strafe) / len;
      const step = this.speed * dt;
      let nx = this.x + vx * step, nz = this.z + vz * step;

      // 走廊约束：投影回路线，横向超出则平滑推回
      const pr = projectToRoute(nx, nz, this.s, this._tmp);
      const hw = halfWidth(pr.s) - 0.05;
      let lat = pr.lat;
      if (Math.abs(lat) > hw) {
        const over = Math.abs(lat) - hw;
        // 越界越深推回越快（软墙），但每帧位移受限，保证平滑
        const push = Math.min(over, Math.max(0.02, over * Math.min(1, dt * 9)));
        lat = Math.sign(lat) * (hw + over - push);
      }
      const sp = sampleRoute(pr.s, this._tmp);
      nx = sp.x + sp.nx * lat; nz = sp.z + sp.nz * lat;
      this.s = clamp(pr.s, ROUTE_S_MIN, ROUTE_S_MAX);
      this.lat = lat;
      const moved = Math.hypot(nx - this.x, nz - this.z);
      this.x = nx; this.z = nz;
      this.walked += moved;
      this.bob += moved * 3.1;
    }
    const sp = sampleRoute(this.s, this._tmp);
    // 高程随里程平滑跟随（上下台阶不跳变）
    this.y = lerp(this.y, sp.y, 1 - Math.exp(-dt * 12));
    this._apply(this.speed);
  }

  _apply(speed) {
    const cam = this.camera;
    const bobAmp = clamp(speed / WALK_SPEED, 0, 1.6) * 0.028;
    const bobY = Math.sin(this.bob) * bobAmp;
    // 凭栏探身：贴到栏杆边且低头时，身体前倾探出栏外。
    // 这样 45°~65° 的低头俯瞰里栏杆只占画面最底下一条，云海与云壑才是主角。
    const hw = halfWidth(this.s);
    const atWall = smoothstep(hw - 0.9, hw - 0.1, Math.abs(this.lat));
    const down = smoothstep(-0.38, -0.92, this.pitch);
    const lean = atWall * down * 0.58;
    let ox = 0, oz = 0;
    if (lean > 1e-4) {
      const sp = sampleRoute(this.s, this._tmp);
      const sgn = this.lat >= 0 ? 1 : -1;
      ox = sp.nx * sgn * lean; oz = sp.nz * sgn * lean;
    }
    cam.position.set(this.x + ox, this.y + EYE_HEIGHT + bobY + lean * 0.22, this.z + oz);
    cam.rotation.set(this.pitch, -this.yaw, 0, 'YXZ');
  }
}

export { ROUTE_LENGTH };
