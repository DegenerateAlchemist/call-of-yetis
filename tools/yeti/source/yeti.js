// Call of Yetis character generator: skeleton, sculpted yeti body, procedural rig and animation.
// Sections: palette -> Humanoid (materials, looks, create) -> YetiRig -> sidearm prop.
const blendTo = (p, q, k) => U.lerp(p, q, k);
const clampTo = (v, lo, hi) => U.clamp(v, lo, hi);
const easeRate = (k, dt) => U.damp(k, dt);
// ---- Call of Yetis body dimension table (metres at stature 1.0, bulk 1.0) ----
// Slightly broader across the shoulders and chest than the reference build so the
// silhouette reads as a stocky alpine bruiser.
const DIMS = {
  shoulderSpan: { femme: 0.224, slender: 0.246, classic: 0.267 },
  hipSpan: { femme: 0.117, slender: 0.105, classic: 0.121 },
  chestGirth: 1.03,
  armFlare: { elbow: 0.044, wrist: 0.068 },
  legFlare: { knee: 0.005, ankle: 0.008 },
  rise: {
    hips: 0.87, spine: 0.99, chest: 1.25, neck: 1.46, head: 1.63, shoulder: 1.4,
    elbow: 1.11, wrist: 0.83, hipJoint: 0.85, knee: 0.48, ankle: 0.11
  }
};
const RIG_LAYOUT = [["root", -1], ["hips", 0], ["spine", 1], ["chest", 2], ["neck", 3], ["head", 4], ["shoulderL", 3], ["elbowL", 6], ["wristL", 7], ["shoulderR", 3], ["elbowR", 9], ["wristR", 10], ["hipL", 1], ["kneeL", 12], ["ankleL", 13], ["hipR", 1], ["kneeR", 15], ["ankleR", 16]];
const BONES = RIG_LAYOUT.map(entry => entry[0]);
const BONE_PARENT = RIG_LAYOUT.map(entry => entry[1]);
const SLOT_COAT = 0;
const SLOT_HIDE = 1;
const SLOT_CLOTH = 2;
const SLOT_GLOSS = 3;
const SLOT_METAL = 4;
const COAT_SHADES = [0xF6F9FC, 0xF6F9FC, 0xF2F6FB, 0xEDF4FA, 0x1D9B77, 0xD97B28, 0x9368DE, 0x3B82D6, 0x25385C, 0xE87AA8];
const YETI_SKINS = [{
  skin: 0x5A92CC,
  pale: 0xC4DCF2,
  dark: 0x38689C,
  horn: 0x4A80B8,
  iris: 0x38BDF8
}, {
  skin: 0x4FAE6A,
  pale: 0xC3E3C5,
  dark: 0x37783C,
  horn: 0x48914E,
  iris: 0x4ADE80
}, {
  skin: 0xE070A0,
  pale: 0xF9D2E2,
  dark: 0xB04876,
  horn: 0xC95889,
  iris: 0xF472B6
}, {
  skin: 0xE6AE45,
  pale: 0xF7E1B5,
  dark: 0xB37C1E,
  horn: 0xD4962A,
  iris: 0xFBBF24
}, {
  skin: 0x8470CE,
  pale: 0xD4CDF2,
  dark: 0x564699,
  horn: 0x6C5BB5,
  iris: 0xA78BFA
}];
const TRAIL_TOPS = [0xC8442F, 0x2F6F8F, 0xE2A93B, 0x3F7D5A, 0x7A4E8C, 0x23364D, 0xE8E2D2, 0xB5532A, 0x4A90A4];
const TRAIL_BOTTOMS = [0x24384F, 0x3A3F47, 0xB9A47A, 0x4B5A44, 0x5C3A32, 0x2D4C5E];
const Humanoid = {
  material: null,
  materialSet: null,
  inkMaterial: null,
  mat() {
    if (!this.material) {
      this.material = new THREE.MeshStandardMaterial({
        vertexColors: true,
        skinning: true,
        roughness: 0.92,
        metalness: 0.01
      });
    }
    return this.material;
  },
  materials() {
    if (!this.materialSet) {
      const coatMat = this.mat();
      const hideMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        skinning: true,
        roughness: 0.58,
        metalness: 0.04
      });
      const clothMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        skinning: true,
        roughness: 0.82,
        metalness: 0.03
      });
      const glossMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        skinning: true,
        roughness: 0.16,
        metalness: 0.12
      });
      const alloyMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        skinning: true,
        roughness: 0.2,
        metalness: 0.7
      });
      this.materialSet = [coatMat, hideMat, clothMat, glossMat, alloyMat];
    }
    return this.materialSet;
  },
  inkMat() {
    if (!this.inkMaterial) {
      this.inkMaterial = new THREE.MeshBasicMaterial({
        color: 0x101C2E,
        side: THREE.BackSide,
        skinning: true
      });
      this.inkMaterial.onBeforeCompile = shader => {
        shader.vertexShader = shader.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
           transformed += normal * 0.0088;`);
      };
    }
    return this.inkMaterial;
  },
  randomLook(randFn = Math.random, role = "civ") {
    const dice = randFn;
    const kind = role;
    const choose = pool => pool[Math.floor(dice() * pool.length)];
    const r = dice();
    const bodyType = r < 0.36 ? "female" : r < 0.72 ? "slim" : "classic";
    const femme = bodyType === "female";
    const slender = bodyType === "slim";
    const coat = choose(COAT_SHADES);
    const skinObj = femme && dice() < 0.45 ? YETI_SKINS[2] : choose(YETI_SKINS);
    const garb = femme ? choose(["skirt", "skirt", "jersey", "hoodie", "bare"]) : choose(["bare", "bare", "jersey", "hoodie", "varsity", "polo"]);
    const naked = garb === "bare";
    const spec = {
      bodyType,
      female: femme,
      outfit: garb,
      bareFeet: naked,
      fur: coat,
      skin: skinObj,
      shirt: femme ? choose([0xD95D7A, 0xE8845A, 0x6A5BA8, 0x3E9BB5, 0xEFE9DC, 0x4FA67F]) : choose(TRAIL_TOPS),
      pants: femme ? choose([0xEFE9DC, 0x2A3445, 0x4A3560]) : choose(TRAIL_BOTTOMS),
      shoeColor: femme ? 0xD95D7A : choose(TRAIL_TOPS),
      skirt: garb === "skirt",
      sleeveless: garb === "skirt" || garb === "jersey" || naked,
      shorts: garb === "polo" || garb === "jersey" && dice() < 0.7,
      halo: dice() < 0.16,
      fat: kind === "civ" && dice() < 0.18 ? 0.55 + dice() * 0.45 : 0,
      ninjaBand: dice() < 0.18,
      ninjaColor: choose([0xC8442F, 0x2F6F8F, 0xE2A93B, 0x23364D]),
      chain: (naked || garb === "hoodie" || garb === "jersey") && dice() < 0.35,
      headband: !femme && !naked && dice() < 0.32,
      visor: garb === "skirt" && dice() < 0.72,
      cap: !femme && !naked && dice() < 0.22,
      capColor: choose(TRAIL_BOTTOMS),
      shades: dice() < 0.26,
      blazer: false,
      badge: false,
      height: femme ? 0.93 + dice() * 0.06 : slender ? 0.98 + dice() * 0.07 : 0.99 + dice() * 0.08,
      build: femme ? 0.88 : slender ? 0.85 : 1.02
    };
    if (kind === "cop") {
      Object.assign(spec, {
        bodyType: "classic",
        female: false,
        outfit: "cop",
        bareFeet: false,
        fur: 0xF6F9FC,
        skin: YETI_SKINS[0],
        shirt: 0x2A4A3A,
        pants: 0x9C8A64,
        shoeColor: 0x1B2620,
        skirt: false,
        sleeveless: false,
        shorts: false,
        halo: false,
        ninjaBand: false,
        chain: false,
        headband: false,
        visor: false,
        cap: true,
        capColor: 0x2A4A3A,
        shades: true,
        blazer: true,
        badge: true,
        height: 1.03,
        build: 1
      });
    }
    if (kind === "player") {
      Object.assign(spec, {
        bodyType: "slim",
        female: false,
        outfit: "jersey",
        bareFeet: false,
        fur: 0xF8FBFF,
        skin: YETI_SKINS[0],
        shirt: 0xC8442F,
        pants: 0x24384F,
        shoeColor: 0xC8442F,
        skirt: false,
        sleeveless: true,
        shorts: true,
        halo: false,
        ninjaBand: false,
        chain: true,
        headband: true,
        visor: false,
        cap: false,
        shades: false,
        blazer: false,
        height: 1.03,
        build: 0.88,
        protagonist: true
      });
    }
    return spec;
  },
  create(spec) {
    const stature = spec.height || 1;
    const girth = clampTo(spec.fat || 0, 0, 1);
    const bulk = (spec.build || 1) * (1 + girth * 0.14);
    const femme = Boolean(spec.female || spec.bodyType === "female");
    const slender = spec.bodyType === "slim";
    const garb = spec.outfit || (spec.blazer ? "cop" : spec.skirt ? "skirt" : "polo");
    const naked = garb === "bare";
    const wearsJersey = garb === "jersey";
    const wearsHoodie = garb === "hoodie";
    const wearsVarsity = garb === "varsity";
    const ranger = garb === "cop" || Boolean(spec.blazer);
    const wearsPolo = garb === "polo" || !naked && !wearsJersey && !wearsHoodie && !wearsVarsity && !ranger && !spec.skirt;
    const toLinear = hexVal => new THREE.Color(hexVal).convertSRGBToLinear();
    const coat = toLinear(spec.fur || 0xF6F9FC);
    const coatLight = coat.clone().lerp(toLinear(0xFFFFFF), 0.25);
    const coatShade = coat.clone().multiplyScalar(0.84);
    const coatDeep = coat.clone().multiplyScalar(0.74);
    const skinCol = toLinear(spec.skin.skin);
    const skinPale = toLinear(spec.skin.pale);
    const skinDeep = toLinear(spec.skin.dark);
    const tuskCol = toLinear(spec.skin.horn);
    const tuskTip = tuskCol.clone().multiplyScalar(0.72);
    const irisCol = toLinear(spec.skin.iris || 0x38BDF8);
    const topCol = naked ? coat : toLinear(spec.shirt);
    const topDark = topCol.clone().multiplyScalar(0.76);
    const topLight = topCol.clone().lerp(toLinear(0xFFFFFF), 0.28);
    const legCol = naked ? coat : toLinear(spec.pants);
    const legDark = legCol.clone().multiplyScalar(0.74);
    const bootCol = toLinear(spec.shoeColor || spec.shirt);
    const bootDark = bootCol.clone().multiplyScalar(0.62);
    const snowWhite = toLinear(0xF8FAFC);
    const ivory = toLinear(0xEEF4FA);
    const clawCol = toLinear(0xDCE8F5);
    const inkCol = toLinear(0x0F172A);
    const soleCol = toLinear(0x1E2530);
    const hide = toLinear(0x271D18);
    const brass = toLinear(0xFACC15);
    const steel = toLinear(0xD6DEE8);
    const iceCyan = toLinear(0x7DD3FC);
    const aoCool = toLinear(0xB8D4E8);
    const snowCrown = toLinear(0xFFFFFF);
    const noseHi = skinPale.clone().lerp(snowCrown, 0.45);
    const buildKey = femme ? "femme" : slender ? "slender" : "classic";
    const shoulderHalf = DIMS.shoulderSpan[buildKey] * bulk;
    const hipHalf = DIMS.hipSpan[buildKey] * bulk;
    const mirrored = (name, x, y, z) => ({ [name + "L"]: [x, y, z], [name + "R"]: [-x, y, z] });
    const jointPos = {
      root: [0, 0, 0],
      hips: [0, DIMS.rise.hips, 0],
      spine: [0, DIMS.rise.spine, 0],
      chest: [0, DIMS.rise.chest, 0],
      neck: [0, DIMS.rise.neck, 0],
      head: [0, DIMS.rise.head, 0.015],
      ...mirrored("shoulder", shoulderHalf, DIMS.rise.shoulder, 0),
      ...mirrored("elbow", shoulderHalf + DIMS.armFlare.elbow, DIMS.rise.elbow, -0.01),
      ...mirrored("wrist", shoulderHalf + DIMS.armFlare.wrist, DIMS.rise.wrist, 0.01),
      ...mirrored("hip", hipHalf, DIMS.rise.hipJoint, 0),
      ...mirrored("knee", hipHalf + DIMS.legFlare.knee, DIMS.rise.knee, 0.01),
      ...mirrored("ankle", hipHalf + DIMS.legFlare.ankle, DIMS.rise.ankle, 0)
    };
    Object.keys(jointPos).forEach(jointKey => {
      const pt = jointPos[jointKey];
      jointPos[jointKey] = [pt[0], pt[1] * stature, pt[2] * stature];
    });
    const paunchAmount = y => girth > 0.01 ? girth * Math.exp(-Math.pow((y / stature - 1.02) / 0.24, 2)) : 0;
    const paunchFrontZ = (baseZ, y) => {
      const bn = paunchAmount(y);
      return baseZ * (1 + bn * 0.56) + bn * 0.085 * bulk;
    };
    const paunchBackZ = (baseBackDist, y) => {
      const bn = paunchAmount(y);
      return -(baseBackDist * (1 + bn * 0.56) - bn * 0.085 * bulk);
    };
    const paunchWidth = y => 1 + paunchAmount(y) * 0.34;
    const pieces = [];
    const boneIx = jointName => BONES.indexOf(jointName);
    const v3 = coords => new THREE.Vector3(coords[0], coords[1], coords[2]);
    const addPiece = (geo, matrix, color, bone, child = 0, transition = null, mat = SLOT_COAT, meta = null) => {
      pieces.push({
        geo,
        matrix,
        color,
        bone,
        child,
        transition,
        mat,
        meta
      });
    };
    const mkBlob = (ctr, sx, sy, sz, color, bone, ringSegs = 12, mat = SLOT_COAT, tiltX = 0, tiltY = 0, tiltZ = 0) => {
      const gwt = new THREE.SphereGeometry(1, ringSegs, Math.max(6, ringSegs >> 1));
      gwt.scale(sx, sy, sz);
      const mv = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(tiltX, tiltY, tiltZ)).setPosition(ctr[0], ctr[1], ctr[2]);
      addPiece(gwt, mv, color, boneIx(bone), 0, null, mat);
    };
    const mkSlab = (ctr, sx, sy, sz, color, bone, tiltX = 0, tiltY = 0, tiltZ = 0, mat = SLOT_CLOTH) => {
      const gwt = new THREE.BoxGeometry(sx, sy, sz);
      const mv = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(tiltX, tiltY, tiltZ)).setPosition(ctr[0], ctr[1], ctr[2]);
      addPiece(gwt, mv, color, boneIx(bone), 0, null, mat);
    };
    const mkSpike = (ctr, r, h, color, bone, tiltX = 0, tiltY = 0, tiltZ = 0, ringSegs = 6, mat = SLOT_COAT) => {
      const gwt = new THREE.ConeGeometry(r, h, ringSegs);
      const mv = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(tiltX, tiltY, tiltZ)).setPosition(ctr[0], ctr[1], ctr[2]);
      addPiece(gwt, mv, color, boneIx(bone), 0, null, mat);
    };
    const mkCord = (pts, r, color, bone, segs = 10, radSeg = 6, mat = SLOT_HIDE) => {
      const gwt = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(v3)), segs, r, radSeg, false);
      addPiece(gwt, new THREE.Matrix4(), color, boneIx(bone), 0, null, mat);
    };
    const mkFurLock = (ctr, radius, len, color, bone, tiltX = 0, tiltY = 0, tiltZ = 0, ringSegs = 5) => {
      const gwt = new THREE.ConeGeometry(radius, len, ringSegs);
      const mv = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(tiltX, tiltY, tiltZ)).setPosition(ctr[0], ctr[1], ctr[2]);
      addPiece(gwt, mv, color, boneIx(bone), 0, null, SLOT_COAT, {
        isTuft: true,
        tuftLen: len
      });
    };
    const ringSegs = spec.protagonist ? 22 : 16;
    const mkLoft = (rawProfile, color, joint, child = null, transition = null, n = ringSegs, pleatAmp = 0, mat = SLOT_CLOTH) => {
      const profile = rawProfile[0][0] <= rawProfile[rawProfile.length - 1][0] ? rawProfile : rawProfile.slice().reverse();
      const xyz = [];
      const ix = [];
      for (let i = 0; i < profile.length; i++) {
        let [y, tiltX, tiltZ, x = 0, z = 0] = profile[i];
        if (joint === "spine" || joint === "chest") tiltX *= DIMS.chestGirth;
        if (girth > 0.01 && (joint === "hips" || joint === "spine" || joint === "chest")) {
          const belly = girth * Math.exp(-Math.pow((y / stature - 1.02) / 0.24, 2));
          tiltX *= 1 + belly * 0.34;
          tiltZ *= 1 + belly * 0.56;
          z += belly * 0.085 * bulk;
        }
        const along = i / Math.max(1, profile.length - 1);
        const foldAmt = pleatAmp * (1 - along * 0.7);
        for (let j = 0; j < n; j++) {
          const amt = j * 2 * Math.PI / n;
          const ripple = foldAmt ? 1 + foldAmt * Math.cos(j * 12 * (Math.PI * 2 / n)) : 1;
          xyz.push(x + Math.sin(amt) * tiltX * ripple, y, z + Math.cos(amt) * tiltZ * ripple);
          if (i) {
            const l = i * n + j;
            const r = i * n + (j + 1) % n;
            ix.push(l - n, r - n, l, l, r - n, r);
          }
        }
      }
      const capRing = (rowIdx, flip) => {
        const [y,,, x = 0, z = 0] = profile[rowIdx];
        const ci = xyz.length / 3;
        xyz.push(x, y, z);
        for (let j = 0; j < n; j++) {
          const amt = rowIdx * n + j;
          const bn = rowIdx * n + (j + 1) % n;
          if (flip) ix.push(ci, bn, amt);else ix.push(ci, amt, bn);
        }
      };
      capRing(0, true);
      capRing(profile.length - 1, false);
      const loftGeo = new THREE.BufferGeometry();
      loftGeo.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3));
      loftGeo.setIndex(ix);
      loftGeo.computeVertexNormals();
      addPiece(loftGeo, new THREE.Matrix4(), color, boneIx(joint), child ? boneIx(child) : 0, transition, mat);
    };
    const torsoMat = naked ? SLOT_COAT : SLOT_CLOTH;
    const pantsMat = naked ? SLOT_COAT : SLOT_CLOTH;
    if (femme) {
      mkLoft([[stature * 0.74, bulk * 0.214, bulk * 0.156, 0, -0.006 * bulk], [stature * 0.84, bulk * 0.222, bulk * 0.162, 0, -0.006 * bulk], [stature * 0.95, bulk * 0.18, bulk * 0.13, 0, 0]], spec.skirt ? snowWhite : legCol, "hips", null, null, ringSegs, 0, pantsMat);
      mkLoft([[stature * 0.93, bulk * 0.178, bulk * 0.128, 0, 0], [stature * 1.04, bulk * 0.172, bulk * 0.124, 0, 0], [stature * 1.16, bulk * 0.204, bulk * 0.156, 0, bulk * 0.022], [stature * 1.26, bulk * 0.214, bulk * 0.16, 0, bulk * 0.02], [stature * 1.36, bulk * 0.218, bulk * 0.14, 0, bulk * 0.004], [stature * 1.44, bulk * 0.188, bulk * 0.124, 0, 0], [stature * 1.47, bulk * 0.132, bulk * 0.108, 0, 0]], topCol, "spine", "chest", [stature * 1.08, stature * 1.3], ringSegs, 0, torsoMat);
      if (!naked) {
        mkLoft([[stature * 0.905, bulk * 0.202, bulk * 0.148, 0, -0.002 * bulk], [stature * 0.948, bulk * 0.186, bulk * 0.136, 0, 0]], spec.skirt ? hide : topDark, "hips", null, null, 18, 0, SLOT_CLOTH);
        if (spec.skirt) {
          const bkZ = paunchFrontZ(bulk * 0.146, stature * 0.925);
          mkSlab([0, stature * 0.925, bkZ], bulk * 0.05, stature * 0.036, bulk * 0.016, brass, "hips", 0, 0, 0, SLOT_METAL);
          mkSlab([0, stature * 0.925, bkZ + bulk * 0.004], bulk * 0.024, stature * 0.018, bulk * 0.012, hide, "hips", 0, 0, 0, SLOT_CLOTH);
          const femNeck = new THREE.TorusGeometry(bulk * 0.126, bulk * 0.013, 7, 18);
          femNeck.rotateX(Math.PI / 2 + 0.14);
          addPiece(femNeck, new THREE.Matrix4().makeTranslation(0, stature * 1.45, bulk * 0.012), topLight, boneIx("chest"), 0, null, SLOT_CLOTH);
        }
      }
      if (spec.skirt) {
        mkLoft([[stature * 0.57, bulk * 0.278, bulk * 0.224, 0, -0.004 * bulk], [stature * 0.72, bulk * 0.244, bulk * 0.19, 0, -0.004 * bulk], [stature * 0.89, bulk * 0.204, bulk * 0.15, 0, -0.002 * bulk]], snowWhite, "hips", null, null, 28, 0.062, SLOT_CLOTH);
        mkLoft([[stature * 0.562, bulk * 0.283, bulk * 0.229, 0, -0.004 * bulk], [stature * 0.598, bulk * 0.274, bulk * 0.221, 0, -0.004 * bulk]], topCol, "hips", null, null, 28, 0.062, SLOT_CLOTH);
        mkLoft([[stature * 0.618, bulk * 0.268, bulk * 0.214, 0, -0.004 * bulk], [stature * 0.632, bulk * 0.265, bulk * 0.211, 0, -0.004 * bulk]], topDark, "hips", null, null, 28, 0.056, SLOT_CLOTH);
      }
    } else if (slender) {
      mkLoft([[stature * 0.73, bulk * 0.194, bulk * 0.138, 0, -0.004 * bulk], [stature * 0.85, bulk * 0.2, bulk * 0.14, 0, -0.004 * bulk], [stature * 0.98, bulk * 0.19, bulk * 0.132, 0, -0.002 * bulk]], legCol, "hips", null, null, ringSegs, 0, pantsMat);
      mkLoft([[stature * 0.94, bulk * 0.188, bulk * 0.132, 0, -0.002 * bulk], [stature * 1.06, bulk * 0.192, bulk * 0.132, 0, 0], [stature * 1.18, bulk * 0.214, bulk * 0.148, 0, bulk * 0.006], [stature * 1.3, bulk * 0.238, bulk * 0.156, 0, bulk * 0.01], [stature * 1.39, bulk * 0.244, bulk * 0.146, 0, bulk * 0.004], [stature * 1.45, bulk * 0.182, bulk * 0.122, 0, 0], [stature * 1.48, bulk * 0.132, bulk * 0.108, 0, 0]], topCol, "spine", "chest", [stature * 1.08, stature * 1.3], ringSegs, 0, torsoMat);
    } else {
      mkLoft([[stature * 0.74, bulk * 0.212, bulk * 0.162, 0, bulk * 0.01], [stature * 0.84, bulk * 0.23, bulk * 0.18, 0, bulk * 0.016], [stature * 0.98, bulk * 0.224, bulk * 0.182, 0, bulk * 0.026]], legCol, "hips", null, null, ringSegs, 0, pantsMat);
      mkLoft([[stature * 0.94, bulk * 0.23, bulk * 0.188, 0, bulk * 0.026], [stature * 1.05, bulk * 0.24, bulk * 0.198, 0, bulk * 0.036], [stature * 1.17, bulk * 0.244, bulk * 0.19, 0, bulk * 0.024], [stature * 1.29, bulk * 0.256, bulk * 0.18, 0, bulk * 0.012], [stature * 1.38, bulk * 0.268, bulk * 0.162, 0, bulk * 0.004], [stature * 1.44, bulk * 0.23, bulk * 0.138, 0, 0], [stature * 1.48, bulk * 0.148, bulk * 0.12, 0, 0]], topCol, "spine", "chest", [stature * 1.08, stature * 1.3], ringSegs, 0, torsoMat);
    }
    const bustDepth = (slender ? 0.156 : femme ? 0.164 : 0.18) * bulk;
    const backDepth = (slender ? 0.145 : femme ? 0.138 : 0.166) * bulk;
    const chestFrontZ = paunchFrontZ(bustDepth, stature * 1.26);
    const waistHalfX = (femme ? 0.196 : slender ? 0.194 : 0.23) * bulk;
    const waistHalfZ = (femme ? 0.14 : slender ? 0.138 : 0.186) * bulk;
    const ruffCount = naked ? 12 : 8;
    const ruffRadX = (femme ? 0.145 : slender ? 0.154 : 0.17) * bulk;
    const ruffRadZ = (femme ? 0.118 : slender ? 0.124 : 0.136) * bulk;
    for (let i = 0; i < ruffCount; i++) {
      const amt = i / ruffCount * Math.PI * 2;
      if (ranger && Math.cos(amt) > 0.72) continue;
      const tiltX = Math.sin(amt) * ruffRadX;
      const tiltZ = Math.cos(amt) * ruffRadZ;
      const tiltOut = 0.48;
      mkFurLock([tiltX, stature * 1.465, tiltZ], (naked ? 0.036 : 0.028) * bulk, (naked ? 0.088 : 0.064) * stature, i % 2 === 0 ? coat : coatShade, "chest", Math.cos(amt) * tiltOut + Math.PI, 0, -Math.sin(amt) * tiltOut, 5);
    }
    if (!wearsHoodie) {
      for (const sg of [-1, 0, 1]) {
        mkFurLock([sg * 0.056 * bulk, stature * 1.435, paunchBackZ(backDepth * 0.76, stature * 1.435) - bulk * 0.008], (sg === 0 ? 0.034 : 0.026) * bulk, (sg === 0 ? 0.084 : 0.068) * stature, sg === 0 ? coatLight : coat, "chest", Math.PI + 0.34, 0, -sg * 0.18, 5);
      }
    }
    if (naked) {
      const pecZ = paunchFrontZ((femme ? 0.145 : slender ? 0.142 : 0.162) * bulk, stature * 1.28);
      if (!femme) {
        for (const sg of [-1, 1]) {
          mkBlob([sg * 0.088 * bulk * paunchWidth(stature * 1.28), stature * 1.285, pecZ], bulk * 0.082, stature * 0.062, bulk * 0.044, coatLight, "chest", 10, SLOT_COAT);
          mkBlob([sg * 0.078 * bulk * paunchWidth(stature * 1.16), stature * 1.155, paunchFrontZ(bustDepth * 0.86, stature * 1.155)], bulk * 0.062, stature * 0.036, bulk * 0.034, coatShade, "spine", 8, SLOT_COAT);
        }
      }
      const cfZ = paunchFrontZ(bustDepth * 0.98, stature * 1.27);
      mkFurLock([0, stature * 1.255, cfZ + bulk * 0.012], bulk * 0.042, stature * 0.105, coatLight, "chest", Math.PI - 0.22, 0, 0, 5);
      mkFurLock([-0.036 * bulk, stature * 1.295, cfZ + bulk * 0.004], bulk * 0.032, stature * 0.085, coat, "chest", Math.PI - 0.18, 0, 0.24, 5);
      mkFurLock([bulk * 0.036, stature * 1.295, cfZ + bulk * 0.004], bulk * 0.032, stature * 0.085, coat, "chest", Math.PI - 0.18, 0, -0.24, 5);
      mkFurLock([0, stature * 1.07, paunchFrontZ(bustDepth * 0.92, stature * 1.07) + bulk * 0.008], bulk * 0.036, stature * 0.075, coatShade, "spine", Math.PI - 0.16, 0, 0, 5);
      for (const sg of [-1, 1]) {
        const scY = stature * 1.3;
        const scZ = paunchBackZ(backDepth * 0.92, scY);
        mkBlob([sg * 0.095 * bulk, scY, scZ + bulk * 0.014], bulk * 0.072, stature * 0.076, bulk * 0.036, coatLight, "chest", 8, SLOT_COAT);
        mkFurLock([sg * 0.105 * bulk, stature * 1.335, scZ - bulk * 0.008], bulk * 0.03, stature * 0.086, coatLight, "chest", Math.PI + 0.28, 0, -sg * 0.34, 5);
        mkFurLock([sg * 0.128 * bulk, stature * 1.245, paunchBackZ(backDepth * 0.9, stature * 1.245) - bulk * 0.006], bulk * 0.026, stature * 0.076, coat, "chest", Math.PI + 0.22, 0, -sg * 0.42, 5);
        mkFurLock([sg * 0.082 * bulk, stature * 1.045, paunchBackZ(backDepth * 0.88, stature * 1.045) - bulk * 0.004], bulk * 0.024, stature * 0.068, coatShade, "spine", Math.PI + 0.18, 0, -sg * 0.24, 5);
      }
      const spineLocks = [{
        y: 1.385,
        r: 0.036,
        h: 0.094,
        bone: "chest",
        col: coatLight
      }, {
        y: 1.3,
        r: 0.034,
        h: 0.092,
        bone: "chest",
        col: coat
      }, {
        y: 1.21,
        r: 0.032,
        h: 0.086,
        bone: "chest",
        col: coatLight
      }, {
        y: 1.115,
        r: 0.03,
        h: 0.08,
        bone: "spine",
        col: coat
      }, {
        y: 1.015,
        r: 0.028,
        h: 0.072,
        bone: "spine",
        col: coatShade
      }];
      for (const sl of spineLocks) {
        const sy = sl.y * stature;
        mkFurLock([0, sy, paunchBackZ(backDepth * 0.96, sy) - bulk * 0.01], sl.r * bulk, sl.h * stature, sl.col, sl.bone, Math.PI + 0.28, 0, 0, 5);
      }
    } else if (wearsJersey || wearsPolo || wearsHoodie) {
      const peekZ = paunchFrontZ((slender ? 0.118 : femme ? 0.12 : 0.132) * bulk, stature * 1.43);
      mkFurLock([0, stature * 1.425, peekZ + bulk * 0.012], bulk * 0.026, stature * 0.056, coatLight, "chest", Math.PI - 0.28, 0, 0, 5);
      mkFurLock([-0.022 * bulk, stature * 1.44, peekZ + bulk * 0.008], bulk * 0.02, stature * 0.045, coat, "chest", Math.PI - 0.24, 0, 0.22, 5);
      mkFurLock([bulk * 0.022, stature * 1.44, peekZ + bulk * 0.008], bulk * 0.02, stature * 0.045, coat, "chest", Math.PI - 0.24, 0, -0.22, 5);
    }
    if (ranger) {
      const tieZ = paunchFrontZ(bulk * 0.168, stature * 1.32);
      mkSlab([0, stature * 1.35, tieZ - bulk * 0.014], bulk * 0.092, stature * 0.22, bulk * 0.042, snowWhite, "chest", 0, 0, 0, SLOT_CLOTH);
      for (const sg of [-1, 1]) {
        mkSlab([sg * 0.058 * bulk, stature * 1.445, tieZ - bulk * 0.004], bulk * 0.068, stature * 0.046, bulk * 0.022, topLight, "chest", 0.18, sg * 0.25, -sg * 0.34, SLOT_CLOTH);
      }
      mkSlab([0, stature * 1.425, tieZ + bulk * 0.012], bulk * 0.032, stature * 0.032, bulk * 0.022, toLinear(0x111C33), "chest", 0, 0, 0, SLOT_CLOTH);
      mkSlab([0, stature * 1.29, tieZ + bulk * 0.014], bulk * 0.034, stature * 0.24, bulk * 0.016, toLinear(0x162440), "chest", 0, 0, 0, SLOT_CLOTH);
      mkSlab([0, stature * 1.27, tieZ + bulk * 0.024], bulk * 0.036, stature * 0.008, bulk * 0.008, brass, "chest", 0, 0, 0, SLOT_METAL);
      const pockZ = paunchFrontZ(bulk * 0.172, stature * 1.23);
      for (const sg of [-1, 1]) {
        const px = sg * 0.112 * bulk * paunchWidth(stature * 1.23);
        mkSlab([px, stature * 1.225, pockZ], bulk * 0.072, stature * 0.078, bulk * 0.018, topDark, "chest", 0, sg * 0.24, 0, SLOT_CLOTH);
        mkSlab([px, stature * 1.258, pockZ + bulk * 0.006], bulk * 0.076, stature * 0.024, bulk * 0.016, topLight, "chest", 0, sg * 0.24, 0, SLOT_CLOTH);
        mkBlob([px, stature * 1.25, pockZ + bulk * 0.016], bulk * 0.008, stature * 0.008, bulk * 0.006, brass, "chest", 6, SLOT_METAL);
      }
      if (spec.badge) {
        const bx = bulk * 0.112 * paunchWidth(stature * 1.31);
        const bz = paunchFrontZ(bulk * 0.176, stature * 1.31);
        mkBlob([bx, stature * 1.315, bz], bulk * 0.03, stature * 0.036, bulk * 0.014, brass, "chest", 8, SLOT_METAL);
        mkBlob([bx, stature * 1.315, bz + bulk * 0.01], bulk * 0.015, stature * 0.018, bulk * 0.008, toLinear(0x162440), "chest", 6, SLOT_GLOSS);
      }
      for (const sg of [-1, 1]) {
        mkSlab([sg * 0.185 * bulk, stature * 1.435, bulk * 0.002], bulk * 0.095, stature * 0.016, bulk * 0.044, topDark, "chest", 0, 0, -sg * 0.22, SLOT_CLOTH);
        mkBlob([sg * 0.148 * bulk, stature * 1.448, bulk * 0.002], bulk * 0.009, stature * 0.009, bulk * 0.009, brass, "chest", 6, SLOT_METAL);
      }
      mkLoft([[stature * 0.915, waistHalfX * 1.04, waistHalfZ * 1.05, 0, bulk * 0.022], [stature * 0.975, waistHalfX * 1.04, waistHalfZ * 1.05, 0, bulk * 0.022]], hide, "hips", null, null, 20, 0, SLOT_CLOTH);
      const beltFront = paunchFrontZ(waistHalfZ * 1.06 + bulk * 0.022, stature * 0.945);
      mkSlab([0, stature * 0.945, beltFront], bulk * 0.068, stature * 0.052, bulk * 0.02, brass, "hips", 0, 0, 0, SLOT_METAL);
      mkSlab([0, stature * 0.945, beltFront + bulk * 0.006], bulk * 0.036, stature * 0.028, bulk * 0.012, hide, "hips", 0, 0, 0, SLOT_CLOTH);
      const radX = waistHalfX * 1.06 * paunchWidth(stature * 0.945);
      mkSlab([radX, stature * 0.945, bulk * 0.04], bulk * 0.036, stature * 0.072, bulk * 0.052, soleCol, "hips", 0, 0, 0, SLOT_CLOTH);
      mkSlab([radX + bulk * 0.008, stature * 1.02, bulk * 0.045], bulk * 0.007, stature * 0.095, bulk * 0.007, inkCol, "hips", 0, 0, -0.06, SLOT_METAL);
      mkSlab([-radX, stature * 0.94, bulk * 0.03], bulk * 0.034, stature * 0.082, bulk * 0.046, hide, "hips", 0, 0, 0, SLOT_CLOTH);
      mkSlab([-radX - bulk * 0.006, stature * 0.955, bulk * 0.03], bulk * 0.014, stature * 0.014, bulk * 0.014, brass, "hips", 0, 0, 0, SLOT_METAL);
      const copBackZ = paunchBackZ(backDepth * 0.98, stature * 1.32);
      mkSlab([0, stature * 1.365, copBackZ], bulk * 0.34, stature * 0.022, bulk * 0.014, topDark, "chest", 0, 0, 0, SLOT_CLOTH);
      mkSlab([0, stature * 1.2, paunchBackZ(backDepth * 0.99, stature * 1.2)], bulk * 0.02, stature * 0.32, bulk * 0.012, topDark, "chest", 0, 0, 0, SLOT_CLOTH);
      const copBeltBack = paunchBackZ(waistHalfZ * 1.04 - bulk * 0.022, stature * 0.945);
      mkSlab([bulk * 0.058, stature * 0.945, copBeltBack - bulk * 0.012], bulk * 0.068, stature * 0.068, bulk * 0.032, hide, "hips", 0, 0, 0, SLOT_CLOTH);
      mkBlob([bulk * 0.058, stature * 0.945, copBeltBack - bulk * 0.028], bulk * 0.009, stature * 0.009, bulk * 0.007, brass, "hips", 6, SLOT_METAL);
      mkSlab([-0.062 * bulk, stature * 0.945, copBeltBack - bulk * 0.008], bulk * 0.052, stature * 0.062, bulk * 0.024, soleCol, "hips", 0, 0, 0, SLOT_CLOTH);
      for (const sg of [-1, 1]) {
        const bpZ = paunchBackZ((femme ? 0.16 : slender ? 0.142 : 0.168) * bulk, stature * 0.83);
        mkSlab([sg * 0.095 * bulk, stature * 0.842, bpZ], bulk * 0.088, stature * 0.026, bulk * 0.014, legDark, "hips", 0, -sg * 0.18, 0, SLOT_CLOTH);
        mkBlob([sg * 0.095 * bulk, stature * 0.838, bpZ - bulk * 0.008], bulk * 0.007, stature * 0.007, bulk * 0.006, inkCol, "hips", 5, SLOT_GLOSS);
      }
    } else if (wearsJersey) {
      const neckTrim = new THREE.TorusGeometry(bulk * 0.128, bulk * 0.015, 8, 20);
      neckTrim.rotateX(Math.PI / 2 + 0.18);
      addPiece(neckTrim, new THREE.Matrix4().makeTranslation(0, stature * 1.456, bulk * 0.018), snowWhite, boneIx("chest"), 0, null, SLOT_CLOTH);
      const vZ = paunchFrontZ(bustDepth * 0.92, stature * 1.39);
      for (const sg of [-1, 1]) {
        mkSlab([sg * 0.042 * bulk, stature * 1.395, vZ], bulk * 0.018, stature * 0.115, bulk * 0.016, snowWhite, "chest", 0.14, 0, sg * 0.56, SLOT_CLOTH);
      }
      for (const sg of [-1, 1]) {
        const pipe = new THREE.TorusGeometry(bulk * 0.098, bulk * 0.012, 6, 14);
        pipe.rotateY(Math.PI / 2);
        addPiece(pipe, new THREE.Matrix4().makeTranslation(sg * shoulderHalf * 0.88, stature * 1.365, bulk * 0.002), snowWhite, boneIx("chest"), 0, null, SLOT_CLOTH);
      }
      const stripeZ = paunchFrontZ(bustDepth, stature * 1.25);
      mkSlab([0, stature * 1.255, stripeZ], bulk * 0.24 * paunchWidth(stature * 1.25), stature * 0.036, bulk * 0.02, iceCyan, "chest", 0, 0, 0, SLOT_CLOTH);
      mkSlab([0, stature * 1.255, stripeZ + bulk * 0.005], bulk * 0.22 * paunchWidth(stature * 1.25), stature * 0.018, bulk * 0.016, snowWhite, "chest", 0, 0, 0, SLOT_CLOTH);
      const numZ = paunchFrontZ(bustDepth * 0.97, stature * 1.145);
      mkSlab([-0.044 * bulk, stature * 1.148, numZ], bulk * 0.014, stature * 0.072, bulk * 0.014, snowWhite, "chest", 0, 0, 0, SLOT_CLOTH);
      mkSlab([-0.012 * bulk, stature * 1.148, numZ], bulk * 0.014, stature * 0.072, bulk * 0.014, snowWhite, "chest", 0, 0, 0, SLOT_CLOTH);
      mkSlab([-0.028 * bulk, stature * 1.18, numZ], bulk * 0.046, stature * 0.014, bulk * 0.014, snowWhite, "chest", 0, 0, 0, SLOT_CLOTH);
      mkSlab([-0.028 * bulk, stature * 1.116, numZ], bulk * 0.046, stature * 0.014, bulk * 0.014, snowWhite, "chest", 0, 0, 0, SLOT_CLOTH);
      mkSlab([bulk * 0.032, stature * 1.148, numZ], bulk * 0.015, stature * 0.076, bulk * 0.014, snowWhite, "chest", 0, 0, 0, SLOT_CLOTH);
      mkSlab([bulk * 0.02, stature * 1.176, numZ], bulk * 0.022, stature * 0.014, bulk * 0.014, snowWhite, "chest", 0, 0, 0.35, SLOT_CLOTH);
      mkSlab([bulk * 0.032, stature * 1.114, numZ], bulk * 0.036, stature * 0.013, bulk * 0.014, snowWhite, "chest", 0, 0, 0, SLOT_CLOTH);
      mkLoft([[stature * 0.93, waistHalfX * 1.01, waistHalfZ * 1.01, 0, bulk * 0.002], [stature * 0.962, waistHalfX * 1.02, waistHalfZ * 1.02, 0, bulk * 0.002]], snowWhite, "spine", null, null, 20, 0, SLOT_CLOTH);
      const jBackStripeZ = paunchBackZ(backDepth * 0.98, stature * 1.29);
      mkSlab([0, stature * 1.305, jBackStripeZ], bulk * 0.24 * paunchWidth(stature * 1.305), stature * 0.034, bulk * 0.018, iceCyan, "chest", 0, 0, 0, SLOT_CLOTH);
      mkSlab([0, stature * 1.305, jBackStripeZ - bulk * 0.005], bulk * 0.22 * paunchWidth(stature * 1.305), stature * 0.016, bulk * 0.014, snowWhite, "chest", 0, 0, 0, SLOT_CLOTH);
      mkSlab([0, stature * 1.395, paunchBackZ(backDepth * 0.92, stature * 1.395)], bulk * 0.28, stature * 0.014, bulk * 0.012, topDark, "chest", 0, 0, 0, SLOT_CLOTH);
      const bNumZ = paunchBackZ(backDepth * 0.98, stature * 1.155);
      mkSlab([bulk * 0.056, stature * 1.155, bNumZ], bulk * 0.016, stature * 0.112, bulk * 0.014, snowWhite, "chest", 0, 0, 0, SLOT_CLOTH);
      mkSlab([bulk * 0.014, stature * 1.155, bNumZ], bulk * 0.016, stature * 0.112, bulk * 0.014, snowWhite, "chest", 0, 0, 0, SLOT_CLOTH);
      mkSlab([bulk * 0.035, stature * 1.204, bNumZ], bulk * 0.058, stature * 0.016, bulk * 0.014, snowWhite, "chest", 0, 0, 0, SLOT_CLOTH);
      mkSlab([bulk * 0.035, stature * 1.106, bNumZ], bulk * 0.058, stature * 0.016, bulk * 0.014, snowWhite, "chest", 0, 0, 0, SLOT_CLOTH);
      mkSlab([-0.042 * bulk, stature * 1.155, bNumZ], bulk * 0.018, stature * 0.116, bulk * 0.014, snowWhite, "chest", 0, 0, 0, SLOT_CLOTH);
      mkSlab([-0.026 * bulk, stature * 1.198, bNumZ], bulk * 0.026, stature * 0.016, bulk * 0.014, snowWhite, "chest", 0, 0, -0.35, SLOT_CLOTH);
      mkSlab([-0.042 * bulk, stature * 1.104, bNumZ], bulk * 0.048, stature * 0.015, bulk * 0.014, snowWhite, "chest", 0, 0, 0, SLOT_CLOTH);
    } else if (wearsHoodie) {
      mkBlob([0, stature * 1.455, -0.112 * bulk], bulk * 0.192, stature * 0.112, bulk * 0.152, topCol, "chest", 14, SLOT_CLOTH);
      mkBlob([0, stature * 1.385, -0.145 * bulk], bulk * 0.156, stature * 0.072, bulk * 0.075, topCol, "chest", 12, SLOT_CLOTH);
      mkCord([[0, stature * 1.545, -0.115 * bulk], [0, stature * 1.465, -0.242 * bulk], [0, stature * 1.355, -0.206 * bulk]], bulk * 0.01, topDark, "chest", 6, 5, SLOT_CLOTH);
      mkBlob([0, stature * 1.465, -0.078 * bulk], bulk * 0.148, stature * 0.08, bulk * 0.106, topDark, "chest", 10, SLOT_CLOTH);
      mkSlab([0, stature * 1.285, paunchBackZ(backDepth * 0.98, stature * 1.285)], bulk * 0.3, stature * 0.014, bulk * 0.012, topDark, "chest", 0, 0, 0, SLOT_CLOTH);
      mkLoft([[stature * 1.415, bulk * 0.175, bulk * 0.148, 0, -0.01 * bulk], [stature * 1.485, bulk * 0.16, bulk * 0.138, 0, -0.01 * bulk]], topCol, "chest", null, null, 18, 0, SLOT_CLOTH);
      const cordZ = paunchFrontZ(bustDepth * 0.96, stature * 1.36);
      for (const sg of [-1, 1]) {
        mkBlob([sg * 0.042 * bulk, stature * 1.438, cordZ - bulk * 0.004], bulk * 0.009, stature * 0.009, bulk * 0.007, steel, "chest", 6, SLOT_METAL);
        mkCord([[sg * 0.042 * bulk, stature * 1.438, cordZ - bulk * 0.002], [sg * 0.048 * bulk, stature * 1.35, cordZ + bulk * 0.01], [sg * 0.044 * bulk, stature * 1.255, cordZ + bulk * 0.014]], bulk * 0.0075, snowWhite, "chest", 6, 5, SLOT_CLOTH);
        mkSpike([sg * 0.044 * bulk, stature * 1.242, cordZ + bulk * 0.014], bulk * 0.0095, stature * 0.024, steel, "chest", Math.PI, 0, 0, 6, SLOT_METAL);
      }
      const kpZ = paunchFrontZ((slender ? 0.136 : femme ? 0.13 : 0.188) * bulk, stature * 1.055);
      const kpW = bulk * 0.215 * paunchWidth(stature * 1.055);
      mkSlab([0, stature * 1.055, kpZ], kpW, stature * 0.128, bulk * 0.032, topDark, "spine", 0, 0, 0, SLOT_CLOTH);
      for (const sg of [-1, 1]) {
        mkSlab([sg * (kpW * 0.48), stature * 1.062, kpZ + bulk * 0.008], bulk * 0.016, stature * 0.112, bulk * 0.02, topLight, "spine", 0, 0, -sg * 0.2, SLOT_CLOTH);
      }
      mkLoft([[stature * 0.925, waistHalfX * 1.02, waistHalfZ * 1.02, 0, bulk * 0.002], [stature * 0.968, waistHalfX * 1.03, waistHalfZ * 1.03, 0, bulk * 0.002]], topDark, "spine", null, null, 20, 0, SLOT_CLOTH);
    } else if (wearsVarsity) {
      const plZ = paunchFrontZ(bustDepth, stature * 1.22);
      mkSlab([0, stature * 1.21, plZ], bulk * 0.064, stature * 0.46, bulk * 0.02, snowWhite, "chest", 0, 0, 0, SLOT_CLOTH);
      for (let biIdx = 0; biIdx < 5; biIdx++) {
        const by = (1.03 + biIdx * 0.088) * stature;
        mkBlob([0, by, paunchFrontZ(bustDepth, by) + bulk * 0.013], bulk * 0.01, stature * 0.01, bulk * 0.008, steel, biIdx < 2 ? "spine" : "chest", 6, SLOT_METAL);
      }
      mkLoft([[stature * 1.435, bulk * 0.168, bulk * 0.14, 0, bulk * 0.002], [stature * 1.456, bulk * 0.16, bulk * 0.132, 0, bulk * 0.002]], topDark, "chest", null, null, 16, 0, SLOT_CLOTH);
      mkLoft([[stature * 1.456, bulk * 0.16, bulk * 0.132, 0, bulk * 0.002], [stature * 1.474, bulk * 0.152, bulk * 0.126, 0, bulk * 0.002]], snowWhite, "chest", null, null, 16, 0, SLOT_CLOTH);
      mkLoft([[stature * 1.474, bulk * 0.152, bulk * 0.126, 0, bulk * 0.002], [stature * 1.49, bulk * 0.144, bulk * 0.12, 0, bulk * 0.002]], topDark, "chest", null, null, 16, 0, SLOT_CLOTH);
      mkLoft([[stature * 0.925, waistHalfX * 1.02, waistHalfZ * 1.02, 0, bulk * 0.002], [stature * 0.948, waistHalfX * 1.03, waistHalfZ * 1.03, 0, bulk * 0.002]], snowWhite, "spine", null, null, 20, 0, SLOT_CLOTH);
      mkLoft([[stature * 0.948, waistHalfX * 1.03, waistHalfZ * 1.03, 0, bulk * 0.002], [stature * 0.972, waistHalfX * 1.03, waistHalfZ * 1.03, 0, bulk * 0.002]], topDark, "spine", null, null, 20, 0, SLOT_CLOTH);
      const patX = bulk * 0.112 * paunchWidth(stature * 1.3);
      const patZ = paunchFrontZ(bustDepth * 0.96, stature * 1.3);
      mkBlob([patX, stature * 1.3, patZ], bulk * 0.038, stature * 0.04, bulk * 0.012, snowWhite, "chest", 10, SLOT_CLOTH);
      mkSlab([patX, stature * 1.292, patZ + bulk * 0.009], bulk * 0.011, stature * 0.026, bulk * 0.007, topDark, "chest", 0, 0, 0, SLOT_CLOTH);
      mkSlab([patX - bulk * 0.009, stature * 1.312, patZ + bulk * 0.009], bulk * 0.01, stature * 0.024, bulk * 0.007, topDark, "chest", 0, 0, 0.48, SLOT_CLOTH);
      mkSlab([patX + bulk * 0.009, stature * 1.312, patZ + bulk * 0.009], bulk * 0.01, stature * 0.024, bulk * 0.007, topDark, "chest", 0, 0, -0.48, SLOT_CLOTH);
      const vBackYokeZ = paunchBackZ(backDepth * 0.95, stature * 1.37);
      mkSlab([0, stature * 1.375, vBackYokeZ], bulk * 0.34, stature * 0.044, bulk * 0.016, snowWhite, "chest", 0, 0, 0, SLOT_CLOTH);
      const vEmZ = paunchBackZ(backDepth * 0.99, stature * 1.21);
      mkBlob([0, stature * 1.215, vEmZ], bulk * 0.088, stature * 0.092, bulk * 0.014, snowWhite, "chest", 12, SLOT_CLOTH);
      mkBlob([0, stature * 1.215, vEmZ - bulk * 0.006], bulk * 0.072, stature * 0.076, bulk * 0.012, topDark, "chest", 10, SLOT_CLOTH);
      mkSlab([0, stature * 1.196, vEmZ - bulk * 0.014], bulk * 0.02, stature * 0.054, bulk * 0.008, snowWhite, "chest", 0, 0, 0, SLOT_CLOTH);
      mkSlab([bulk * 0.02, stature * 1.236, vEmZ - bulk * 0.014], bulk * 0.018, stature * 0.048, bulk * 0.008, snowWhite, "chest", 0, 0, -0.48, SLOT_CLOTH);
      mkSlab([-0.02 * bulk, stature * 1.236, vEmZ - bulk * 0.014], bulk * 0.018, stature * 0.048, bulk * 0.008, snowWhite, "chest", 0, 0, 0.48, SLOT_CLOTH);
      const vStZ = paunchBackZ(backDepth * 0.98, stature * 1.07);
      mkSlab([0, stature * 1.085, vStZ], bulk * 0.25 * paunchWidth(stature * 1.085), stature * 0.018, bulk * 0.014, snowWhite, "spine", 0, 0, 0, SLOT_CLOTH);
      mkSlab([0, stature * 1.055, vStZ], bulk * 0.24 * paunchWidth(stature * 1.055), stature * 0.014, bulk * 0.014, topLight, "spine", 0, 0, 0, SLOT_CLOTH);
    } else if (wearsPolo) {
      mkLoft([[stature * 1.44, bulk * 0.162, bulk * 0.136, 0, bulk * 0.004], [stature * 1.485, bulk * 0.148, bulk * 0.126, 0, bulk * 0.004], [stature * 1.505, bulk * 0.126, bulk * 0.108, 0, 0]], snowWhite, "chest", null, null, 16, 0, SLOT_CLOTH);
      const poloZ = paunchFrontZ(bustDepth * 0.96, stature * 1.36);
      for (const sg of [-1, 1]) {
        mkSlab([sg * 0.056 * bulk, stature * 1.445, poloZ - bulk * 0.016], bulk * 0.072, stature * 0.044, bulk * 0.018, snowWhite, "chest", 0.22, sg * 0.26, -sg * 0.34, SLOT_CLOTH);
      }
      mkSlab([0, stature * 1.345, poloZ], bulk * 0.04, stature * 0.155, bulk * 0.02, snowWhite, "chest", 0, 0, 0, SLOT_CLOTH);
      mkBlob([0, stature * 1.39, poloZ + bulk * 0.012], bulk * 0.008, stature * 0.008, bulk * 0.006, inkCol, "chest", 6, SLOT_GLOSS);
      mkBlob([0, stature * 1.335, poloZ + bulk * 0.012], bulk * 0.008, stature * 0.008, bulk * 0.006, inkCol, "chest", 6, SLOT_GLOSS);
      const poloBackZ = paunchBackZ(backDepth * 0.96, stature * 1.35);
      mkSlab([0, stature * 1.355, poloBackZ], bulk * 0.3, stature * 0.014, bulk * 0.012, topDark, "chest", 0, 0, 0, SLOT_CLOTH);
      mkSlab([0, stature * 1.38, poloBackZ - bulk * 0.004], bulk * 0.016, stature * 0.044, bulk * 0.01, snowWhite, "chest", 0, 0, 0, SLOT_CLOTH);
    }
    if (!naked && !spec.skirt && !ranger) {
      mkLoft([[stature * 0.91, waistHalfX * 1.015, waistHalfZ * 1.02, 0, bulk * 0.002], [stature * 0.946, waistHalfX * 1.015, waistHalfZ * 1.02, 0, bulk * 0.002]], hide, "hips", null, null, 20, 0, SLOT_CLOTH);
      const bklZ = paunchFrontZ(waistHalfZ * 1.035 + bulk * 0.002, stature * 0.928);
      mkSlab([0, stature * 0.928, bklZ], bulk * 0.054, stature * 0.04, bulk * 0.016, steel, "hips", 0, 0, 0, SLOT_METAL);
      mkSlab([0, stature * 0.928, bklZ + bulk * 0.005], bulk * 0.026, stature * 0.02, bulk * 0.01, hide, "hips", 0, 0, 0, SLOT_CLOTH);
      const hipEdgeX = (femme ? 0.218 : slender ? 0.2 : 0.228) * bulk * paunchWidth(stature * 0.84);
      const backPockZ = paunchBackZ((femme ? 0.16 : slender ? 0.142 : 0.168) * bulk, stature * 0.84);
      for (const sg of [-1, 1]) {
        mkSlab([sg * hipEdgeX, stature * 0.845, bulk * 0.032], bulk * 0.014, stature * 0.115, bulk * 0.042, legDark, "hips", 0.18, 0, 0, SLOT_CLOTH);
        mkSlab([sg * 0.088 * bulk, stature * 0.842, backPockZ], bulk * 0.082, stature * 0.026, bulk * 0.014, legDark, "hips", 0, -sg * 0.18, 0, SLOT_CLOTH);
      }
    }
    if (spec.boss) {
      const coatCol = toLinear(0x0D121A);
      const furCollarCol = toLinear(0xCBD5E1);
      const furCollarDark = toLinear(0x94A3B8);
      const collarRing = new THREE.TorusGeometry(bulk * 0.185, bulk * 0.056, 10, 22);
      collarRing.rotateX(Math.PI / 2 + 0.22);
      addPiece(collarRing, new THREE.Matrix4().makeTranslation(0, stature * 1.445, bulk * 0.008), furCollarCol, boneIx("chest"), 0, null, SLOT_COAT);
      for (const sg of [-1, 1]) {
        mkBlob([sg * 0.145 * bulk, stature * 1.43, bulk * 0.075], bulk * 0.068, stature * 0.064, bulk * 0.068, furCollarCol, "chest", 8, SLOT_COAT);
        mkBlob([sg * 0.105 * bulk, stature * 1.34, paunchFrontZ(bustDepth, stature * 1.34) + bulk * 0.018], bulk * 0.054, stature * 0.078, bulk * 0.042, furCollarDark, "chest", 8, SLOT_COAT);
        mkSlab([sg * 0.078 * bulk, stature * 1.24, paunchFrontZ(bustDepth, stature * 1.24) + bulk * 0.012], bulk * 0.064, stature * 0.22, bulk * 0.022, coatCol, "chest", 0, 0, sg * 0.18, SLOT_CLOTH);
        for (const by of [1.14, 1.04, 0.94]) {
          mkBlob([sg * 0.055 * bulk, by * stature, paunchFrontZ(bustDepth, by * stature) + bulk * 0.02], bulk * 0.014, stature * 0.014, bulk * 0.01, brass, "spine", 6, SLOT_METAL);
        }
      }
      mkSlab([0, stature * 0.93, paunchFrontZ(bulk * 0.165, stature * 0.93) + bulk * 0.012], bulk * 0.052, stature * 0.036, bulk * 0.018, brass, "hips", 0, 0, 0, SLOT_METAL);
    }
    if (spec.chain) {
      const chainRing = new THREE.TorusGeometry(bulk * 0.136, bulk * 0.013, 8, 22);
      chainRing.rotateX(Math.PI / 2 + 0.36);
      addPiece(chainRing, new THREE.Matrix4().makeTranslation(0, stature * 1.38, paunchFrontZ(bulk * 0.052, stature * 1.38)), brass, boneIx("chest"), 0, null, SLOT_METAL);
      mkBlob([0, stature * 1.285, paunchFrontZ(bustDepth, stature * 1.285) + bulk * 0.014], bulk * 0.026, stature * 0.028, bulk * 0.01, brass, "chest", 8, SLOT_METAL);
    }
    for (const sg of [-1, 1]) {
      const flank = sg > 0 ? "L" : "R";
      const shoulderX = sg * shoulderHalf;
      const elX = sg * (shoulderHalf + DIMS.armFlare.elbow);
      const wristX = sg * (shoulderHalf + DIMS.armFlare.wrist);
      const armGirth = femme ? 0.86 : slender ? 0.9 : 1;
      if (naked || wearsJersey || spec.sleeveless) {
        mkBlob([shoulderX * 0.93, stature * 1.37, 0], bulk * 0.095 * armGirth, stature * 0.105, bulk * 0.095 * armGirth, coat, "shoulder" + flank, 12, SLOT_COAT);
        mkLoft([[stature * 0.84, bulk * 0.066 * armGirth, bulk * 0.064 * armGirth, wristX, 0.01], [stature * 0.98, bulk * 0.084 * armGirth, bulk * 0.082 * armGirth, elX + sg * 0.008, 0], [stature * 1.12, bulk * 0.078 * armGirth, bulk * 0.078 * armGirth, elX, -0.01], [stature * 1.26, bulk * 0.088 * armGirth, bulk * 0.088 * armGirth, shoulderX + sg * 0.018, -0.005], [stature * 1.4, bulk * 0.092 * armGirth, bulk * 0.092 * armGirth, shoulderX, 0]], coat, "shoulder" + flank, "elbow" + flank, [stature * 1.18, stature * 1.05], 14, 0, SLOT_COAT);
        mkFurLock([shoulderX + sg * 0.08 * bulk * armGirth, stature * 1.38, -0.004 * bulk], bulk * 0.028 * armGirth, stature * 0.072, coatLight, "shoulder" + flank, Math.PI, 0, sg * 0.56, 5);
        mkFurLock([shoulderX + sg * 0.076 * bulk * armGirth, stature * 1.325, -0.026 * bulk], bulk * 0.026 * armGirth, stature * 0.07, coat, "shoulder" + flank, Math.PI + 0.24, 0, sg * 0.44, 5);
        mkFurLock([shoulderX + sg * 0.072 * bulk * armGirth, stature * 1.325, bulk * 0.024], bulk * 0.024 * armGirth, stature * 0.064, coatShade, "shoulder" + flank, Math.PI - 0.22, 0, sg * 0.42, 5);
        mkFurLock([shoulderX + sg * 0.062 * bulk * armGirth, stature * 1.22, -0.064 * bulk * armGirth], bulk * 0.024 * armGirth, stature * 0.068, coatShade, "shoulder" + flank, Math.PI + 0.34, 0, sg * 0.3, 5);
        mkFurLock([elX + sg * 0.068 * bulk * armGirth, stature * 1.095, -0.032 * bulk], bulk * 0.025 * armGirth, stature * 0.068, coatShade, "elbow" + flank, Math.PI + 0.24, 0, sg * 0.48, 5);
        mkFurLock([elX + sg * 0.066 * bulk * armGirth, stature * 1.015, -0.022 * bulk], bulk * 0.023 * armGirth, stature * 0.06, coat, "elbow" + flank, Math.PI + 0.16, 0, sg * 0.4, 5);
        mkFurLock([wristX + sg * 0.056 * bulk * armGirth, stature * 0.935, -0.014 * bulk], bulk * 0.02 * armGirth, stature * 0.052, coatLight, "elbow" + flank, Math.PI + 0.12, 0, sg * 0.34, 5);
        if (!naked) {
          mkLoft([[stature * 0.835, bulk * 0.066 * armGirth, bulk * 0.064 * armGirth, wristX, 0.01], [stature * 0.89, bulk * 0.073 * armGirth, bulk * 0.071 * armGirth, wristX, 0.01]], topCol, "elbow" + flank, null, null, 14, 0, SLOT_CLOTH);
          mkLoft([[stature * 0.858, bulk * 0.07 * armGirth, bulk * 0.068 * armGirth, wristX, 0.01], [stature * 0.87, bulk * 0.072 * armGirth, bulk * 0.07 * armGirth, wristX, 0.01]], snowWhite, "elbow" + flank, null, null, 14, 0, SLOT_CLOTH);
        } else {
          for (let ti = 0; ti < 3; ti++) {
            const ta = ti * 2 * Math.PI / 3 + (sg > 0 ? 0.3 : -0.3);
            mkFurLock([wristX + Math.sin(ta) * 0.056 * bulk * armGirth, stature * 0.855, 0.01 + Math.cos(ta) * 0.054 * bulk * armGirth], bulk * 0.02 * armGirth, stature * 0.048, ti === 0 ? coatLight : coatShade, "elbow" + flank, Math.PI + Math.cos(ta) * 0.32, 0, -Math.sin(ta) * 0.32, 5);
          }
        }
      } else if (ranger || wearsHoodie || wearsVarsity) {
        const sleeveCol = wearsVarsity ? snowWhite : topCol;
        const cuffCol = wearsVarsity ? topCol : wearsHoodie ? topDark : snowWhite;
        mkBlob([shoulderX * 0.93, stature * 1.37, 0], bulk * 0.098 * armGirth, stature * 0.108, bulk * 0.098 * armGirth, sleeveCol, "shoulder" + flank, 12, SLOT_CLOTH);
        mkLoft([[stature * 0.86, bulk * 0.068 * armGirth, bulk * 0.068 * armGirth, wristX, 0.01], [stature * 1.02, bulk * 0.08 * armGirth, bulk * 0.08 * armGirth, elX + sg * 0.006, 0], [stature * 1.12, bulk * 0.082 * armGirth, bulk * 0.082 * armGirth, elX, -0.01], [stature * 1.26, bulk * 0.088 * armGirth, bulk * 0.088 * armGirth, shoulderX + sg * 0.018, 0], [stature * 1.4, bulk * 0.094 * armGirth, bulk * 0.094 * armGirth, shoulderX, 0]], sleeveCol, "shoulder" + flank, "elbow" + flank, [stature * 1.18, stature * 1.05], 14, 0, SLOT_CLOTH);
        mkLoft([[stature * 0.825, bulk * 0.064 * armGirth, bulk * 0.064 * armGirth, wristX, 0.01], [stature * 0.868, bulk * 0.071 * armGirth, bulk * 0.071 * armGirth, wristX, 0.01]], cuffCol, "elbow" + flank, null, null, 12, 0, SLOT_CLOTH);
        if (wearsVarsity) {
          mkLoft([[stature * 0.842, bulk * 0.069 * armGirth, bulk * 0.069 * armGirth, wristX, 0.01], [stature * 0.854, bulk * 0.071 * armGirth, bulk * 0.071 * armGirth, wristX, 0.01]], snowWhite, "elbow" + flank, null, null, 12, 0, SLOT_CLOTH);
        }
        if (ranger) {
          mkSlab([shoulderX + sg * 0.088 * bulk * armGirth, stature * 1.29, 0], bulk * 0.012, stature * 0.052, bulk * 0.04, brass, "shoulder" + flank, 0, 0, 0, SLOT_METAL);
        }
      } else {
        mkBlob([shoulderX * 0.93, stature * 1.37, 0], bulk * 0.098 * armGirth, stature * 0.108, bulk * 0.098 * armGirth, topCol, "shoulder" + flank, 12, SLOT_CLOTH);
        mkLoft([[stature * 1.17, bulk * 0.088 * armGirth, bulk * 0.088 * armGirth, shoulderX + sg * 0.025, -0.006], [stature * 1.28, bulk * 0.094 * armGirth, bulk * 0.094 * armGirth, shoulderX + sg * 0.015, -0.003], [stature * 1.4, bulk * 0.096 * armGirth, bulk * 0.096 * armGirth, shoulderX, 0]], topCol, "shoulder" + flank, null, null, 14, 0, SLOT_CLOTH);
        mkLoft([[stature * 1.148, bulk * 0.088 * armGirth, bulk * 0.088 * armGirth, elX, -0.01], [stature * 1.182, bulk * 0.093 * armGirth, bulk * 0.093 * armGirth, shoulderX + sg * 0.025, -0.006]], snowWhite, "shoulder" + flank, null, null, 14, 0, SLOT_CLOTH);
        mkLoft([[stature * 0.88, bulk * 0.068 * armGirth, bulk * 0.066 * armGirth, wristX, 0.01], [stature * 0.98, bulk * 0.084 * armGirth, bulk * 0.082 * armGirth, elX + sg * 0.008, 0.002], [stature * 1.08, bulk * 0.088 * armGirth, bulk * 0.086 * armGirth, elX + sg * 0.002, -0.005], [stature * 1.16, bulk * 0.08 * armGirth, bulk * 0.08 * armGirth, elX, -0.01]], coat, "elbow" + flank, null, null, 14, 0, SLOT_COAT);
        mkFurLock([elX + sg * 0.068 * bulk * armGirth, stature * 1.075, -0.024 * bulk], bulk * 0.023 * armGirth, stature * 0.058, coatShade, "elbow" + flank, Math.PI + 0.18, 0, sg * 0.42, 5);
        mkFurLock([elX + sg * 0.062 * bulk * armGirth, stature * 0.985, -0.016 * bulk], bulk * 0.02 * armGirth, stature * 0.052, coat, "elbow" + flank, Math.PI + 0.14, 0, sg * 0.36, 5);
        mkLoft([[stature * 0.832, bulk * 0.066 * armGirth, bulk * 0.064 * armGirth, wristX, 0.01], [stature * 0.888, bulk * 0.072 * armGirth, bulk * 0.07 * armGirth, wristX, 0.01]], topCol, "elbow" + flank, null, null, 14, 0, SLOT_CLOTH);
      }
      const handScale = (femme ? 0.86 : slender ? 0.92 : 1) * bulk;
      const posY = stature * 0.775;
      mkLoft([[posY - stature * 0.042, handScale * 0.032, handScale * 0.056, wristX, 0.012], [posY - stature * 0.01, handScale * 0.034, handScale * 0.054, wristX, 0.012], [posY + stature * 0.042, handScale * 0.036, handScale * 0.044, wristX, 0.01]], skinCol, "wrist" + flank, null, null, 12, 0, SLOT_HIDE);
      mkBlob([wristX - sg * 0.022 * handScale, posY - stature * 0.006, 0.012 + handScale * 0.028], handScale * 0.022, stature * 0.03, handScale * 0.024, skinPale, "wrist" + flank, 8, SLOT_HIDE);
      const fingers = [{
        zOff: 0.038,
        len: 0.074,
        r: 0.0125
      }, {
        zOff: 0.013,
        len: 0.082,
        r: 0.013
      }, {
        zOff: -0.012,
        len: 0.075,
        r: 0.0125
      }, {
        zOff: -0.035,
        len: 0.058,
        r: 0.011
      }];
      for (const f of fingers) {
        const baseY = posY - stature * 0.038;
        const fz = 0.012 + f.zOff * handScale;
        mkBlob([wristX + sg * 0.024 * handScale, baseY + stature * 0.006, fz], handScale * 0.013, stature * 0.013, handScale * 0.012, skinDeep, "wrist" + flank, 6, SLOT_HIDE);
        const pts = [[wristX + sg * 0.002, baseY, fz], [wristX - sg * 0.014 * handScale, baseY - f.len * 0.48 * stature, fz + handScale * 0.004], [wristX - sg * 0.04 * handScale, baseY - f.len * 0.86 * stature, fz + handScale * 0.008]];
        mkCord(pts, f.r * handScale, skinCol, "wrist" + flank, 5, 5, SLOT_HIDE);
        mkBlob(pts[2], f.r * 0.92 * handScale, f.r * 0.92 * handScale, f.r * 0.92 * handScale, skinCol, "wrist" + flank, 6, SLOT_HIDE);
        mkSpike([pts[2][0] - sg * 0.005 * handScale, pts[2][1] - stature * 0.012, pts[2][2] + handScale * 0.002], f.r * 0.58 * handScale, stature * 0.022, clawCol, "wrist" + flank, Math.PI, 0, -sg * 0.25, 5, SLOT_GLOSS);
      }
      const thumbPts = [[wristX - sg * 0.014 * handScale, posY + stature * 0.004, handScale * 0.045 + 0.012], [wristX - sg * 0.034 * handScale, posY - stature * 0.026, handScale * 0.068 + 0.012], [wristX - sg * 0.042 * handScale, posY - stature * 0.052, handScale * 0.074 + 0.012]];
      mkCord(thumbPts, handScale * 0.0145, skinCol, "wrist" + flank, 5, 5, SLOT_HIDE);
      mkBlob(thumbPts[2], handScale * 0.0135, handScale * 0.0135, handScale * 0.0135, skinCol, "wrist" + flank, 6, SLOT_HIDE);
      mkSpike([thumbPts[2][0] - sg * 0.004 * handScale, thumbPts[2][1] - stature * 0.013, thumbPts[2][2] + handScale * 0.004], handScale * 0.0085, stature * 0.022, clawCol, "wrist" + flank, Math.PI + 0.18, 0, -sg * 0.22, 5, SLOT_GLOSS);
    }
    for (const sg of [-1, 1]) {
      const flank = sg > 0 ? "L" : "R";
      const hx = sg * hipHalf;
      const kneeX = sg * (hipHalf + DIMS.legFlare.knee);
      const ankX = sg * (hipHalf + DIMS.legFlare.ankle);
      const legGirth = femme ? 0.9 : slender ? 0.88 : 1;
      if (naked) {
        mkLoft([[stature * 0.1, bulk * 0.074 * legGirth, bulk * 0.076 * legGirth, ankX, 0], [stature * 0.24, bulk * 0.082 * legGirth, bulk * 0.084 * legGirth, ankX, 0], [stature * 0.38, bulk * 0.094 * legGirth, bulk * 0.098 * legGirth, kneeX, 0.006], [stature * 0.52, bulk * 0.092 * legGirth, bulk * 0.096 * legGirth, kneeX, 0.008], [stature * 0.72, bulk * 0.104 * legGirth, bulk * 0.108 * legGirth, hx, 0.002], [stature * 0.84, bulk * 0.094 * legGirth, bulk * 0.1 * legGirth, hx * 0.94, 0]], coat, "hip" + flank, "knee" + flank, [stature * 0.56, stature * 0.42], 14, 0, SLOT_COAT);
        mkFurLock([hx + sg * 0.094 * bulk * legGirth, stature * 0.72, -0.012 * bulk], bulk * 0.028 * legGirth, stature * 0.076, coatLight, "hip" + flank, Math.PI + 0.1, 0, sg * 0.38, 5);
        mkFurLock([hx + sg * 0.088 * bulk * legGirth, stature * 0.62, -0.026 * bulk], bulk * 0.026 * legGirth, stature * 0.07, coat, "hip" + flank, Math.PI + 0.16, 0, sg * 0.34, 5);
        mkFurLock([kneeX, stature * 0.495, bulk * 0.086 * legGirth], bulk * 0.024 * legGirth, stature * 0.062, coatLight, "knee" + flank, Math.PI - 0.22, 0, 0, 5);
        mkFurLock([kneeX + sg * 0.078 * bulk * legGirth, stature * 0.41, -0.022 * bulk], bulk * 0.026 * legGirth, stature * 0.072, coatShade, "knee" + flank, Math.PI + 0.14, 0, sg * 0.34, 5);
        mkFurLock([kneeX, stature * 0.375, -0.086 * bulk * legGirth], bulk * 0.026 * legGirth, stature * 0.074, coatShade, "knee" + flank, Math.PI + 0.28, 0, 0, 5);
        for (let ti = 0; ti < 5; ti++) {
          const ta = ti * 2 * Math.PI / 5 + 0.35;
          mkFurLock([ankX + Math.sin(ta) * 0.068 * bulk * legGirth, stature * 0.128, Math.cos(ta) * 0.068 * bulk * legGirth], bulk * 0.024 * legGirth, stature * 0.062, ti % 2 === 0 ? coat : coatShade, "knee" + flank, Math.PI + Math.cos(ta) * 0.36, 0, -Math.sin(ta) * 0.36, 5);
        }
      } else if (spec.skirt) {
        mkLoft([[stature * 0.24, bulk * 0.078 * legGirth, bulk * 0.08 * legGirth, ankX, 0], [stature * 0.37, bulk * 0.094 * legGirth, bulk * 0.098 * legGirth, kneeX, 0.006], [stature * 0.49, bulk * 0.086 * legGirth, bulk * 0.088 * legGirth, kneeX, 0.008], [stature * 0.64, bulk * 0.105 * legGirth, bulk * 0.108 * legGirth, hx, 0.004]], coat, "hip" + flank, "knee" + flank, [stature * 0.53, stature * 0.43], 14, 0, SLOT_COAT);
        mkFurLock([kneeX + sg * 0.075 * bulk * legGirth, stature * 0.36, -0.015 * bulk], bulk * 0.022 * legGirth, stature * 0.056, coatShade, "knee" + flank, Math.PI + 0.12, 0, sg * 0.32, 5);
        mkFurLock([kneeX, stature * 0.35, -0.082 * bulk * legGirth], bulk * 0.022 * legGirth, stature * 0.058, coat, "knee" + flank, Math.PI + 0.24, 0, 0, 5);
        mkLoft([[stature * 0.11, bulk * 0.06 * legGirth, bulk * 0.062 * legGirth, ankX, 0], [stature * 0.245, bulk * 0.068 * legGirth, bulk * 0.07 * legGirth, ankX, 0]], snowWhite, "knee" + flank, null, null, 12, 0, SLOT_CLOTH);
        mkLoft([[stature * 0.215, bulk * 0.069 * legGirth, bulk * 0.071 * legGirth, ankX, 0], [stature * 0.232, bulk * 0.07 * legGirth, bulk * 0.072 * legGirth, ankX, 0]], topCol, "knee" + flank, null, null, 12, 0, SLOT_CLOTH);
      } else if (spec.shorts) {
        mkLoft([[stature * 0.57, bulk * 0.098 * legGirth, bulk * 0.102 * legGirth, kneeX, 0.004], [stature * 0.72, bulk * 0.104 * legGirth, bulk * 0.108 * legGirth, hx, 0.002], [stature * 0.84, bulk * 0.095 * legGirth, bulk * 0.1 * legGirth, hx * 0.94, 0]], legCol, "hip" + flank, null, null, 14, 0, SLOT_CLOTH);
        mkLoft([[stature * 0.562, bulk * 0.101 * legGirth, bulk * 0.105 * legGirth, kneeX, 0.004], [stature * 0.585, bulk * 0.101 * legGirth, bulk * 0.105 * legGirth, kneeX, 0.004]], legDark, "hip" + flank, null, null, 14, 0, SLOT_CLOTH);
        mkLoft([[stature * 0.24, bulk * 0.076 * legGirth, bulk * 0.078 * legGirth, ankX, 0], [stature * 0.38, bulk * 0.094 * legGirth, bulk * 0.098 * legGirth, kneeX, 0.006], [stature * 0.49, bulk * 0.088 * legGirth, bulk * 0.09 * legGirth, kneeX, 0.008], [stature * 0.59, bulk * 0.094 * legGirth, bulk * 0.096 * legGirth, kneeX, 0.006]], coat, "hip" + flank, "knee" + flank, [stature * 0.53, stature * 0.43], 14, 0, SLOT_COAT);
        mkFurLock([kneeX + sg * 0.076 * bulk * legGirth, stature * 0.37, -0.02 * bulk], bulk * 0.022 * legGirth, stature * 0.058, coatShade, "knee" + flank, Math.PI + 0.14, 0, sg * 0.34, 5);
        mkFurLock([kneeX, stature * 0.365, -0.084 * bulk * legGirth], bulk * 0.023 * legGirth, stature * 0.06, coat, "knee" + flank, Math.PI + 0.26, 0, 0, 5);
        mkLoft([[stature * 0.11, bulk * 0.062 * legGirth, bulk * 0.064 * legGirth, ankX, 0], [stature * 0.245, bulk * 0.068 * legGirth, bulk * 0.07 * legGirth, ankX, 0]], snowWhite, "knee" + flank, null, null, 12, 0, SLOT_CLOTH);
        mkLoft([[stature * 0.215, bulk * 0.069 * legGirth, bulk * 0.071 * legGirth, ankX, 0], [stature * 0.23, bulk * 0.07 * legGirth, bulk * 0.072 * legGirth, ankX, 0]], bootCol, "knee" + flank, null, null, 12, 0, SLOT_CLOTH);
      } else {
        mkLoft([[stature * 0.135, bulk * 0.077 * legGirth, bulk * 0.081 * legGirth, ankX, 0], [stature * 0.36, bulk * 0.088 * legGirth, bulk * 0.092 * legGirth, kneeX, 0.006], [stature * 0.52, bulk * 0.094 * legGirth, bulk * 0.098 * legGirth, kneeX, 0.008], [stature * 0.72, bulk * 0.104 * legGirth, bulk * 0.108 * legGirth, hx, 0.002], [stature * 0.84, bulk * 0.095 * legGirth, bulk * 0.1 * legGirth, hx * 0.94, 0]], legCol, "hip" + flank, "knee" + flank, [stature * 0.56, stature * 0.42], 14, 0, SLOT_CLOTH);
        mkLoft([[stature * 0.118, bulk * 0.074 * legGirth, bulk * 0.078 * legGirth, ankX, bulk * 0.004], [stature * 0.152, bulk * 0.082 * legGirth, bulk * 0.086 * legGirth, ankX, bulk * 0.004]], legDark, "knee" + flank, null, null, 14, 0, SLOT_CLOTH);
      }
      if (spec.bareFeet || naked) {
        const fw = bulk * 0.074 * legGirth;
        mkBlob([ankX, stature * 0.044, bulk * 0.036], fw * 1.02, stature * 0.044, bulk * 0.118, skinCol, "ankle" + flank, 12, SLOT_HIDE);
        mkBlob([ankX, stature * 0.032, -0.056 * bulk], fw * 0.78, stature * 0.032, bulk * 0.044, skinDeep, "ankle" + flank, 8, SLOT_HIDE);
        const toeShift = [-0.046, -0.015, 0.016, 0.045];
        for (let ti = 0; ti < 4; ti++) {
          const tx = ankX + sg * toeShift[ti] * bulk * legGirth;
          const tz = (0.145 - Math.abs(toeShift[ti]) * 0.35) * bulk;
          const tr = (ti === 0 ? 0.022 : 0.018) * bulk * legGirth;
          mkBlob([tx, stature * 0.026, tz], tr, stature * 0.022, tr * 1.35, skinCol, "ankle" + flank, 8, SLOT_HIDE);
          mkSpike([tx, stature * 0.02, tz + tr * 1.55], tr * 0.56, bulk * 0.03, clawCol, "ankle" + flank, Math.PI * 0.56, 0, 0, 5, SLOT_GLOSS);
        }
      } else {
        const shoeBreadth = bulk * 0.074 * legGirth;
        mkLoft([[stature * 0.002, shoeBreadth * 1.06, bulk * 0.142, ankX, bulk * 0.048], [stature * 0.018, shoeBreadth * 1.08, bulk * 0.144, ankX, bulk * 0.048]], soleCol, "ankle" + flank, null, null, 14, 0, SLOT_CLOTH);
        for (const zShift of [-0.062, 0.002, 0.068, 0.132]) {
          mkSlab([ankX, stature * 0.009, zShift * bulk], shoeBreadth * 2.12, stature * 0.015, bulk * 0.024, inkCol, "ankle" + flank, 0, 0, 0, SLOT_CLOTH);
        }
        mkLoft([[stature * 0.018, shoeBreadth * 1.05, bulk * 0.14, ankX, bulk * 0.048], [stature * 0.04, shoeBreadth * 1.08, bulk * 0.142, ankX, bulk * 0.048]], ranger ? soleCol : snowWhite, "ankle" + flank, null, null, 14, 0, SLOT_CLOTH);
        mkBlob([ankX, stature * 0.068, bulk * 0.05], shoeBreadth * 1.02, stature * 0.056, bulk * 0.132, bootCol, "ankle" + flank, 12, SLOT_CLOTH);
        mkBlob([ankX, stature * 0.068, -0.044 * bulk], shoeBreadth * 0.96, stature * 0.046, bulk * 0.052, bootDark, "ankle" + flank, 10, SLOT_CLOTH);
        mkBlob([ankX, stature * 0.054, bulk * 0.152], shoeBreadth * 0.9, stature * 0.036, bulk * 0.046, ranger ? inkCol : snowWhite, "ankle" + flank, 10, ranger ? SLOT_GLOSS : SLOT_CLOTH);
        mkLoft([[stature * 0.088, shoeBreadth * 0.92, bulk * 0.076, ankX, bulk * 0.014], [stature * 0.124, shoeBreadth * 0.88, bulk * 0.072, ankX, bulk * 0.012]], ranger ? bootDark : snowWhite, "ankle" + flank, null, null, 12, 0, SLOT_CLOTH);
        const collarRim = new THREE.TorusGeometry(shoeBreadth * 0.84, bulk * 0.014, 6, 14);
        collarRim.rotateX(Math.PI / 2);
        addPiece(collarRim, new THREE.Matrix4().makeTranslation(ankX, stature * 0.124, bulk * 0.012), ranger ? hide : snowWhite, boneIx("ankle" + flank), 0, null, SLOT_CLOTH);
        mkSlab([ankX, stature * 0.106, bulk * 0.078], shoeBreadth * 0.96, stature * 0.068, bulk * 0.022, bootDark, "ankle" + flank, -0.34, 0, 0, SLOT_CLOTH);
        mkSlab([ankX, stature * 0.124, -0.058 * bulk], bulk * 0.02, stature * 0.032, bulk * 0.014, bootDark, "ankle" + flank, -0.25, 0, 0, SLOT_CLOTH);
        const laceCol = ranger ? inkCol : snowWhite;
        for (let li = 0; li < 3; li++) {
          const ly = (0.078 + li * 0.015) * stature;
          const lz = (0.122 - li * 0.026) * bulk;
          const lw = shoeBreadth * (0.58 - li * 0.04);
          mkSlab([ankX, ly, lz], lw * 1.85, stature * 0.008, bulk * 0.012, laceCol, "ankle" + flank, 0.25, 0, 0.28, SLOT_CLOTH);
          mkSlab([ankX, ly, lz], lw * 1.85, stature * 0.008, bulk * 0.012, laceCol, "ankle" + flank, 0.25, 0, -0.28, SLOT_CLOTH);
          const hookCol = ranger ? brass : steel;
          mkBlob([ankX - lw, ly, lz], bulk * 0.006, stature * 0.006, bulk * 0.006, hookCol, "ankle" + flank, 5, SLOT_METAL);
          mkBlob([ankX + lw, ly, lz], bulk * 0.006, stature * 0.006, bulk * 0.006, hookCol, "ankle" + flank, 5, SLOT_METAL);
          if (li === 2) {
            mkSlab([ankX - lw - bulk * 0.004, ly + stature * 0.008, lz - bulk * 0.004], bulk * 0.008, stature * 0.012, bulk * 0.01, hookCol, "ankle" + flank, 0, 0, 0.25, SLOT_METAL);
            mkSlab([ankX + lw + bulk * 0.004, ly + stature * 0.008, lz - bulk * 0.004], bulk * 0.008, stature * 0.012, bulk * 0.01, hookCol, "ankle" + flank, 0, 0, -0.25, SLOT_METAL);
          }
        }
        if (!ranger) {
          mkCord([[ankX + sg * (shoeBreadth * 0.98), stature * 0.044, bulk * 0.012], [ankX + sg * (shoeBreadth * 1.03), stature * 0.074, bulk * 0.064]], bulk * 0.01, snowWhite, "ankle" + flank, 4, 5, SLOT_CLOTH);
        }
      }
    }
    const skullScale = femme ? 0.94 : slender ? 0.96 : 1;
    const skullSpan = bulk * skullScale;
    const headY = stature * 1.64;
    const headZ = skullSpan * 0.015;
    mkBlob([0, headY, headZ], skullSpan * 0.2, stature * 0.21 * skullScale, skullSpan * 0.19, coat, "head", 18, SLOT_COAT);
    const manePts = [[-0.185, -0.05, 0.05, 0.07, 0.09], [0.185, -0.05, 0.05, 0.07, 0.09], [-0.172, -0.115, 0.065, 0.068, 0.084], [0.172, -0.115, 0.065, 0.068, 0.084], [-0.115, -0.165, 0.085, 0.072, 0.078], [0.115, -0.165, 0.085, 0.072, 0.078], [0, -0.182, 0.095, 0.088, 0.076], [-0.165, -0.105, -0.04, 0.072, 0.088], [0.165, -0.105, -0.04, 0.072, 0.088], [-0.09, -0.125, -0.115, 0.082, 0.09], [0.09, -0.125, -0.115, 0.082, 0.09], [0, -0.135, -0.128, 0.09, 0.088]];
    for (const [mx, my, mz, tiltX, tiltY] of manePts) {
      mkBlob([mx * skullSpan, headY + my * stature * skullScale, headZ + mz * skullSpan], tiltX * skullSpan, tiltY * stature * skullScale, tiltX * skullSpan, my < -0.13 ? coatShade : coat, "head", 10, SLOT_COAT);
    }
    for (const sg of [-1, 1]) {
      const cheekLocks = [{
        x: 0.21,
        y: -0.02,
        z: 0.062,
        r: 0.032,
        h: 0.088,
        rz: -sg * 1.18,
        rx: 0.12,
        col: coatLight
      }, {
        x: 0.204,
        y: -0.078,
        z: 0.072,
        r: 0.03,
        h: 0.094,
        rz: -sg * 1.42,
        rx: 0.16,
        col: coat
      }, {
        x: 0.172,
        y: -0.136,
        z: 0.078,
        r: 0.028,
        h: 0.086,
        rz: -sg * 1.88,
        rx: 0.2,
        col: coatShade
      }, {
        x: 0.194,
        y: 0.038,
        z: 0.082,
        r: 0.022,
        h: 0.068,
        rz: -sg * 2.55,
        rx: 0.18,
        col: coatLight
      }, {
        x: 0.184,
        y: -0.042,
        z: 0.104,
        r: 0.022,
        h: 0.064,
        rz: -sg * 2.75,
        rx: 0.24,
        col: coat
      }];
      for (const lk of cheekLocks) {
        mkFurLock([sg * lk.x * skullSpan, headY + lk.y * stature * skullScale, headZ + lk.z * skullSpan], lk.r * skullSpan, lk.h * stature * skullScale, lk.col, "head", lk.rx, 0, lk.rz, 5);
      }
    }
    for (let i = -2; i <= 2; i++) {
      const angle = i * 0.44;
      const mx = Math.sin(angle) * 0.188 * skullSpan;
      const mz = headZ - Math.cos(angle) * 0.174 * skullSpan;
      if (!spec.cap) {
        mkFurLock([mx, headY + (0.045 - Math.abs(i) * 0.014) * stature * skullScale, mz], skullSpan * 0.036, stature * 0.098 * skullScale, i % 2 === 0 ? coatLight : coat, "head", Math.PI + 0.36, 0, -i * 0.18, 5);
      }
      mkFurLock([mx * 0.94, headY - (0.072 + Math.abs(i) * 0.01) * stature * skullScale, mz + skullSpan * 0.01], skullSpan * 0.034, stature * 0.096 * skullScale, i % 2 === 0 ? coat : coatShade, "head", Math.PI + 0.28, 0, -i * 0.16, 5);
    }
    for (let i = -3; i <= 3; i++) {
      const angle = i * 0.34;
      const fx = Math.sin(angle) * 0.184 * skullSpan;
      const fz = headZ + Math.cos(angle) * 0.138 * skullSpan;
      const isCenter = Math.abs(i) <= 1;
      mkFurLock([fx, headY - (isCenter ? 0.205 : 0.192) * stature * skullScale, fz], (isCenter ? 0.032 : 0.026) * skullSpan, (isCenter ? 0.096 : 0.08) * stature * skullScale, i % 2 === 0 ? coat : coatShade, "head", Math.PI + 0.12, 0, i * 0.14, 5);
    }
    mkFurLock([0, headY - stature * 0.214 * skullScale, headZ + skullSpan * 0.156], skullSpan * 0.034, stature * 0.106 * skullScale, coatLight, "head", Math.PI - 0.06, 0, 0, 5);
    for (const sg of [-1, 1]) {
      mkFurLock([sg * 0.056 * skullSpan, headY - stature * 0.204 * skullScale, headZ + skullSpan * 0.148], skullSpan * 0.026, stature * 0.088 * skullScale, coat, "head", Math.PI - 0.04, 0, -sg * 0.16, 5);
    }
    if (!spec.cap) {
      const crestLocks = [{
        x: 0,
        y: 0.228,
        z: 0.052,
        r: 0.044,
        h: 0.115,
        rx: -0.35,
        rz: 0,
        col: coatLight
      }, {
        x: -0.052,
        y: 0.212,
        z: 0.038,
        r: 0.036,
        h: 0.092,
        rx: -0.3,
        rz: 0.28,
        col: coat
      }, {
        x: 0.052,
        y: 0.212,
        z: 0.038,
        r: 0.036,
        h: 0.092,
        rx: -0.3,
        rz: -0.28,
        col: coat
      }, {
        x: 0,
        y: 0.208,
        z: -0.028,
        r: 0.04,
        h: 0.096,
        rx: -0.68,
        rz: 0,
        col: coatShade
      }];
      for (const cl of crestLocks) {
        mkFurLock([cl.x * skullSpan, headY + cl.y * stature * skullScale, headZ + cl.z * skullSpan], cl.r * skullSpan, cl.h * stature * skullScale, cl.col, "head", cl.rx, 0, cl.rz, 5);
      }
    }
    const hornGain = femme ? 0.78 : 1;
    for (const sg of [-1, 1]) {
      const pts = [[sg * 0.112 * skullSpan, headY + stature * 0.155 * skullScale, headZ + skullSpan * 0.02], [sg * 0.14 * skullSpan, headY + (0.155 + hornGain * 0.072) * stature * skullScale, headZ + skullSpan * 0.028], [sg * 0.122 * skullSpan, headY + (0.155 + hornGain * 0.128) * stature * skullScale, headZ + skullSpan * 0.042]];
      mkCord(pts, skullSpan * 0.023 * hornGain, tuskCol, "head", 8, 7, SLOT_HIDE);
      const ring = new THREE.TorusGeometry(skullSpan * 0.025 * hornGain, skullSpan * 0.006 * hornGain, 6, 10);
      ring.rotateX(Math.PI / 2);
      addPiece(ring, new THREE.Matrix4().makeTranslation(sg * 0.118 * skullSpan, headY + stature * 0.172 * skullScale, headZ + skullSpan * 0.022), tuskTip, boneIx("head"), 0, null, SLOT_GLOSS);
      mkSpike([pts[2][0] - sg * 0.006 * skullSpan * hornGain, pts[2][1] + stature * 0.016 * skullScale * hornGain, pts[2][2] + skullSpan * 0.004], skullSpan * 0.017 * hornGain, stature * 0.042 * skullScale * hornGain, tuskTip, "head", 0.22, 0, sg * 0.34, 6, SLOT_GLOSS);
    }
    for (const sg of [-1, 1]) {
      mkBlob([sg * 0.214 * skullSpan, headY + stature * 0.02 * skullScale, headZ], skullSpan * 0.046, stature * 0.064 * skullScale, skullSpan * 0.04, skinCol, "head", 10, SLOT_HIDE);
      mkCord([[sg * 0.206 * skullSpan, headY + stature * 0.066 * skullScale, headZ + skullSpan * 0.01], [sg * 0.246 * skullSpan, headY + stature * 0.044 * skullScale, headZ + skullSpan * 0.002], [sg * 0.252 * skullSpan, headY + stature * 0.006 * skullScale, headZ + skullSpan * 0.006], [sg * 0.228 * skullSpan, headY - stature * 0.034 * skullScale, headZ + skullSpan * 0.014]], skullSpan * 0.011, skinPale, "head", 8, 5, SLOT_HIDE);
      mkBlob([sg * 0.223 * skullSpan, headY + stature * 0.018 * skullScale, headZ + skullSpan * 0.02], skullSpan * 0.024, stature * 0.038 * skullScale, skullSpan * 0.015, skinDeep, "head", 8, SLOT_HIDE);
      mkBlob([sg * 0.212 * skullSpan, headY + stature * 0.004 * skullScale, headZ + skullSpan * 0.028], skullSpan * 0.012, stature * 0.015 * skullScale, skullSpan * 0.012, skinPale, "head", 6, SLOT_HIDE);
      mkFurLock([sg * 0.205 * skullSpan, headY + stature * 0.062 * skullScale, headZ - skullSpan * 0.008], skullSpan * 0.018, stature * 0.052 * skullScale, coat, "head", -0.15, 0, -sg * 0.85, 5);
      mkFurLock([sg * 0.218 * skullSpan, headY - stature * 0.024 * skullScale, headZ - skullSpan * 0.014], skullSpan * 0.017, stature * 0.046 * skullScale, coatShade, "head", 0.15, 0, -sg * 1.15, 5);
    }
    mkBlob([0, headY - stature * 0.042 * skullScale, headZ + skullSpan * 0.14], skullSpan * 0.146, stature * 0.118 * skullScale, skullSpan * 0.088, skinPale, "head", 14, SLOT_HIDE);
    mkBlob([0, headY + stature * 0.044 * skullScale, headZ + skullSpan * 0.142], skullSpan * 0.144, stature * 0.078 * skullScale, skullSpan * 0.078, skinCol, "head", 14, SLOT_HIDE);
    mkCord([[-0.118 * skullSpan, headY + stature * 0.082 * skullScale, headZ + skullSpan * 0.17], [-0.056 * skullSpan, headY + stature * 0.094 * skullScale, headZ + skullSpan * 0.2], [0, headY + stature * 0.088 * skullScale, headZ + skullSpan * 0.204], [skullSpan * 0.056, headY + stature * 0.094 * skullScale, headZ + skullSpan * 0.2], [skullSpan * 0.118, headY + stature * 0.082 * skullScale, headZ + skullSpan * 0.17]], skullSpan * 0.015, skinCol, "head", 12, 6, SLOT_HIDE);
    for (const sg of [-1, 1]) {
      const browAng = femme ? -sg * 0.14 : sg * 0.1;
      const browY = headY + (femme ? 0.102 : 0.098) * stature * skullScale;
      mkSlab([sg * 0.064 * skullSpan, browY, headZ + skullSpan * 0.202], skullSpan * 0.068, (femme ? 0.014 : 0.02) * stature * skullScale, skullSpan * 0.018, coatLight, "head", 0.08, -sg * 0.2, browAng, SLOT_COAT);
    }
    mkBlob([0, headY - stature * 0.016 * skullScale, headZ + skullSpan * 0.202], skullSpan * 0.048, stature * 0.032 * skullScale, skullSpan * 0.044, skinCol, "head", 12, SLOT_HIDE);
    for (const sg of [-1, 1]) {
      mkBlob([sg * 0.018 * skullSpan, headY - stature * 0.022 * skullScale, headZ + skullSpan * 0.236], skullSpan * 0.009, stature * 0.007 * skullScale, skullSpan * 0.007, inkCol, "head", 6, SLOT_GLOSS);
    }
    for (const sg of [-1, 1]) {
      const ex = sg * 0.064 * skullSpan;
      const ey = headY + stature * 0.038 * skullScale;
      const ez = headZ + skullSpan * 0.186;
      mkBlob([ex, ey, ez], skullSpan * 0.044, stature * 0.037 * skullScale, skullSpan * 0.032, snowWhite, "head", 14, SLOT_GLOSS);
      mkBlob([ex, ey - stature * 0.001 * skullScale, ez + skullSpan * 0.022], skullSpan * 0.024, stature * 0.025 * skullScale, skullSpan * 0.014, irisCol, "head", 10, SLOT_GLOSS);
      mkBlob([ex, ey - stature * 0.001 * skullScale, ez + skullSpan * 0.028], skullSpan * 0.014, stature * 0.015 * skullScale, skullSpan * 0.01, inkCol, "head", 8, SLOT_GLOSS);
      mkBlob([ex + skullSpan * 0.009, ey + stature * 0.008 * skullScale, ez + skullSpan * 0.036], skullSpan * 0.007, stature * 0.007 * skullScale, skullSpan * 0.005, snowWhite, "head", 6, SLOT_GLOSS);
      const lid = new THREE.SphereGeometry(1, 12, 8, 0, Math.PI * 2, 0, Math.PI * (femme ? 0.34 : 0.4));
      lid.scale(skullSpan * 0.047, stature * 0.039 * skullScale, skullSpan * 0.036);
      addPiece(lid, new THREE.Matrix4().makeTranslation(ex, ey + stature * 0.007 * skullScale, ez + skullSpan * 0.002), skinCol, boneIx("head"), 0, null, SLOT_HIDE);
      mkCord([[ex - skullSpan * 0.041, ey + stature * 0.009 * skullScale, ez + skullSpan * 0.021], [ex, ey + stature * 0.015 * skullScale, ez + skullSpan * 0.035], [ex + skullSpan * 0.041, ey + stature * 0.009 * skullScale, ez + skullSpan * 0.021]], skullSpan * 0.0045, inkCol, "head", 8, 5, SLOT_GLOSS);
      if (femme) {
        mkCord([[ex + sg * 0.04 * skullSpan, ey + stature * 0.011 * skullScale, ez + skullSpan * 0.022], [ex + sg * 0.064 * skullSpan, ey + stature * 0.022 * skullScale, ez + skullSpan * 0.024]], skullSpan * 0.0045, inkCol, "head", 4, 4, SLOT_GLOSS);
      }
    }
    const lipY = headY - stature * 0.072 * skullScale;
    const lipZ = headZ + skullSpan * 0.2;
    const lipCol = femme ? skinDeep : skinCol;
    mkCord([[-0.082 * skullSpan, lipY + stature * 0.004 * skullScale, lipZ - skullSpan * 0.02], [0, lipY - stature * 0.008 * skullScale, lipZ + skullSpan * 0.028], [skullSpan * 0.086, lipY + stature * 0.012 * skullScale, lipZ - skullSpan * 0.018]], skullSpan * 0.0055, inkCol, "head", 10, 5, SLOT_GLOSS);
    const mouthDims = {
      y: lipY - jointPos.head[1],
      z: lipZ - jointPos.head[2],
      hw: skullSpan,
      h: stature * skullScale,
      lipCol: lipCol.getHex(),
      darkCol: inkCol.getHex()
    };
    if (spec.halo) {
      const halo = new THREE.TorusGeometry(skullSpan * 0.155, stature * 0.016 * skullScale, 10, 26);
      halo.rotateX(Math.PI / 2 - 0.06);
      addPiece(halo, new THREE.Matrix4().makeTranslation(0, headY + stature * 0.345 * skullScale, headZ + skullSpan * 0.01), brass, boneIx("head"), 0, null, SLOT_METAL);
    }
    if (spec.ninjaBand) {
      const nCol = toLinear(spec.ninjaColor || 0xE11D48);
      const band = new THREE.TorusGeometry(skullSpan * 0.194, stature * 0.028 * skullScale, 10, 24);
      band.rotateX(Math.PI / 2 - 0.12);
      addPiece(band, new THREE.Matrix4().makeTranslation(0, headY + stature * 0.118 * skullScale, headZ + skullSpan * 0.01), nCol, boneIx("head"), 0, null, SLOT_CLOTH);
      mkBlob([0, headY + stature * 0.11 * skullScale, headZ - skullSpan * 0.192], skullSpan * 0.032, stature * 0.028 * skullScale, skullSpan * 0.028, nCol, "head", 8, SLOT_CLOTH);
      for (const sg of [-1, 1]) {
        mkCord([[0, headY + stature * 0.105 * skullScale, headZ - skullSpan * 0.195], [sg * 0.06 * skullSpan, headY + stature * 0.055 * skullScale, headZ - skullSpan * 0.245], [sg * 0.1 * skullSpan, headY - stature * 0.02 * skullScale, headZ - skullSpan * 0.275]], skullSpan * 0.015, nCol, "head", 8, 5, SLOT_CLOTH);
      }
    } else if (spec.visor) {
      const band = new THREE.TorusGeometry(skullSpan * 0.194, stature * 0.026 * skullScale, 10, 24);
      band.rotateX(Math.PI / 2 - 0.14);
      addPiece(band, new THREE.Matrix4().makeTranslation(0, headY + stature * 0.118 * skullScale, headZ + skullSpan * 0.01), snowWhite, boneIx("head"), 0, null, SLOT_CLOTH);
      const brim = new THREE.CylinderGeometry(skullSpan * 0.155, skullSpan * 0.172, stature * 0.018 * skullScale, 14, 1, false, -Math.PI * 0.36, Math.PI * 0.72);
      addPiece(brim, new THREE.Matrix4().makeTranslation(0, headY + stature * 0.105 * skullScale, headZ + skullSpan * 0.138), snowWhite, boneIx("head"), 0, null, SLOT_GLOSS);
    } else if (spec.headband) {
      const band = new THREE.TorusGeometry(skullSpan * 0.192, stature * 0.026 * skullScale, 10, 24);
      band.rotateX(Math.PI / 2 - 0.12);
      addPiece(band, new THREE.Matrix4().makeTranslation(0, headY + stature * 0.122 * skullScale, headZ + skullSpan * 0.01), snowWhite, boneIx("head"), 0, null, SLOT_CLOTH);
    }
    if (spec.cap) {
      const capCol = toLinear(spec.capColor || 0x1F3050);
      const dome = new THREE.SphereGeometry(skullSpan * 0.206, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52);
      addPiece(dome, new THREE.Matrix4().makeTranslation(0, headY + stature * 0.092 * skullScale, headZ), capCol, boneIx("head"), 0, null, SLOT_CLOTH);
      mkBlob([0, headY + stature * 0.298 * skullScale, headZ], skullSpan * 0.018, stature * 0.012 * skullScale, skullSpan * 0.018, ranger ? brass : capCol, "head", 6, ranger ? SLOT_METAL : SLOT_CLOTH);
      const visor = new THREE.CylinderGeometry(skullSpan * 0.156, skullSpan * 0.172, stature * 0.02 * skullScale, 14, 1, false, -Math.PI * 0.35, Math.PI * 0.7);
      addPiece(visor, new THREE.Matrix4().makeTranslation(0, headY + stature * 0.102 * skullScale, headZ + skullSpan * 0.138), ranger ? inkCol : capCol, boneIx("head"), 0, null, ranger ? SLOT_GLOSS : SLOT_CLOTH);
      if (ranger) {
        const cord = new THREE.TorusGeometry(skullSpan * 0.198, stature * 0.01 * skullScale, 6, 20);
        cord.rotateX(Math.PI / 2 - 0.04);
        addPiece(cord, new THREE.Matrix4().makeTranslation(0, headY + stature * 0.124 * skullScale, headZ + skullSpan * 0.008), brass, boneIx("head"), 0, null, SLOT_METAL);
        mkBlob([0, headY + stature * 0.176 * skullScale, headZ + skullSpan * 0.188], skullSpan * 0.03, stature * 0.034 * skullScale, skullSpan * 0.014, brass, "head", 8, SLOT_METAL);
      }
    }
    if (spec.shades) {
      for (const sg of [-1, 1]) {
        mkSlab([sg * 0.066 * skullSpan, headY + stature * 0.032 * skullScale, headZ + skullSpan * 0.232], skullSpan * 0.102, stature * 0.066 * skullScale, skullSpan * 0.018, inkCol, "head", 0, 0, 0, SLOT_GLOSS);
        if (spec.boss) {
          mkSlab([sg * 0.066 * skullSpan, headY + stature * 0.068 * skullScale, headZ + skullSpan * 0.236], skullSpan * 0.106, stature * 0.012 * skullScale, skullSpan * 0.012, brass, "head", 0, 0, 0, SLOT_METAL);
        }
      }
      mkSlab([0, headY + stature * 0.042 * skullScale, headZ + skullSpan * 0.232], skullSpan * 0.044, stature * 0.015 * skullScale, skullSpan * 0.015, spec.boss ? brass : inkCol, "head", 0, 0, 0, SLOT_METAL);
    }
    if (spec.scar) {
      mkSlab([-0.065 * skullSpan, headY + stature * 0.068 * skullScale, headZ + skullSpan * 0.214], skullSpan * 0.012, stature * 0.072 * skullScale, skullSpan * 0.012, toLinear(0x7C2D3E), "head", 0, 0, 0.38, SLOT_HIDE);
    }
    pieces.sort((amt, bn) => amt.mat - bn.mat);
    const posBuf = [];
    const norBuf = [];
    const colBuf = [];
    const jointIdxList = [];
    const jointWgtList = [];
    const groups = [];
    const scratchPos = new THREE.Vector3();
    const scratchLocal = new THREE.Vector3();
    const scratchNor = new THREE.Vector3();
    const scratchCol = new THREE.Color();
    const normalMat = new THREE.Matrix3();
    const bakeVertexTint = (dstCol, srcCol, wpos, lpos, nrm, piece) => {
      dstCol.copy(srcCol);
      const mat = piece.mat;
      if (mat === SLOT_GLOSS || mat === SLOT_METAL) {
        const fine = clampTo(0.95 + nrm.y * 0.05, 0.9, 1.02);
        dstCol.multiplyScalar(fine);
        return;
      }
      const nrmY = clampTo(nrm.y, -1, 1);
      const ankX = Math.abs(wpos.x);
      const posY = wpos.y / Math.max(0.01, stature);
      const rXZ = Math.hypot(wpos.x, wpos.z);
      let occl = 0;
      if (posY > 1.36 && posY < 1.56 && rXZ < bulk * 0.165) {
        const napeBand = 1 - Math.abs(posY - 1.46) / 0.1;
        const sinkBias = clampTo((0.35 - nrmY) * 1.15, 0.15, 1);
        occl = Math.max(occl, clampTo(napeBand * sinkBias * 0.42, 0, 0.42));
      }
      if (posY > 1.2 && posY < 1.44 && ankX > shoulderHalf * 0.58 && ankX < shoulderHalf * 1.12 && Math.abs(wpos.z) < bulk * 0.13) {
        const pitFadeY = 1 - Math.abs(posY - 1.32) / 0.12;
        const pitFadeX = 1 - Math.abs(ankX - shoulderHalf * 0.85) / (shoulderHalf * 0.27);
        occl = Math.max(occl, clampTo(pitFadeY * pitFadeX * 0.36, 0, 0.36));
      }
      if (posY > 0.36 && posY < 0.88 && ankX < hipHalf * 0.88 && Math.abs(wpos.z) < bulk * 0.14) {
        const innerThigh = 1 - ankX / Math.max(0.01, hipHalf * 0.88);
        const forkGain = posY > 0.68 ? 1 : 0.55;
        occl = Math.max(occl, clampTo(innerThigh * forkGain * 0.34, 0, 0.34));
      }
      if (posY < 0.11) {
        occl = Math.max(occl, clampTo((1 - posY / 0.11) * 0.22, 0, 0.22));
      }
      if (mat === SLOT_COAT) {
        const underShade = clampTo(-nrmY * 0.26, 0, 0.26);
        let chillMix = clampTo(underShade + occl, 0, 0.52);
        let frostMix = clampTo((nrmY - 0.18) * 0.26, 0, 0.22);
        if (piece.meta && piece.meta.isTuft && piece.meta.tuftLen > 0.001) {
          const tipMix = clampTo(lpos.y / piece.meta.tuftLen + 0.5, 0, 1);
          chillMix = clampTo(chillMix + (1 - tipMix) * 0.3, 0, 0.58);
          frostMix = clampTo(frostMix + Math.pow(tipMix, 1.4) * 0.24, 0, 0.34);
        }
        if (chillMix > 0.001) {
          dstCol.lerp(aoCool, chillMix);
          dstCol.multiplyScalar(1 - chillMix * 0.2);
        }
        if (frostMix > 0.001) {
          dstCol.lerp(snowCrown, frostMix);
        }
      } else if (mat === SLOT_HIDE) {
        const underShade = clampTo(-nrmY * 0.22, 0, 0.22);
        const chillMix = clampTo(underShade + occl * 0.85, 0, 0.42);
        if (chillMix > 0.001) {
          dstCol.lerp(aoCool, chillMix * 0.55);
          dstCol.multiplyScalar(1 - chillMix * 0.24);
        }
        if (nrmY > 0.25) {
          dstCol.lerp(snowCrown, clampTo((nrmY - 0.25) * 0.14, 0, 0.1));
        }
      } else {
        const tone = clampTo(1 + nrmY * 0.08 - occl * 0.32, 0.72, 1.06);
        dstCol.multiplyScalar(tone);
        if (occl > 0.02) {
          dstCol.lerp(aoCool, occl * 0.16);
        }
      }
      dstCol.r = clampTo(dstCol.r, 0, 1);
      dstCol.g = clampTo(dstCol.g, 0, 1);
      dstCol.b = clampTo(dstCol.b, 0, 1);
    };
    let vCount = 0;
    let openSlot = -1;
    let runStart = 0;
    for (let pIdx = 0; pIdx < pieces.length; pIdx++) {
      const piece = pieces[pIdx];
      if (piece.mat !== openSlot) {
        if (openSlot >= 0 && vCount > runStart) {
          groups.push([runStart, vCount - runStart, openSlot]);
        }
        openSlot = piece.mat;
        runStart = vCount;
      }
      const partGeo = piece.geo.index ? piece.geo.toNonIndexed() : piece.geo;
      const posBuf2 = partGeo.attributes.position;
      const norAttr = partGeo.attributes.normal;
      normalMat.getNormalMatrix(piece.matrix);
      for (let vi = 0; vi < posBuf2.count; vi++) {
        scratchLocal.fromBufferAttribute(posBuf2, vi);
        scratchPos.copy(scratchLocal).applyMatrix4(piece.matrix);
        scratchNor.fromBufferAttribute(norAttr, vi).applyMatrix3(normalMat);
        if (scratchNor.lengthSq() > 1e-10) scratchNor.normalize();else scratchNor.set(0, 1, 0);
        bakeVertexTint(scratchCol, piece.color, scratchPos, scratchLocal, scratchNor, piece);
        posBuf.push(scratchPos.x, scratchPos.y, scratchPos.z);
        norBuf.push(scratchNor.x, scratchNor.y, scratchNor.z);
        colBuf.push(scratchCol.r, scratchCol.g, scratchCol.b);
        if (piece.transition && piece.child) {
          const blendT = clampTo((scratchPos.y - piece.transition[0]) / (piece.transition[1] - piece.transition[0]), 0, 1);
          jointIdxList.push(piece.bone, piece.child, 0, 0);
          jointWgtList.push(1 - blendT, blendT, 0, 0);
        } else {
          jointIdxList.push(piece.bone, 0, 0, 0);
          jointWgtList.push(1, 0, 0, 0);
        }
      }
      vCount += posBuf2.count;
    }
    if (openSlot >= 0 && vCount > runStart) {
      groups.push([runStart, vCount - runStart, openSlot]);
    }
    const skinGeo = new THREE.BufferGeometry();
    skinGeo.setAttribute("position", new THREE.Float32BufferAttribute(posBuf, 3));
    skinGeo.setAttribute("normal", new THREE.Float32BufferAttribute(norBuf, 3));
    skinGeo.setAttribute("color", new THREE.Float32BufferAttribute(colBuf, 3));
    skinGeo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(jointIdxList, 4));
    skinGeo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(jointWgtList, 4));
    for (let gi = 0; gi < groups.length; gi++) {
      skinGeo.addGroup(groups[gi][0], groups[gi][1], groups[gi][2]);
    }
    skinGeo.computeBoundingSphere();
    const boneObjs = BONES.map(name => {
      const bn = new THREE.Bone();
      bn.name = name;
      return bn;
    });
    for (let ix = 0; ix < BONES.length; ix++) {
      const jointName = BONES[ix];
      const parIx = BONE_PARENT[ix];
      const ownPt = jointPos[jointName];
      const upPt = parIx >= 0 ? jointPos[BONES[parIx]] : [0, 0, 0];
      boneObjs[ix].position.set(ownPt[0] - upPt[0], ownPt[1] - upPt[1], ownPt[2] - upPt[2]);
      if (parIx >= 0) boneObjs[parIx].add(boneObjs[ix]);
    }
    const skel = new THREE.Skeleton(boneObjs);
    const bodyMesh = new THREE.SkinnedMesh(skinGeo, this.materials());
    Object.assign(bodyMesh, {
      castShadow: true,
      receiveShadow: true,
      frustumCulled: false
    });
    bodyMesh.add(boneObjs[0]);
    bodyMesh.bind(skel);
    const inkMesh = new THREE.SkinnedMesh(skinGeo, this.inkMat());
    inkMesh.bind(skel);
    inkMesh.frustumCulled = false;
    bodyMesh.add(inkMesh);
    const map = {};
    boneObjs.forEach(bn => {
      map[bn.name] = bn;
    });
    const mouthGroup = new THREE.Group();
    mouthGroup.position.set(0, mouthDims.y, mouthDims.z);
    const lowerCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.062 * mouthDims.hw, -0.014 * mouthDims.h, -0.012 * mouthDims.hw), new THREE.Vector3(0, -0.022 * mouthDims.h, mouthDims.hw * 0.022), new THREE.Vector3(mouthDims.hw * 0.064, -0.011 * mouthDims.h, -0.01 * mouthDims.hw)]);
    const lowerLipMesh = new THREE.Mesh(new THREE.TubeGeometry(lowerCurve, 10, mouthDims.hw * 0.011, 6, false), new THREE.MeshStandardMaterial({
      color: mouthDims.lipCol,
      roughness: 0.58,
      metalness: 0.04
    }));
    const mouthGapMesh = new THREE.Mesh(new THREE.SphereGeometry(mouthDims.hw * 0.036, 10, 8), new THREE.MeshBasicMaterial({
      color: 0x131720
    }));
    mouthGapMesh.scale.set(1.45, 0.02, 0.35);
    mouthGapMesh.position.set(0, -0.011 * mouthDims.h, mouthDims.hw * 0.014);
    mouthGapMesh.visible = false;
    mouthGroup.add(mouthGapMesh, lowerLipMesh);
    map.head.add(mouthGroup);
    return {
      mesh: bodyMesh,
      bones: map,
      mouth: {
        group: mouthGroup,
        lower: lowerLipMesh,
        gap: mouthGapMesh,
        h: mouthDims.h
      },
      rest: {
        hipsY: map.hips.position.y
      }
    };
  }
};
class YetiRig {
  constructor(spec) {
    const built = Humanoid.create(spec);
    this.mesh = built.mesh;
    this.b = built.bones;
    this.mouth = built.mouth;
    if (U.hasDOM()) {
      if (!YetiRig.shadow) {
        YetiRig.shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.95).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({
          map: Tex.radial("feet", "rgba(0,0,0,.55)", "rgba(0,0,0,0)"),
          transparent: true,
          depthWrite: false
        }));
      }
      this.shadow = YetiRig.shadow.clone();
      this.shadow.position.y = 0.024;
      built.mesh.add(this.shadow);
    }
    this.hipsY = built.rest.hipsY;
    this.phase = Math.random() * 6;
    this.blend = 0;
    this.dead = 0;
    this.deathDir = 1;
    this.aim = 0;
    this.air = 0;
    this.swim = 0;
    this.guard = 0;
    this.lean = 0;
    this.mixer = new THREE.AnimationMixer(this.mesh);
    this.mixActions = {};
    this.activeMixSlot = null;
  }
  playMixamo(slot, dt, loop = true) {
    if (typeof MixamoAnim === "undefined" || !MixamoAnim.clips[slot]) {
      if (this.activeMixSlot) {
        this.mixActions[this.activeMixSlot]?.stop();
        this.activeMixSlot = null;
      }
      return false;
    }
    if (!this.mixActions[slot]) {
      const clipAct = this.mixer.clipAction(MixamoAnim.clips[slot]);
      clipAct.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
      clipAct.clampWhenFinished = !loop;
      this.mixActions[slot] = clipAct;
    }
    if (this.activeMixSlot !== slot) {
      const next = this.mixActions[slot];
      next.reset().play();
      if (this.activeMixSlot && this.mixActions[this.activeMixSlot]) {
        this.mixActions[this.activeMixSlot].crossFadeTo(next, 0.16, false);
      }
      this.activeMixSlot = slot;
    }
    this.mixer.update(dt);
    return true;
  }
  animate(dt, sg) {
    const bn = this.b;
    const clock = sg.t ?? 0;
    if (this.shadow) this.shadow.visible = !sg.air && !sg.swim;
    if (typeof MixamoAnim !== "undefined" && !sg.dead && (!sg.aim && !(sg.reloadT > 0) && !(sg.eatT > 0) || MixamoAnim.overrideClip)) {
      let slot = null;
      let loop = true;
      if (MixamoAnim.overrideClip && sg.isPlayer) slot = MixamoAnim.overrideClip;else if ((sg.punchT || 0) > 0.001) {
        slot = ["jab", "cross", "hook"][sg.punchCombo || 0];
        loop = false;
      } else if (sg.air) {
        slot = "jump";
        loop = false;
      } else if (sg.boxGuard) slot = "box_idle";else slot = null;
      if (slot && this.playMixamo(slot, dt, loop)) return;
    }
    const velo = sg.speed ?? 0;
    const stride = clampTo((velo - 1.2) / 6.2, 0, 1);
    const strideFreq = velo > 0.15 ? 4.4 + velo * 1.15 : 0;
    this.phase += dt * strideFreq;
    this.blend += ((velo > 0.2 ? 1 : 0) - this.blend) * easeRate(10, dt);
    this.aim += ((sg.aim ? 1 : 0) - this.aim) * easeRate(16, dt);
    this.air += ((sg.air ? 1 : 0) - this.air) * easeRate(12, dt);
    this.swim += ((sg.swim ? 1 : 0) - this.swim) * easeRate(5, dt);
    this.guard += ((sg.boxGuard ? 1 : 0) - this.guard) * easeRate(14, dt);
    const cycle = sg.phase !== undefined ? sg.phase : this.phase;
    const mv = sg.blend !== undefined ? sg.blend : this.blend;
    const sinP = Math.sin(cycle);
    const cosP = Math.cos(cycle);
    const sin2P = Math.sin(cycle * 2);
    const idleShare = 1 - mv;
    const breathe = Math.sin(clock * 2) * 0.032;
    const weightShift = Math.sin(clock * 0.85) * 0.065 * idleShare;
    const headScan = Math.sin(clock * 0.52) * Math.pow(Math.abs(Math.sin(clock * 0.26)), 0.6) * 0.32 * idleShare;
    const hipSwing = blendTo(0.46, 0.96, stride) * mv;
    const armSwingL = -sinP * hipSwing - idleShare * 0.14;
    const armSwingR = sinP * hipSwing + idleShare * 0.11;
    bn.hipL.rotation.set(armSwingL, -0.14 * idleShare, idleShare * 0.075 + mv * 0.035);
    bn.hipR.rotation.set(armSwingR, idleShare * 0.16, -0.075 * idleShare - mv * 0.035);
    const kneePeak = blendTo(0.62, 1.48, stride) * mv;
    const kneeL = Math.pow(Math.max(0, cosP), 0.85) * kneePeak + Math.max(0, -sinP) * 0.18 * mv + idleShare * 0.16 + mv * 0.05;
    const kneeR = Math.pow(Math.max(0, -cosP), 0.85) * kneePeak + Math.max(0, sinP) * 0.18 * mv + idleShare * 0.1 + mv * 0.05;
    bn.kneeL.rotation.set(kneeL, 0, 0);
    bn.kneeR.rotation.set(kneeR, 0, 0);
    bn.ankleL.rotation.set(-kneeL * 0.34 + sinP * 0.24 * mv - idleShare * 0.04, 0, 0);
    bn.ankleR.rotation.set(-kneeR * 0.34 - sinP * 0.24 * mv - idleShare * 0.06, 0, 0);
    const armSwing = blendTo(0.48, 1.15, stride) * mv;
    const armOut = blendTo(0.14, 0.15, stride) + breathe * 0.7;
    const shRoll = Math.sin(clock * 1.15) * 0.045 * idleShare;
    bn.shoulderL.rotation.set(sinP * armSwing + (0.06 + shRoll) * idleShare, -sinP * 0.1 * mv + idleShare * 0.08, armOut + idleShare * 0.06);
    bn.shoulderR.rotation.set(-sinP * armSwing + (-0.08 - shRoll) * idleShare, -sinP * 0.1 * mv - idleShare * 0.08, -armOut - idleShare * 0.06);
    const baseElbow = blendTo(0.18, 1.25, stride) * mv + idleShare * 0.34 + mv * 0.14;
    bn.elbowL.rotation.set(-baseElbow - Math.max(0, -sinP) * blendTo(0.25, 0.48, stride) * mv + Math.sin(clock * 1.4) * 0.04 * idleShare, 0, idleShare * 0.08);
    bn.elbowR.rotation.set(-baseElbow - Math.max(0, sinP) * blendTo(0.25, 0.48, stride) * mv - Math.sin(clock * 1.4 + 1) * 0.04 * idleShare, 0, -0.08 * idleShare);
    bn.wristL.rotation.set(cosP * 0.14 * mv + idleShare * 0.08, 0, Math.sin(clock * 1.7) * 0.05 * idleShare);
    bn.wristR.rotation.set(-cosP * 0.14 * mv + idleShare * 0.08, 0, -Math.sin(clock * 1.7) * 0.05 * idleShare);
    const squash = sg.landSquash || 0;
    const bounce = (Math.abs(cosP) * blendTo(0.032, 0.085, stride) - blendTo(0.012, 0.035, stride)) * mv;
    bn.hips.position.y = this.hipsY + bounce - squash * 0.11 - idleShare * 0.025 + breathe * 0.25 * idleShare;
    bn.hips.rotation.set(squash * 0.14 + idleShare * 0.03, sinP * blendTo(0.12, 0.2, stride) * mv + (0.14 + weightShift) * idleShare, sinP * 0.055 * mv + weightShift * 0.65);
    bn.spine.rotation.set(blendTo(0.04, 0.24, stride) * mv + breathe * 1.2 + squash * 0.12 - idleShare * 0.02, -sinP * blendTo(0.09, 0.18, stride) * mv - idleShare * 0.08, -sin2P * 0.02 * mv - weightShift * 0.35);
    bn.chest.rotation.set(breathe * 0.9, -sinP * blendTo(0.08, 0.16, stride) * mv - idleShare * 0.06, 0);
    bn.neck.rotation.set(-blendTo(0, 0.1, stride) * mv + idleShare * 0.02, headScan * 0.35, 0);
    bn.head.rotation.set(-blendTo(0, 0.14, stride) * mv + (sg.look || 0) - idleShare * 0.04 + Math.sin(clock * 1.3) * 0.025 * idleShare, headScan * 0.65, Math.sin(clock * 0.7) * 0.04 * idleShare);
    if (squash > 0.01) {
      bn.kneeL.rotation.x += squash * 0.55;
      bn.kneeR.rotation.x += squash * 0.55;
      bn.hipL.rotation.x -= squash * 0.3;
      bn.hipR.rotation.x -= squash * 0.3;
    }
    const airShare = sg.airForce !== undefined ? sg.airForce : this.air;
    if (airShare > 0.01) {
      const amt = airShare;
      const vy = sg.vy !== undefined ? sg.vy : 2;
      const lift = clampTo((vy + 2) / 8, 0, 1);
      bn.hipL.rotation.x = blendTo(bn.hipL.rotation.x, blendTo(-0.25, -0.95, lift), amt);
      bn.hipR.rotation.x = blendTo(bn.hipR.rotation.x, blendTo(-0.1, 0.35, lift), amt);
      bn.kneeL.rotation.x = blendTo(bn.kneeL.rotation.x, blendTo(0.45, 1.45, lift), amt);
      bn.kneeR.rotation.x = blendTo(bn.kneeR.rotation.x, blendTo(0.25, 0.85, lift), amt);
      bn.ankleL.rotation.x = blendTo(bn.ankleL.rotation.x, 0.35, amt);
      bn.ankleR.rotation.x = blendTo(bn.ankleR.rotation.x, 0.25, amt);
      bn.shoulderL.rotation.x = blendTo(bn.shoulderL.rotation.x, blendTo(-0.35, -1.15, lift), amt);
      bn.shoulderR.rotation.x = blendTo(bn.shoulderR.rotation.x, blendTo(-0.25, -0.65, lift), amt);
      bn.shoulderL.rotation.z = blendTo(bn.shoulderL.rotation.z, 0.65, amt);
      bn.shoulderR.rotation.z = blendTo(bn.shoulderR.rotation.z, -0.65, amt);
      bn.elbowL.rotation.x = blendTo(bn.elbowL.rotation.x, -0.75, amt);
      bn.elbowR.rotation.x = blendTo(bn.elbowR.rotation.x, -0.85, amt);
      bn.spine.rotation.x = blendTo(bn.spine.rotation.x, blendTo(0.08, 0.22, lift), amt);
    }
    const swimShare = this.swim;
    if (swimShare > 0.01) {
      const swimPhase = clock * 4.5;
      const paddle = Math.sin(swimPhase) * 1.4;
      bn.hips.rotation.x = blendTo(bn.hips.rotation.x, 1.35, swimShare);
      bn.spine.rotation.x = blendTo(bn.spine.rotation.x, 0.08, swimShare);
      bn.head.rotation.x = blendTo(bn.head.rotation.x, -0.85, swimShare);
      bn.shoulderL.rotation.x = blendTo(bn.shoulderL.rotation.x, -Math.PI + paddle, swimShare);
      bn.shoulderR.rotation.x = blendTo(bn.shoulderR.rotation.x, -Math.PI - paddle, swimShare);
      bn.hipL.rotation.x = blendTo(bn.hipL.rotation.x, Math.sin(swimPhase * 1.8) * 0.45, swimShare);
      bn.hipR.rotation.x = blendTo(bn.hipR.rotation.x, -Math.sin(swimPhase * 1.8) * 0.45, swimShare);
    }
    const jabTime = sg.punchT || 0;
    const guardShare = sg.guardForce !== undefined ? sg.guardForce : this.guard;
    const brawlShare = Math.max(guardShare, jabTime > 0.001 ? 1 : 0);
    if (brawlShare > 0.01 && this.aim < 0.5) {
      const gwt = brawlShare;
      const bob = Math.sin(clock * 7.5) * 0.032 * gwt;
      const sway = Math.cos(clock * 3.8) * 0.06 * gwt;
      bn.hips.position.y -= gwt * 0.055 - bob;
      bn.hips.rotation.y = blendTo(bn.hips.rotation.y, 0.48, gwt);
      bn.spine.rotation.x = blendTo(bn.spine.rotation.x, 0.18, gwt);
      bn.spine.rotation.z = blendTo(bn.spine.rotation.z, sway, gwt);
      bn.chest.rotation.y = blendTo(bn.chest.rotation.y, -0.18, gwt);
      bn.head.rotation.y = blendTo(bn.head.rotation.y, -0.28, gwt);
      bn.hipL.rotation.x = blendTo(bn.hipL.rotation.x, -0.34, gwt);
      bn.hipR.rotation.x = blendTo(bn.hipR.rotation.x, 0.24, gwt);
      bn.kneeL.rotation.x = blendTo(bn.kneeL.rotation.x, 0.48, gwt);
      bn.kneeR.rotation.x = blendTo(bn.kneeR.rotation.x, 0.36, gwt);
      bn.shoulderL.rotation.set(blendTo(bn.shoulderL.rotation.x, -1.08 + bob * 1.8, gwt), blendTo(bn.shoulderL.rotation.y, -0.35, gwt), blendTo(bn.shoulderL.rotation.z, 0.26, gwt));
      bn.elbowL.rotation.set(blendTo(bn.elbowL.rotation.x, -1.55, gwt), 0, 0);
      bn.shoulderR.rotation.set(blendTo(bn.shoulderR.rotation.x, -0.96 - bob * 1.8, gwt), blendTo(bn.shoulderR.rotation.y, 0.4, gwt), blendTo(bn.shoulderR.rotation.z, -0.24, gwt));
      bn.elbowR.rotation.set(blendTo(bn.elbowR.rotation.x, -1.78, gwt), 0, 0);
      if (jabTime > 0.001) {
        const snap = jabTime < 0.22 ? -(jabTime / 0.22) * 0.25 : jabTime < 0.52 ? Math.sin((jabTime - 0.22) / 0.3 * Math.PI * 0.5) : Math.cos((jabTime - 0.52) / 0.48 * Math.PI * 0.5);
        const reach = Math.max(0, snap);
        const windup = Math.max(0, -snap);
        const combo = sg.punchCombo || 0;
        if (combo === 0) {
          bn.chest.rotation.y = blendTo(bn.chest.rotation.y, -0.58, reach);
          bn.hips.rotation.y = blendTo(bn.hips.rotation.y, 0.22, reach);
          bn.shoulderL.rotation.x = blendTo(bn.shoulderL.rotation.x, -1.58, reach) + windup * 0.35;
          bn.shoulderL.rotation.y = blendTo(bn.shoulderL.rotation.y, -0.18, reach);
          bn.shoulderL.rotation.z = blendTo(bn.shoulderL.rotation.z, 0.06, reach);
          bn.elbowL.rotation.x = blendTo(bn.elbowL.rotation.x, -0.08, reach);
          bn.wristL.rotation.y = -0.6 * reach;
        } else if (combo === 1) {
          bn.hips.rotation.y = blendTo(bn.hips.rotation.y, -0.36, reach) + windup * 0.45;
          bn.chest.rotation.y = blendTo(bn.chest.rotation.y, 0.68, reach) - windup * 0.4;
          bn.spine.rotation.x += reach * 0.12;
          bn.shoulderR.rotation.x = blendTo(bn.shoulderR.rotation.x, -1.62, reach) + windup * 0.45;
          bn.shoulderR.rotation.y = blendTo(bn.shoulderR.rotation.y, 0.16, reach);
          bn.shoulderR.rotation.z = blendTo(bn.shoulderR.rotation.z, -0.06, reach);
          bn.elbowR.rotation.x = blendTo(bn.elbowR.rotation.x, -0.06, reach);
          bn.wristR.rotation.y = reach * 0.65;
        } else {
          bn.hips.position.y -= windup * 0.06;
          bn.hips.rotation.y = blendTo(bn.hips.rotation.y, -0.52, reach) + windup * 0.55;
          bn.chest.rotation.y = blendTo(bn.chest.rotation.y, 0.82, reach) - windup * 0.5;
          bn.shoulderR.rotation.x = blendTo(bn.shoulderR.rotation.x, -1.85, reach) + windup * 0.75;
          bn.shoulderR.rotation.z = blendTo(bn.shoulderR.rotation.z, -0.78, reach);
          bn.elbowR.rotation.x = blendTo(bn.elbowR.rotation.x, -1.15, reach);
        }
      }
    }
    const wp = sg.weapon || "pistol";
    const isLong = wp === "rifle" || wp === "shotgun" || wp === "smg";
    const kick = (sg.recoil || 0) * (wp === "shotgun" ? 0.38 : wp === "pistol" ? 0.24 : 0.16);
    if (sg.reloadT > 0) {
      const p = clampTo(1 - sg.reloadT / 1.05, 0, 1);
      const ss = clock => {
        const ctr = clampTo(clock, 0, 1);
        return ctr * ctr * (3 - ctr * 2);
      };
      const cant = p < 0.2 ? ss(p / 0.2) : p > 0.8 ? 1 - ss((p - 0.8) / 0.2) : 1;
      const slapJolt = p > 0.48 && p < 0.6 ? Math.sin((p - 0.48) / 0.12 * Math.PI) * 0.11 : 0;
      const rackJolt = p > 0.66 && p < 0.8 ? Math.sin((p - 0.66) / 0.14 * Math.PI) * 0.14 : 0;
      bn.chest.rotation.y = blendTo(0.18, 0.34, cant);
      bn.head.rotation.x = cant * 0.22;
      bn.head.rotation.y = -0.18 * cant;
      bn.shoulderR.rotation.set(blendTo(-1.25, -0.78, cant) - slapJolt - rackJolt * 0.6, blendTo(0.2, 0.48, cant), blendTo(0.1, 0.28, cant));
      bn.elbowR.rotation.set(blendTo(-0.28, -0.92, cant) + slapJolt * 0.5, 0, 0);
      bn.wristR.rotation.set(cant * 0.12, -0.25 * cant, cant * 0.58);
      let lShX, lShY, lShZ, lElX;
      if (p < 0.26) {
        const k = ss(p / 0.26);
        lShX = blendTo(-1.2, -0.18, k);
        lShY = blendTo(-0.42, 0.18, k);
        lShZ = blendTo(-0.45, 0.24, k);
        lElX = blendTo(-0.25, -0.62, k);
      } else if (p < 0.56) {
        const k = ss((p - 0.26) / 0.3);
        const slap = p > 0.46 ? Math.sin((p - 0.46) / 0.1 * Math.PI) * 0.18 : 0;
        lShX = blendTo(-0.18, -0.92, k) - slap;
        lShY = blendTo(0.18, -0.52, k);
        lShZ = blendTo(0.24, -0.56, k);
        lElX = blendTo(-0.62, -1.08, k) - slap * 0.6;
      } else if (p < 0.8) {
        const k = ss((p - 0.56) / 0.1);
        const pull = p > 0.64 ? Math.sin((p - 0.64) / 0.16 * Math.PI) : 0;
        lShX = blendTo(-0.92, -1.18, k) + pull * 0.22;
        lShY = blendTo(-0.52, -0.44, k);
        lShZ = blendTo(-0.56, -0.42, k) + pull * 0.16;
        lElX = blendTo(-1.08, -0.78, k) - pull * 0.52;
      } else {
        const k = ss((p - 0.8) / 0.2);
        lShX = blendTo(-1.18, isLong ? -1.24 : -1.36, k);
        lShY = blendTo(-0.44, isLong ? -0.52 : -0.46, k);
        lShZ = blendTo(-0.42, isLong ? -0.48 : -0.52, k);
        lElX = blendTo(-0.78, isLong ? -0.32 : -0.2, k);
      }
      bn.shoulderL.rotation.set(lShX, lShY, lShZ);
      bn.elbowL.rotation.set(lElX, 0, 0);
      bn.wristL.rotation.set(cant * 0.25, 0, -0.35 * cant);
    } else if (this.aim > 0.01) {
      const amt = this.aim;
      const pitch = (sg.aimPitch || 0) + kick;
      if (isLong) {
        bn.chest.rotation.y = blendTo(bn.chest.rotation.y, 0.42, amt);
        bn.head.rotation.y = blendTo(bn.head.rotation.y, -0.36, amt);
        bn.head.rotation.z = blendTo(bn.head.rotation.z, 0.05, amt);
        bn.shoulderR.rotation.set(blendTo(bn.shoulderR.rotation.x, -0.82 - pitch, amt), blendTo(bn.shoulderR.rotation.y, 0.24, amt), blendTo(bn.shoulderR.rotation.z, 0.06, amt));
        bn.elbowR.rotation.x = blendTo(bn.elbowR.rotation.x, -0.75 + kick * 0.45, amt);
        bn.shoulderL.rotation.set(blendTo(bn.shoulderL.rotation.x, -1.12 - pitch, amt), blendTo(bn.shoulderL.rotation.y, -0.34, amt), blendTo(bn.shoulderL.rotation.z, -0.36, amt));
        bn.elbowL.rotation.x = blendTo(bn.elbowL.rotation.x, -0.24, amt);
      } else {
        bn.chest.rotation.y = blendTo(bn.chest.rotation.y, 0.2, amt);
        bn.head.rotation.y = blendTo(bn.head.rotation.y, -0.16, amt);
        bn.shoulderR.rotation.set(blendTo(bn.shoulderR.rotation.x, -1.39 - pitch, amt), blendTo(bn.shoulderR.rotation.y, 0.24, amt), blendTo(bn.shoulderR.rotation.z, 0.16, amt));
        bn.elbowR.rotation.x = blendTo(bn.elbowR.rotation.x, -0.18 + kick * 0.4, amt);
        bn.shoulderL.rotation.set(blendTo(bn.shoulderL.rotation.x, -1.36 - pitch, amt), blendTo(bn.shoulderL.rotation.y, -0.46, amt), blendTo(bn.shoulderL.rotation.z, -0.52, amt));
        bn.elbowL.rotation.x = blendTo(bn.elbowL.rotation.x, -0.2, amt);
      }
    } else if (wp !== "fist" && sg.isPlayer && !sg.air && !sg.swim) {
      if (isLong) {
        bn.shoulderR.rotation.set(blendTo(bn.shoulderR.rotation.x, -0.42, 0.8), 0.14, -0.12);
        bn.elbowR.rotation.x = blendTo(bn.elbowR.rotation.x, -0.78, 0.8);
        bn.shoulderL.rotation.set(blendTo(bn.shoulderL.rotation.x, -0.48, 0.8), -0.46, -0.26);
        bn.elbowL.rotation.x = blendTo(bn.elbowL.rotation.x, -0.82, 0.8);
      } else {
        bn.shoulderR.rotation.x = blendTo(bn.shoulderR.rotation.x, -0.32, 0.75);
        bn.elbowR.rotation.x = blendTo(bn.elbowR.rotation.x, -0.45, 0.75);
      }
    }
    if (sg.eatT > 0) {
      const munch = Math.sin(clock * 7.5) * 0.5 + 0.5;
      bn.shoulderR.rotation.set(-1.35 - munch * 0.18, 0.28, -0.22);
      bn.elbowR.rotation.set(-1.55 - munch * 0.14, 0, 0);
      bn.head.rotation.x = -0.08 + munch * 0.1;
    }
    if (sg.sit) {
      bn.hips.position.y = this.hipsY - 0.36;
      bn.hips.rotation.set(-0.08, 0, 0);
      bn.hipL.rotation.set(-1.42, 0.08, 0.06);
      bn.hipR.rotation.set(-1.42, -0.08, -0.06);
      bn.kneeL.rotation.set(1.42, 0, 0);
      bn.kneeR.rotation.set(1.42, 0, 0);
      bn.ankleL.rotation.set(0.05, 0, 0);
      bn.ankleR.rotation.set(0.05, 0, 0);
      bn.spine.rotation.set(-0.08, Math.sin(clock * 0.6) * 0.04, 0);
      bn.shoulderL.rotation.set(-0.28, 0.12, 0.16);
      bn.shoulderR.rotation.set(-0.28, -0.12, -0.16);
      bn.elbowL.rotation.set(-0.78, 0, 0);
      bn.elbowR.rotation.set(-0.78, 0, 0);
      bn.head.rotation.set(-0.04, Math.sin(clock * 0.55) * 0.34, Math.sin(clock * 0.4) * 0.04);
    }
    if (sg.handsUp) {
      bn.shoulderL.rotation.set(-0.2, 0, 2.5);
      bn.shoulderR.rotation.set(-0.2, 0, -2.5);
      bn.elbowL.rotation.x = -0.55;
      bn.elbowR.rotation.x = -0.55;
    }
    const deadTarget = sg.dead ? 1 : 0;
    this.dead += (deadTarget - this.dead) * easeRate(sg.dead ? 5 : 20, dt);
    const deadShare = this.dead;
    if (deadShare > 0.001) {
      const dir = this.deathDir;
      bn.hips.position.y = blendTo(bn.hips.position.y, 0.18, deadShare);
      bn.hips.rotation.x = blendTo(bn.hips.rotation.x, dir * -Math.PI / 2, deadShare);
      bn.spine.rotation.x = blendTo(bn.spine.rotation.x, 0, deadShare);
      bn.chest.rotation.y = blendTo(bn.chest.rotation.y, 0.2, deadShare);
      bn.head.rotation.y = blendTo(bn.head.rotation.y, 0.6, deadShare);
      bn.shoulderL.rotation.z = blendTo(bn.shoulderL.rotation.z, 1.2, deadShare);
      bn.shoulderR.rotation.z = blendTo(bn.shoulderR.rotation.z, -1.1, deadShare);
    }
    if (this.mouth) {
      const speech = clampTo(sg.talkAmt || 0, 0, 1);
      this.mouth.lower.position.y = -speech * 0.022 * this.mouth.h;
      this.mouth.gap.visible = speech > 0.06;
      if (speech > 0.06) {
        this.mouth.gap.scale.set(1.25 + speech * 0.35, 0.14 + speech * 0.62, 0.35);
        this.mouth.gap.position.y = (-0.01 - speech * 0.008) * this.mouth.h;
      }
    }
  }
}
function buildSidearm(weaponKind = "pistol") {
  const gunGroup = new THREE.Group();
  const barrelMat = new THREE.MeshStandardMaterial({
    color: 0x1B1C20,
    roughness: 0.35,
    metalness: 0.8
  });
  const len = weaponKind === "smg" ? 0.34 : 0.22;
  const upperRcv = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, len), barrelMat);
  upperRcv.position.set(0, 0.02, len / 2 - 0.03);
  const handleBox = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.11, 0.05), barrelMat);
  handleBox.position.set(0, -0.03, 0);
  handleBox.rotation.x = 0.25;
  gunGroup.add(upperRcv, handleBox);
  if (weaponKind === "smg") {
    const clipBox = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.13, 0.035), barrelMat);
    clipBox.position.set(0, -0.05, 0.1);
    gunGroup.add(clipBox);
  }
  gunGroup.position.set(0, -0.1, 0.03);
  gunGroup.rotation.x = Math.PI / 2;
  gunGroup.userData.muzzle = new THREE.Object3D();
  gunGroup.userData.muzzle.position.set(0, 0.02, len - 0.02);
  gunGroup.add(gunGroup.userData.muzzle);
  gunGroup.traverse(o => {
    if (o.isMesh) o.castShadow = true;
  });
  return gunGroup;
}
