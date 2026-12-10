import * as THREE from 'three';
import { Builder } from '../src/util.js';
import { buildWorld } from '../src/world.js';
import { buildRoute } from '../src/route.js';

const counts = {};
const tri = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
const add0 = Builder.prototype.add;
Builder.prototype.add = function (key, geo) {
  counts[key+" merged"] = (counts[key+" merged"] || 0) + tri(geo);
  return add0.call(this, key, geo);
};
const inst0 = Builder.prototype.inst;
Builder.prototype.inst = function (key, proto, matrix, color) {
  counts[key+" inst"] = (counts[key+" inst"] || 0) + tri(proto);
  return inst0.call(this, key, proto, matrix, color);
};
const mat = new THREE.MeshBasicMaterial();
const mats = new Proxy({}, { get: () => mat });
buildWorld(mats);
buildRoute(mats);
console.log(Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}: ${Math.round(v)}`).join('\n'));
console.log('total:', Math.round(Object.values(counts).reduce((a, b) => a + b, 0)));
