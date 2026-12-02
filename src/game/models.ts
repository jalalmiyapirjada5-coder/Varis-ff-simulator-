import * as THREE from 'three';
import { CharacterId, CHARACTERS, WeaponId, WEAPONS } from '../types/game';
import {
  createConcreteWallTexture,
  createGrassGroundTexture,
  createSoftContactShadowTexture,
  groundHeightAt,
  ISLAND_RADIUS,
} from './worldMaterials';

export interface CharacterRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headGroup: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  weaponMount: THREE.Group;
  parachuteGroup: THREE.Group;
  helmetMesh: THREE.Mesh;
  vestMesh: THREE.Mesh;
  hitTargetHead: THREE.Mesh;
  hitTargetBody: THREE.Mesh;
}

export interface BuildingCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
}

/**
 * Builds a 6-part composite weapon model (receiver, barrel, stock, grip, mag, optic/accent).
 */
export function createWeaponModel(weaponId: WeaponId): THREE.Group {
  const spec = WEAPONS[weaponId];
  const group = new THREE.Group();

  const gunMetal = new THREE.MeshStandardMaterial({
    color: 0x22252a,
    metalness: 0.85,
    roughness: 0.28,
  });
  const finishMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.color),
    metalness: 0.55,
    roughness: 0.35,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.accentColor),
    emissive: new THREE.Color(spec.accentColor),
    emissiveIntensity: 0.25,
    metalness: 0.4,
    roughness: 0.45,
  });
  const gripMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    metalness: 0.1,
    roughness: 0.82,
  });

  if (weaponId === 'pan') {
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.28, 10), gripMat);
    handle.rotation.x = Math.PI / 2;
    handle.position.set(0, 0, 0.1);
    const panRim = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.16, 0.04, 18), gunMetal);
    panRim.rotation.x = Math.PI / 2;
    panRim.position.set(0, 0, 0.34);
    const trim = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.014, 8, 18), accentMat);
    trim.position.set(0, 0, 0.34);
    group.add(handle, panRim, trim);
    return group;
  }

  const len = weaponId === 'awm' ? 0.95 : weaponId === 'mp40' ? 0.48 : weaponId === 'm1887' ? 0.68 : 0.72;

  // Receiver
  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.1, len * 0.48), finishMat);
  receiver.position.set(0, 0.03, len * 0.16);
  receiver.castShadow = true;

  // Barrel
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.018, 0.02, len * 0.56, 10),
    gunMetal,
  );
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.055, len * 0.56);
  barrel.castShadow = true;

  // Stock
  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.09, len * 0.28), gripMat);
  stock.position.set(0, 0.01, -len * 0.14);

  // Pistol grip
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.12, 0.055), gripMat);
  grip.rotation.x = -0.3;
  grip.position.set(0, -0.06, 0.03);

  // Magazine
  const mag = new THREE.Mesh(
    new THREE.BoxGeometry(0.04, weaponId === 'mp40' ? 0.2 : 0.15, 0.055),
    accentMat,
  );
  mag.rotation.x = weaponId === 'ak47' ? 0.25 : 0.08;
  mag.position.set(0, -0.08, len * 0.22);

  group.add(receiver, barrel, stock, grip, mag);

  // Optic / Scope for AWM & SCAR/AK
  if (weaponId === 'awm' || weaponId === 'scar' || weaponId === 'ak47') {
    const scopeTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.028, weaponId === 'awm' ? 0.28 : 0.14, 12),
      gunMetal,
    );
    scopeTube.rotation.x = Math.PI / 2;
    scopeTube.position.set(0, 0.115, len * 0.18);
    const lens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.022, 0.01, 12),
      accentMat,
    );
    lens.rotation.x = Math.PI / 2;
    lens.position.set(0, 0.115, len * 0.18 + (weaponId === 'awm' ? 0.14 : 0.07));
    group.add(scopeTube, lens);
  }

  return group;
}

/**
 * Builds a composite 10+ part articulated 3D character with bottom-center ground pivot,
 * distinct roughness/metalness per layer, backpack, tactical vest, visor, helmet, and parachute.
 */
export function createCharacterModel(
  characterId: CharacterId,
  weaponId: WeaponId,
  isEnemy = false,
): CharacterRig {
  const spec = CHARACTERS[characterId];
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const jacketColor = isEnemy ? 0x991b1b : spec.jacketColor;
  const accentColor = isEnemy ? 0xfacc15 : spec.accentColor;

  const jacketMat = new THREE.MeshStandardMaterial({
    color: jacketColor,
    roughness: 0.72,
    metalness: 0.15,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.85,
    metalness: 0.05,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: 0x09090b,
    roughness: 0.45,
    metalness: 0.35,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: new THREE.Color(accentColor),
    emissiveIntensity: 0.18,
    roughness: 0.3,
    metalness: 0.7,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: spec.skinColor,
    roughness: 0.65,
    metalness: 0.02,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: spec.hairColor,
    roughness: 0.8,
    metalness: 0.05,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: spec.visorColor,
    emissive: new THREE.Color(spec.visorColor),
    emissiveIntensity: 0.55,
    roughness: 0.15,
    metalness: 0.9,
  });

  // Contact shadow disc grounded at y = 0.02
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(1.15, 1.15),
    new THREE.MeshBasicMaterial({
      map: createSoftContactShadowTexture(),
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    }),
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.03;
  root.add(shadowPlane);

  // Legs (pivoted at hip y = 0.88)
  const makeLeg = (side: -1 | 1) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.14, 0.88, 0);
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.34, 6, 10), pantsMat);
    thigh.position.y = -0.24;
    thigh.castShadow = true;
    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.32, 6, 10), pantsMat);
    shin.position.y = -0.62;
    shin.castShadow = true;
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.28), bootMat);
    boot.position.set(0, -0.81, 0.04);
    boot.castShadow = true;
    leg.add(thigh, shin, boot);
    return leg;
  };
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);
  bodyPivot.add(leftLeg, rightLeg);

  // Torso + Tactical Jacket + Vest + Backpack
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.58, 0.28), jacketMat);
  torso.position.y = 1.18;
  torso.castShadow = true;
  bodyPivot.add(torso);

  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.3), accentMat);
  belt.position.y = 0.92;
  bodyPivot.add(belt);

  const vestMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.55,
    metalness: 0.45,
  });
  const vestMesh = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.38, 0.33), vestMat);
  vestMesh.position.y = 1.22;
  vestMesh.visible = false;
  bodyPivot.add(vestMesh);

  // Tactical Backpack
  const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.42, 0.16), bootMat);
  backpack.position.set(0, 1.22, -0.22);
  backpack.castShadow = true;
  const packTrim = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.06, 0.17), accentMat);
  packTrim.position.set(0, 1.35, -0.225);
  bodyPivot.add(backpack, packTrim);

  // Head Group (pivoted at neck y = 1.48)
  const headGroup = new THREE.Group();
  headGroup.position.y = 1.5;
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.1, 10), skinMat);
  neck.position.y = 0.03;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.175, 16, 14), skinMat);
  head.position.y = 0.2;
  head.castShadow = true;
  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.185, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hairMat,
  );
  hair.position.y = 0.21;
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.07, 0.12), visorMat);
  visor.position.set(0, 0.21, 0.13);

  const helmetMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    metalness: 0.72,
    roughness: 0.3,
  });
  const helmetMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.205, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
    helmetMat,
  );
  helmetMesh.position.y = 0.22;
  helmetMesh.visible = false;

  // Invisible simplified raycast target for crisp headshot detection
  const hitTargetHead = new THREE.Mesh(
    new THREE.SphereGeometry(0.26, 8, 8),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  hitTargetHead.position.y = 0.21;
  hitTargetHead.userData.hitZone = 'head';

  headGroup.add(neck, head, hair, visor, helmetMesh, hitTargetHead);
  bodyPivot.add(headGroup);

  // Body hit target
  const hitTargetBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.62, 1.38, 0.45),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  hitTargetBody.position.y = 0.78;
  hitTargetBody.userData.hitZone = 'body';
  bodyPivot.add(hitTargetBody);

  // Arms
  const makeArm = (side: -1 | 1) => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.31, 1.4, 0);
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 10), accentMat);
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.24, 6, 8), jacketMat);
    upper.position.y = -0.18;
    upper.castShadow = true;
    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.24, 6, 8), skinMat);
    forearm.position.set(0, -0.42, 0.08);
    forearm.rotation.x = -0.45;
    arm.add(shoulder, upper, forearm);
    return arm;
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  const weaponMount = new THREE.Group();
  weaponMount.position.set(0, -0.48, 0.2);
  weaponMount.rotation.x = 0.12;
  weaponMount.add(createWeaponModel(weaponId));
  rightArm.add(weaponMount);

  bodyPivot.add(leftArm, rightArm);

  // Parachute canopy (hidden except during skydive/chute phase)
  const parachuteGroup = new THREE.Group();
  parachuteGroup.position.set(0, 2.35, 0);
  const canopyMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.6,
    metalness: 0.1,
    side: THREE.DoubleSide,
  });
  const canopy = new THREE.Mesh(
    new THREE.SphereGeometry(1.55, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.42),
    canopyMat,
  );
  canopy.scale.set(1.2, 0.65, 0.9);
  canopy.position.y = 0.9;
  const cordMat = new THREE.LineBasicMaterial({ color: 0xe2e8f0 });
  const cordGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-1.1, 0.95, 0),
    new THREE.Vector3(-0.2, -0.9, 0),
    new THREE.Vector3(1.1, 0.95, 0),
    new THREE.Vector3(0.2, -0.9, 0),
  ]);
  const cords = new THREE.LineSegments(cordGeo, cordMat);
  parachuteGroup.add(canopy, cords);
  parachuteGroup.visible = false;
  root.add(parachuteGroup);

  return {
    root,
    bodyPivot,
    headGroup,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    weaponMount,
    parachuteGroup,
    helmetMesh,
    vestMesh,
    hitTargetHead,
    hitTargetBody,
  };
}

/**
 * Composite C-130 Tactical Cargo Plane (fuselage, cockpit, high wings, 4 nacelles + propellers, tail fin).
 */
export function createCargoPlane(): { group: THREE.Group; propellers: THREE.Mesh[] } {
  const group = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.7, roughness: 0.35 });
  const wingMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.65, roughness: 0.4 });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xf97316,
    emissiveIntensity: 0.25,
    roughness: 0.4,
    metalness: 0.3,
  });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.9, roughness: 0.12 });

  const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.5, 16, 16), hullMat);
  fuselage.rotation.x = Math.PI / 2;
  const nose = new THREE.Mesh(new THREE.SphereGeometry(1.65, 14, 12), hullMat);
  nose.scale.set(1, 0.95, 1.4);
  nose.position.z = 8.1;
  const cockpit = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.8, 1.9), glassMat);
  cockpit.position.set(0, 0.75, 7.6);
  const wings = new THREE.Mesh(new THREE.BoxGeometry(22, 0.35, 3.4), wingMat);
  wings.position.set(0, 1.2, 0.8);
  const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.4, 4.2, 2.8), stripeMat);
  tailFin.position.set(0, 2.4, -7.1);
  const tailWing = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.28, 1.8), wingMat);
  tailWing.position.set(0, 1.1, -7.2);

  group.add(fuselage, nose, cockpit, wings, tailFin, tailWing);

  const propellers: THREE.Mesh[] = [];
  [-7.2, -3.8, 3.8, 7.2].forEach((xPos) => {
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.36, 2.2, 10), hullMat);
    pod.rotation.x = Math.PI / 2;
    pod.position.set(xPos, 0.95, 2.1);
    const prop = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.18, 0.08), stripeMat);
    prop.position.set(xPos, 0.95, 3.25);
    group.add(pod, prop);
    propellers.push(prop);
  });

  return { group, propellers };
}

/**
 * Builds Bermuda-inspired multi-part buildings (Clock Tower / Warehouse / Compound)
 * grounded cleanly at groundHeightAt(x, z).
 */
export function createIslandBuildings(
  scene: THREE.Scene,
  maxAnisotropy: number,
): { colliders: BuildingCollider[]; meshes: THREE.Object3D[] } {
  const colliders: BuildingCollider[] = [];
  const meshes: THREE.Object3D[] = [];

  const wallTex = createConcreteWallTexture(maxAnisotropy, '#9a9387');
  const darkTex = createConcreteWallTexture(maxAnisotropy, '#475569');
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.88, metalness: 0.05 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.65, metalness: 0.2 });
  const steelMat = new THREE.MeshStandardMaterial({ map: darkTex, roughness: 0.45, metalness: 0.65 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4, metalness: 0.5 });

  const specs: Array<{ x: number; z: number; w: number; d: number; h: number; kind: 'tower' | 'warehouse' | 'house' }> = [
    { x: 0, z: -26, w: 10, d: 10, h: 14, kind: 'tower' }, // Clock Tower centerpiece
    { x: -38, z: 12, w: 14, d: 10, h: 6.5, kind: 'warehouse' }, // Factory Hangar
    { x: 36, z: 18, w: 12, d: 11, h: 6.2, kind: 'warehouse' },
    { x: -24, z: -48, w: 9, d: 8, h: 5.2, kind: 'house' },
    { x: 28, z: -44, w: 9, d: 9, h: 5.4, kind: 'house' },
    { x: -52, z: -28, w: 10, d: 8, h: 5.0, kind: 'house' },
    { x: 54, z: -18, w: 10, d: 9, h: 5.5, kind: 'house' },
    { x: 0, z: 48, w: 13, d: 9, h: 6.0, kind: 'warehouse' },
    { x: -45, z: 54, w: 9, d: 8, h: 5.0, kind: 'house' },
    { x: 46, z: 55, w: 9, d: 9, h: 5.2, kind: 'house' },
    { x: -78, z: 4, w: 10, d: 9, h: 5.6, kind: 'house' },
    { x: 78, z: 6, w: 11, d: 9, h: 5.8, kind: 'warehouse' },
  ];

  specs.forEach((s) => {
    const g = new THREE.Group();
    const gy = groundHeightAt(s.x, s.z);
    g.position.set(s.x, gy - 0.5, s.z); // embed foundation 0.5m into slope so nothing floats

    if (s.kind === 'tower') {
      const base = new THREE.Mesh(new THREE.BoxGeometry(s.w, 6, s.d), wallMat);
      base.position.y = 3;
      base.castShadow = true;
      base.receiveShadow = true;

      const shaft = new THREE.Mesh(new THREE.BoxGeometry(s.w * 0.66, 8, s.d * 0.66), wallMat);
      shaft.position.y = 10;
      shaft.castShadow = true;
      shaft.receiveShadow = true;

      const spire = new THREE.Mesh(new THREE.ConeGeometry(s.w * 0.52, 4.5, 4), roofMat);
      spire.rotation.y = Math.PI / 4;
      spire.position.y = 16.2;
      spire.castShadow = true;

      const clockFace = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.25, 16), trimMat);
      clockFace.rotation.x = Math.PI / 2;
      clockFace.position.set(0, 12.2, s.d * 0.34);

      g.add(base, shaft, spire, clockFace);
    } else if (s.kind === 'warehouse') {
      const body = new THREE.Mesh(new THREE.BoxGeometry(s.w, s.h, s.d), steelMat);
      body.position.y = s.h / 2;
      body.castShadow = true;
      body.receiveShadow = true;

      const roof = new THREE.Mesh(new THREE.BoxGeometry(s.w + 0.8, 0.6, s.d + 0.8), roofMat);
      roof.position.y = s.h + 0.3;
      roof.castShadow = true;

      const band = new THREE.Mesh(new THREE.BoxGeometry(s.w + 0.2, 0.45, s.d + 0.2), trimMat);
      band.position.y = s.h - 0.6;
      g.add(body, roof, band);
    } else {
      const body = new THREE.Mesh(new THREE.BoxGeometry(s.w, s.h, s.d), wallMat);
      body.position.y = s.h / 2;
      body.castShadow = true;
      body.receiveShadow = true;

      const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(s.w, s.d) * 0.74, 2.6, 4), roofMat);
      roof.rotation.y = Math.PI / 4;
      roof.position.y = s.h + 1.3;
      roof.castShadow = true;

      const door = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.4, 0.3), steelMat);
      door.position.set(0, 1.2, s.d / 2 + 0.05);

      g.add(body, roof, door);
    }

    scene.add(g);
    meshes.push(g);
    colliders.push({
      minX: s.x - s.w / 2,
      maxX: s.x + s.w / 2,
      minZ: s.z - s.d / 2,
      maxZ: s.z + s.d / 2,
      height: gy + s.h,
    });
  });

  // Add tactical shipping containers for mid-map gunfight cover
  const containerColors = [0xb91c1c, 0x1d4ed8, 0x047857, 0xd97706];
  const containerSpots = [
    { x: -16, z: 8, rot: 0.2 },
    { x: 18, z: -8, rot: -0.35 },
    { x: -12, z: -12, rot: 1.1 },
    { x: 14, z: 22, rot: 0.4 },
    { x: -28, z: 32, rot: -0.5 },
    { x: 30, z: -20, rot: 0.8 },
  ];
  containerSpots.forEach((c, idx) => {
    const mat = new THREE.MeshStandardMaterial({
      color: containerColors[idx % containerColors.length],
      roughness: 0.55,
      metalness: 0.55,
    });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(6.2, 2.9, 2.6), mat);
    const gy = groundHeightAt(c.x, c.z);
    mesh.position.set(c.x, gy + 1.35, c.z);
    mesh.rotation.y = c.rot;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    meshes.push(mesh);
    // Approximate AABB collider
    const hw = Math.abs(Math.cos(c.rot)) * 3.1 + Math.abs(Math.sin(c.rot)) * 1.3;
    const hd = Math.abs(Math.sin(c.rot)) * 3.1 + Math.abs(Math.cos(c.rot)) * 1.3;
    colliders.push({
      minX: c.x - hw,
      maxX: c.x + hw,
      minZ: c.z - hd,
      maxZ: c.z + hd,
      height: gy + 2.9,
    });
  });

  return { colliders, meshes };
}

/**
 * Builds island terrain, surrounding ocean water, sandy perimeter, and InstancedMesh pine trees & rocks.
 */
export function createIslandEnvironment(
  scene: THREE.Scene,
  maxAnisotropy: number,
  buildingColliders: BuildingCollider[],
): { treeColliders: Array<{ x: number; z: number; r: number }> } {
  // 1. Island terrain mesh
  const size = ISLAND_RADIUS * 2.2;
  const terrainGeo = new THREE.PlaneGeometry(size, size, 96, 96);
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);
  const cGrass = new THREE.Color(0x6c8c4a);
  const cHill = new THREE.Color(0x527337);
  const cSand = new THREE.Color(0xd6be8a);

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = groundHeightAt(x, z);
    posAttr.setY(i, y);

    const dist = Math.hypot(x, z);
    const col = dist > 122 ? cSand : y > 4.2 ? cHill : cGrass;
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const groundTex = createGrassGroundTexture(maxAnisotropy);
  const terrainMat = new THREE.MeshStandardMaterial({
    map: groundTex,
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  scene.add(terrainMesh);

  // 2. Ocean water plane extending to horizon
  const oceanGeo = new THREE.PlaneGeometry(1400, 1400);
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanMat = new THREE.MeshStandardMaterial({
    color: 0x0c4a6e,
    roughness: 0.18,
    metalness: 0.65,
  });
  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
  oceanMesh.position.y = -0.35;
  scene.add(oceanMesh);

  // 3. InstancedMesh Trees (95 trees) & Rocks (50 rocks)
  const treeCount = 95;
  const trunkGeo = new THREE.CylinderGeometry(0.24, 0.38, 3.6, 8);
  trunkGeo.translate(0, 1.8, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.9, metalness: 0.05 });

  const crownGeo = new THREE.ConeGeometry(2.1, 4.8, 9);
  crownGeo.translate(0, 5.1, 0);
  const crownMat = new THREE.MeshStandardMaterial({ color: 0x2f6b2e, roughness: 0.85, metalness: 0.05 });

  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const crownInst = new THREE.InstancedMesh(crownGeo, crownMat, treeCount);
  trunkInst.castShadow = true;
  crownInst.castShadow = true;
  crownInst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  const treeColliders: Array<{ x: number; z: number; r: number }> = [];

  let placed = 0;
  let attempt = 0;
  while (placed < treeCount && attempt < 600) {
    attempt++;
    const angle = (attempt * 2.39996) % (Math.PI * 2);
    const radius = 18 + ((attempt * 37) % 108);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;

    const insideBuilding = buildingColliders.some(
      (b) => x > b.minX - 3.5 && x < b.maxX + 3.5 && z > b.minZ - 3.5 && z < b.maxZ + 3.5,
    );
    if (insideBuilding) continue;

    const y = groundHeightAt(x, z);
    if (y < 0.4) continue;

    const scale = 0.85 + ((attempt * 13) % 30) / 100;
    dummy.position.set(x, y - 0.15, z);
    dummy.rotation.set(0, angle, 0);
    dummy.scale.set(scale, scale, scale);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(placed, dummy.matrix);
    crownInst.setMatrixAt(placed, dummy.matrix);

    tint.setHSL(0.28 + ((attempt % 7) - 3) * 0.012, 0.45, 0.3 + (attempt % 5) * 0.03);
    crownInst.setColorAt(placed, tint);

    treeColliders.push({ x, z, r: 0.5 * scale });
    placed++;
  }
  trunkInst.count = placed;
  crownInst.count = placed;
  trunkInst.instanceMatrix.needsUpdate = true;
  crownInst.instanceMatrix.needsUpdate = true;
  if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  crownInst.computeBoundingSphere();
  scene.add(trunkInst, crownInst);

  // Rocks InstancedMesh
  const rockCount = 48;
  const rockGeo = new THREE.DodecahedronGeometry(1.15, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.85, metalness: 0.12 });
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  rockInst.castShadow = true;
  rockInst.receiveShadow = true;

  for (let i = 0; i < rockCount; i++) {
    const a = (i * 1.97) % (Math.PI * 2);
    const rad = 22 + ((i * 53) % 104);
    const x = Math.cos(a) * rad;
    const z = Math.sin(a) * rad;
    const y = groundHeightAt(x, z);
    const s = 0.7 + (i % 5) * 0.25;
    dummy.position.set(x, y + 0.35 * s, z);
    dummy.rotation.set(i * 0.4, i * 0.9, 0);
    dummy.scale.set(s * 1.3, s * 0.85, s);
    dummy.updateMatrix();
    rockInst.setMatrixAt(i, dummy.matrix);
    tint.setScalar(0.55 + (i % 4) * 0.08);
    rockInst.setColorAt(i, tint);
  }
  rockInst.instanceMatrix.needsUpdate = true;
  if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
  rockInst.computeBoundingSphere();
  scene.add(rockInst);

  return { treeColliders };
}

/**
 * Curved hexagonal tactical Gloo Wall shield.
 */
export function createGlooWallMesh(): THREE.Group {
  const g = new THREE.Group();
  const iceMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.35,
    roughness: 0.22,
    metalness: 0.3,
    transparent: true,
    opacity: 0.88,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.4,
    metalness: 0.75,
  });

  const panel = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.25, 0.28), iceMat);
  panel.position.y = 1.12;
  panel.castShadow = true;
  panel.receiveShadow = true;

  const topRail = new THREE.Mesh(new THREE.BoxGeometry(3.55, 0.14, 0.34), frameMat);
  topRail.position.y = 2.25;
  const botRail = new THREE.Mesh(new THREE.BoxGeometry(3.55, 0.18, 0.38), frameMat);
  botRail.position.y = 0.09;

  g.add(panel, topRail, botRail);
  return g;
}
