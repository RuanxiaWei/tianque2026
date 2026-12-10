import * as THREE from 'three';
import { Builder } from '../src/util.js';
import { buildWorld } from '../src/world.js';
import { buildRoute } from '../src/route.js';
const protoStats = new Map();
const tri = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
const inst0 = Builder.prototype.inst;
Builder.prototype.inst = function (key, proto, matrix, color) {
  const name = key + '/' + (proto.type || 'geo') + '/' + Math.round(tri(proto));
  protoStats.set(name, (protoStats.get(name) || 0) + tri(proto));
  return inst0.call(this, key, proto, matrix, color);
};
const mat = new THREE.MeshBasicMaterial();
const mats = new Proxy({}, { get: () => mat });
buildWorld(mats); buildRoute(mats);
console.log([...protoStats.entries()].sort((a,b)=>b[1]-a[1]).map(([k,v])=>`${k}: ${Math.round(v)}`).join('\n'));
