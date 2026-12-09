// Loads the owner's yeti generator unmodified and asks it only for a bare yeti (body, face, horns, fur).
// Everything the yetis wear in this game is built in garments.cjs.
const THREE = require('three');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const read = (f) => fs.readFileSync(path.join(__dirname, 'source', f), 'utf8');
const ctx = { THREE, console, Math };
ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(`${read('math.js')}${read('yeti.js')}\n;globalThis.X={Humanoid,YETI_SKINS,BONES,BONE_PARENT}`, ctx);
const X = ctx.X;

const plain = Object.assign({}, X.Humanoid.randomLook(() => 0.5, 'player'), {
  outfit: 'bare', bareFeet: true, chain: false, headband: false, protagonist: false, cap: false, shades: false,
  ninjaBand: false, halo: false, badge: false, blazer: false, visor: false, bodyType: 'slim', build: 0.94, height: 0.97,
});
const bare = (fur, skin) => Object.assign({}, plain, { fur, skin: X.YETI_SKINS[skin] });

const LOOKS = {
  lofi: { body: bare(0xf6f9fc, 0), wear: 'none' },
  flurry: { body: bare(0xf6f9fc, 0), wear: 'vest' },
  biscuit: { body: bare(0x2f9e6a, 1), wear: 'mechanic' },
  mogul: { body: bare(0x2b3f66, 0), wear: 'parka' },
  gondola: { body: bare(0xd9742a, 3), wear: 'trapper' },
  slush: { body: bare(0x8f63d8, 4), wear: 'poncho' },
  puck: { body: bare(0xe86a9e, 2), wear: 'hockey' },
  drift: { body: bare(0x3478d4, 0), wear: 'boarder' },
};
module.exports = { THREE, X, LOOKS };
