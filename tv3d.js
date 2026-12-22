import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const canvas = document.getElementById('tvCanvas');
if (canvas) init();

function init() {
  const W = 720, H = 600; // 内部渲染分辨率，CSS 按比例缩放到 .tv
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(W, H, false);
  renderer.setClearAlpha(0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, W / H, 0.1, 100);
  camera.position.set(2.25, 0.62, 6.9);
  camera.lookAt(0, 0.05, 0);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env;
  pmrem.dispose();

  const hemi = new THREE.HemisphereLight(0xffffff, 0x8b94a0, 0.55);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xfff2e6, 1.8);
  key.position.set(3.2, 5.2, 4.6);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -3.2;
  key.shadow.camera.right = 3.2;
  key.shadow.camera.top = 3.2;
  key.shadow.camera.bottom = -3.2;
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 18;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xe8f0ff, 0.2);
  fill.position.set(-4, 2, 2);
  scene.add(fill);
  // 背后的轮廓光：转过去时能看清机壳的厚度和尾段收窄
  const rim = new THREE.DirectionalLight(0xdfe8ff, 0.65);
  rim.position.set(-3, 2.5, -4.5);
  scene.add(rim);

  // 柔和的椭圆投影：比真实阴影更干净，也不会在浅色页面上出现方块边缘
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = shadowCanvas.height = 256;
  const sctx = shadowCanvas.getContext('2d');
  const sg = sctx.createRadialGradient(128, 128, 8, 128, 128, 124);
  sg.addColorStop(0, 'rgba(70,40,55,0.36)');
  sg.addColorStop(0.45, 'rgba(70,40,55,0.15)');
  sg.addColorStop(1, 'rgba(70,40,55,0)');
  sctx.fillStyle = sg;
  sctx.fillRect(0, 0, 256, 256);
  const shadowTex = new THREE.CanvasTexture(shadowCanvas);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(4.5, 3.5),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0.05, -1.385, -0.05);
  scene.add(ground);

  // 极细的注塑颗粒：老电视的 ABS 壳不是镜面，表面有肉眼勉强可见的纹理
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = roughCanvas.height = 256;
  const rctx = roughCanvas.getContext('2d');
  rctx.fillStyle = '#f1f1f1';
  rctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 14000; i++) {
    const v = 222 + Math.floor(Math.random() * 34);
    rctx.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')';
    rctx.fillRect(Math.random() * 256, Math.random() * 256, 1, 1);
  }
  const roughTex = new THREE.CanvasTexture(roughCanvas);
  roughTex.wrapS = roughTex.wrapT = THREE.RepeatWrapping;
  roughTex.repeat.set(3, 3);

  // 大尺度的褪色/色差：老塑料不可能是一整块均匀的纯色
  const toneCanvas = document.createElement('canvas');
  toneCanvas.width = toneCanvas.height = 512;
  const tctx = toneCanvas.getContext('2d');
  tctx.fillStyle = '#ffffff';
  tctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 54; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 50 + Math.random() * 110;
    const g = tctx.createRadialGradient(x, y, 0, x, y, r);
    const a = 0.018 + Math.random() * 0.03;
    g.addColorStop(0, 'rgba(96,58,46,' + a + ')');
    g.addColorStop(1, 'rgba(96,58,46,0)');
    tctx.fillStyle = g;
    tctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const toneTex = new THREE.CanvasTexture(toneCanvas);
  toneTex.wrapS = toneTex.wrapT = THREE.RepeatWrapping;
  toneTex.colorSpace = THREE.SRGBColorSpace;

  // 粗糙度的大尺度不匀：让高光在机壳上断开，避免整块塑料均匀反光
  const mottleCanvas = document.createElement('canvas');
  mottleCanvas.width = mottleCanvas.height = 512;
  const mctx = mottleCanvas.getContext('2d');
  mctx.fillStyle = '#b4b4b4';
  mctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 70; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 40 + Math.random() * 130;
    const g = mctx.createRadialGradient(x, y, 0, x, y, r);
    const lighter = Math.random() > 0.5;
    g.addColorStop(0, lighter ? 'rgba(230,230,230,0.16)' : 'rgba(120,120,120,0.16)');
    g.addColorStop(1, lighter ? 'rgba(230,230,230,0)' : 'rgba(120,120,120,0)');
    mctx.fillStyle = g;
    mctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 12000; i++) {
    const v = 150 + Math.floor(Math.random() * 60);
    mctx.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')';
    mctx.fillRect(Math.random() * 512, Math.random() * 512, 1, 1);
  }
  const mottleTex = new THREE.CanvasTexture(mottleCanvas);
  mottleTex.wrapS = mottleTex.wrapT = THREE.RepeatWrapping;
  mottleTex.repeat.set(2, 2);

  // 大尺度起伏 + 细颗粒：注塑件冷却后表面会有轻微波浪，纯解析曲面反而假
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = bumpCanvas.height = 512;
  const bmpCtx = bumpCanvas.getContext('2d');
  bmpCtx.fillStyle = '#808080';
  bmpCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 26; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 45 + Math.random() * 120;
    const wg = bmpCtx.createRadialGradient(x, y, 0, x, y, r);
    const light = Math.random() > 0.5;
    wg.addColorStop(0, light ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.12)');
    wg.addColorStop(1, light ? 'rgba(255,255,255,0)' : 'rgba(0,0,0,0)');
    bmpCtx.fillStyle = wg;
    bmpCtx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 20000; i++) {
    const v = 118 + Math.floor(Math.random() * 21);
    bmpCtx.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')';
    bmpCtx.fillRect(Math.random() * 512, Math.random() * 512, 1, 1);
  }
  const bumpTex = new THREE.CanvasTexture(bumpCanvas);
  bumpTex.wrapS = bumpTex.wrapT = THREE.RepeatWrapping;

  // 黑色面板：极淡的上下渐变和细噪点，避免一大块死黑像贴纸
  const faceCanvas = document.createElement('canvas');
  faceCanvas.width = faceCanvas.height = 256;
  const fctx = faceCanvas.getContext('2d');
  const fg = fctx.createLinearGradient(0, 0, 0, 256);
  fg.addColorStop(0, '#1a1a1a');
  fg.addColorStop(0.45, '#111111');
  fg.addColorStop(1, '#0a0a0a');
  fctx.fillStyle = fg;
  fctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 9000; i++) {
    const v = Math.random() > 0.5 ? 255 : 0;
    fctx.fillStyle = 'rgba(' + v + ',' + v + ',' + v + ',0.022)';
    fctx.fillRect(Math.random() * 256, Math.random() * 256, 1, 1);
  }
  const faceTex = new THREE.CanvasTexture(faceCanvas);
  faceTex.colorSpace = THREE.SRGBColorSpace;

  // 拉丝金属：银边和旋钮圈上的细横纹，比纯色金属更有真实感
  const brushCanvas = document.createElement('canvas');
  brushCanvas.width = brushCanvas.height = 256;
  const brctx = brushCanvas.getContext('2d');
  brctx.fillStyle = '#737373';
  brctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y++) {
    const v = 100 + Math.floor(Math.random() * 40);
    brctx.fillStyle = 'rgba(' + v + ',' + v + ',' + v + ',0.55)';
    brctx.fillRect(0, y, 256, 1);
  }
  const brushTex = new THREE.CanvasTexture(brushCanvas);
  brushTex.wrapS = brushTex.wrapT = THREE.RepeatWrapping;

  // 旋钮外圈的滚花：用凹凸贴图做出一圈细竖纹
  const knobCanvas = document.createElement('canvas');
  knobCanvas.width = 128;
  knobCanvas.height = 32;
  const kctx = knobCanvas.getContext('2d');
  kctx.fillStyle = '#b4b4b4';
  kctx.fillRect(0, 0, 128, 32);
  for (let x = 0; x < 128; x += 4) {
    kctx.fillStyle = '#3a3a3a';
    kctx.fillRect(x, 0, 2, 32);
  }
  const knobBump = new THREE.CanvasTexture(knobCanvas);
  knobBump.wrapS = knobBump.wrapT = THREE.RepeatWrapping;

  // 半哑光砖红塑料：清漆很弱，靠粗糙度而不是高光显得真实
  const red = new THREE.MeshPhysicalMaterial({
    color: 0x7e2016, roughness: 0.9, metalness: 0,
    clearcoat: 0.04, clearcoatRoughness: 0.6, envMapIntensity: 0.38,
    map: toneTex, roughnessMap: mottleTex, bumpMap: bumpTex, bumpScale: 0.012
  });
  const backMat = new THREE.MeshPhysicalMaterial({
    color: 0x7d1c12, roughness: 0.9, metalness: 0,
    clearcoat: 0.06, clearcoatRoughness: 0.6, envMapIntensity: 0.4,
    map: toneTex, roughnessMap: mottleTex, bumpMap: bumpTex, bumpScale: 0.012
  });
  const faceMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.56, metalness: 0.02,
    map: faceTex, bumpMap: roughTex, bumpScale: 0.0012
  });
  const silver = new THREE.MeshStandardMaterial({
    color: 0x969b9a, roughness: 0.9, metalness: 0.8,
    roughnessMap: brushTex
  });
  const knobMat = new THREE.MeshPhysicalMaterial({
    color: 0x1b1b1b, roughness: 0.5, metalness: 0.1,
    clearcoat: 0.08, clearcoatRoughness: 0.5, envMapIntensity: 0.6,
    bumpMap: knobBump, bumpScale: 0.0045
  });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xe9e6df, roughness: 0.5, metalness: 0 });
  const lineMat = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.92 });
  const grilleBg = new THREE.MeshStandardMaterial({ color: 0x1d1d1d, roughness: 0.88 });
  const rubberMat = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.95 });
  const seamMat = new THREE.MeshStandardMaterial({ color: 0x3a110b, roughness: 0.8 });

  const tv = new THREE.Group();
  // 机壳向后延伸后，把整机往前挪，让旋转中心落在机身中部
  tv.position.z = 0.45;
  scene.add(tv);

  function mesh(geo, mat, x, y, z) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    return m;
  }

  // 显像管机壳：正面是矩形，越往后越窄、顶部微微下溜；底部保持平直，机脚才好落地
  function housing(w, h, d, radius, taperX, taperY) {
    const geo = new RoundedBoxGeometry(w, h, d, 6, radius);
    const pos = geo.attributes.position;
    const halfD = d / 2;
    const bottom = -h / 2;
    for (let i = 0; i < pos.count; i++) {
      const z = pos.getZ(i);
      if (z < 0) {
        const t = Math.min(1, -z / halfD);
        pos.setX(i, pos.getX(i) * (1 - taperX * t));
        pos.setY(i, bottom + (pos.getY(i) - bottom) * (1 - taperY * t));
      }
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();

    // 顶点 AO：底部、前脸接缝和后盖边缘轻微压暗，让大块红壳有体积而不是一片平色
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i), z = pos.getZ(i);
      let shade = 1;
      const bs = Math.min(1, Math.max(0, (y - bottom) / 0.5));
      shade *= 0.8 + 0.2 * (bs * bs * (3 - 2 * bs));
      const fz = Math.min(1, Math.max(0, (z - 0.26) / 0.22));
      shade *= 1 - 0.1 * fz;
      const bz = Math.min(1, Math.max(0, (-z - 0.9) / 0.57));
      shade *= 1 - 0.07 * bz;
      colors[i * 3] = colors[i * 3 + 1] = colors[i * 3 + 2] = shade;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geo;
  }

  // 机壳：前面板后 0.475，整机厚约 2，尾段明显收窄，侧面是老显像管的“大屁股”
  const shellMat = red.clone();
  shellMat.vertexColors = true;
  const shell = mesh(housing(3.3, 2.5, 1.95, 0.2, 0.26, 0.16), shellMat, 0, 0, -0.5);
  tv.add(shell);

  /* 机壳实际外表面：RoundedBox 的平坦区边界在 ±(半宽-圆角)，收窄是在这些边界顶点上做的，
     所以顶面/侧面是沿 z 线性收拢的斜面。下面这些斜率和高度都是按同一套尺寸推出来的，
     接缝、散热槽、天线座和侧栅格全部贴着这个真实表面放，不再悬空。 */
  const TAPER_T_AT_FLAT_REAR = 0.775 / 0.975;      // 平坦区后缘（z_l=-0.775）的收窄系数
  const TOP_FLAT_FRONT_Z = 0.275;                  // tv 局部坐标里平坦机顶的前/后缘
  const TOP_FLAT_REAR_Z = -1.275;
  const TOP_SLOPE = (0.4 * TAPER_T_AT_FLAT_REAR) / (TOP_FLAT_FRONT_Z - TOP_FLAT_REAR_Z);
  const TOP_REAR_HALF_W = 1.45 * (1 - 0.26 * TAPER_T_AT_FLAT_REAR);
  const topY = (z) => 1.25 + TOP_SLOPE * (z - TOP_FLAT_FRONT_Z);
  const topHalfW = (z) => 1.45 + (TOP_REAR_HALF_W - 1.45) * (z - TOP_FLAT_FRONT_Z) / (TOP_FLAT_REAR_Z - TOP_FLAT_FRONT_Z);
  const SIDE_SLOPE = (1.65 - 1.65 * (1 - 0.26 * TAPER_T_AT_FLAT_REAR)) / (TOP_FLAT_FRONT_Z - TOP_FLAT_REAR_Z);
  const sideX = (z) => 1.65 + SIDE_SLOPE * (z - TOP_FLAT_FRONT_Z);
  const TOP_TILT = Math.atan(TOP_SLOPE);

  // 前后壳接缝：机顶一条、两肋各一条，都顺着壳体实际表面贴住
  const seamZ = -0.25;
  const topSeam = mesh(
    new THREE.BoxGeometry(Math.min(2.82, 2 * topHalfW(seamZ) - 0.07), 0.006, 0.012), seamMat,
    0, topY(seamZ) + 0.0005, seamZ
  );
  topSeam.rotation.x = -TOP_TILT;
  tv.add(topSeam);
  const sideSeamX = sideX(seamZ);
  tv.add(mesh(new THREE.BoxGeometry(0.006, 1.8, 0.012), seamMat, -sideSeamX - 0.0005, 0, seamZ));
  tv.add(mesh(new THREE.BoxGeometry(0.006, 1.8, 0.012), seamMat, sideSeamX + 0.0005, 0, seamZ));

  // 顶部散热槽：贴合后段下溜的机顶斜面
  {
    const vent = new THREE.Group();
    vent.position.set(0, topY(-1.05) + 0.001, -1.05);
    vent.rotation.x = -TOP_TILT;
    for (let i = 0; i < 9; i++) {
      vent.add(mesh(new THREE.BoxGeometry(0.95, 0.006, 0.014), lineMat, 0, 0.001, -0.12 + i * 0.03));
    }
    tv.add(vent);
  }

  // 黑色面板外的一圈金属细边
  tv.add(mesh(new RoundedBoxGeometry(3.08, 2.3, 0.05, 4, 0.12), silver, 0, 0, 0.49));
  tv.add(mesh(new RoundedBoxGeometry(2.99, 2.22, 0.06, 4, 0.11), faceMat, 0, 0, 0.505));

  /* 屏幕：银色细边 + 黑内框 + 微微鼓起的玻璃。
     屏幕整体从 2.07x1.75 收成 2.08x1.98（银框 2.19x2.09、黑内框 2.10x2.00），
     黑框与银边的四边留白相等；屏幕纹理内白区再等距内缩 0.055，四周黑边等宽，
     白区比例约 1.05，接近正方形。 */
  tv.add(mesh(new RoundedBoxGeometry(2.19, 2.09, 0.045, 4, 0.065), silver, -0.31, 0, 0.537));
  tv.add(mesh(new THREE.BoxGeometry(2.10, 2.00, 0.02), faceMat, -0.31, 0, 0.561));

  const texCanvas = document.createElement('canvas');
  const TEX_W = 1024;
  const SCREEN_W = 2.08, SCREEN_H = 1.98;
  const TEX_H = Math.round(TEX_W * SCREEN_H / SCREEN_W);
  const SCREEN_BORDER = Math.round((0.055 / SCREEN_W) * TEX_W); // 27px，四边同一物理宽度
  texCanvas.width = TEX_W;
  texCanvas.height = TEX_H;
  const ctx = texCanvas.getContext('2d');
  const texture = new THREE.CanvasTexture(texCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();

  // 显像管玻璃：只保留一点点鼓面与透镜畸变，不再有强烈的鱼眼感
  const screenGeo = new THREE.PlaneGeometry(SCREEN_W, SCREEN_H, 40, 40);
  {
    const pos = screenGeo.attributes.position;
    const uv = screenGeo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const nx = pos.getX(i) / (SCREEN_W / 2);
      const ny = pos.getY(i) / (SCREEN_H / 2);
      const r = Math.sqrt(nx * nx + ny * ny);
      pos.setZ(i, 0.04 * Math.cos((Math.min(1, r) * Math.PI) / 2));
      // 极轻微的径向 UV 压缩：中心采样稍慢（略微放大），r=1 处保持不变，不会露边。
      const f = r * (0.96 + 0.04 * r * r);
      const k = r > 1e-6 ? f / r : 1;
      uv.setXY(i, 0.5 + nx * k * 0.5, 0.5 + ny * k * 0.5);
    }
    pos.needsUpdate = true;
    uv.needsUpdate = true;
    screenGeo.computeVertexNormals();
  }
  const screenMesh = mesh(
    screenGeo,
    new THREE.MeshPhysicalMaterial({
      map: texture, roughness: 0.4, metalness: 0,
      clearcoat: 0.32, clearcoatRoughness: 0.22, envMapIntensity: 0.4
    }),
    -0.31, 0, 0.575
  );
  screenMesh.userData.action = 'screen';
  tv.add(screenMesh);

  // 很淡的一层玻璃反光：只做柔光，不做以前那种油亮斜条
  {
    const glareCanvas = document.createElement('canvas');
    glareCanvas.width = glareCanvas.height = 256;
    const gctx = glareCanvas.getContext('2d');
    const gg = gctx.createLinearGradient(0, 0, 256, 256);
    gg.addColorStop(0, 'rgba(255,255,255,0.28)');
    gg.addColorStop(0.22, 'rgba(255,255,255,0.06)');
    gg.addColorStop(0.5, 'rgba(255,255,255,0)');
    gg.addColorStop(0.72, 'rgba(40,46,42,0.03)');
    gg.addColorStop(1, 'rgba(25,30,27,0.14)');
    gctx.fillStyle = gg;
    gctx.fillRect(0, 0, 256, 256);
    const glareTex = new THREE.CanvasTexture(glareCanvas);
    const glare = new THREE.Mesh(
      screenGeo,
      new THREE.MeshBasicMaterial({
        map: glareTex, transparent: true, depthWrite: false
      })
    );
    glare.position.set(-0.31, 0, 0.5765);
    tv.add(glare);
  }

  // 后背：检修盖板、散热槽、铭牌
  tv.add(mesh(new THREE.BoxGeometry(2.2, 1.72, 0.03), backMat, 0, -0.18, -1.49));
  for (let i = 0; i < 8; i++) {
    tv.add(mesh(new THREE.BoxGeometry(1.1, 0.02, 0.008), lineMat, 0, 0.05 - i * 0.055, -1.509));
  }
  tv.add(mesh(new THREE.BoxGeometry(0.28, 0.18, 0.008), whiteMat, 0.77, -0.62, -1.509));

  // 后盖四角的自攻螺丝
  function screw(x, y) {
    const g = new THREE.Group();
    g.position.set(x, y, -1.508);
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.012, 16), silver);
    head.rotation.x = Math.PI / 2;
    g.add(head);
    const slot = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.006, 0.004), lineMat);
    slot.position.z = -0.007;
    g.add(slot);
    tv.add(g);
  }
  screw(-0.95, 0.55);
  screw(0.95, 0.55);
  screw(-0.95, -0.9);
  screw(0.95, -0.9);

  /* 右侧面板的三件主体（上旋钮、下旋钮、下方扬声器栅格）作为一组，
     上下沿的中点对准机壳垂直中心 y=0：整体上移 0.267。
     指示窗、刻度盘和电源灯跟着一起平移，保持整列间距不变。 */
  const PANEL_SHIFT = -((0.32 + 0.196) + (-0.8 - 0.25)) / 2;
  // 两颗旋钮：上面那颗可点，下面那颗装饰
  const clickTargets = [screenMesh];
  function knob(y, interactive) {
    const g = new THREE.Group();
    g.position.set(1.16, y, 0.53);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.185, 0.14, 48), knobMat);
    body.rotation.x = Math.PI / 2;
    g.add(body);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.184, 0.012, 12, 48), silver);
    ring.position.z = 0.073;
    g.add(ring);
    // 中心凹盘与一条细指示线，让旋钮不像一个纯色圆片
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.118, 0.118, 0.012, 48),
      new THREE.MeshStandardMaterial({ color: 0x2f2f2f, roughness: 0.42, metalness: 0.45 })
    );
    cap.rotation.x = Math.PI / 2;
    cap.position.z = 0.075;
    g.add(cap);
    const mark = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.075, 0.008), silver);
    mark.position.set(0, 0.052, 0.082);
    g.add(mark);
    if (interactive) {
      body.userData.action = 'knob';
      ring.userData.action = 'knob';
      clickTargets.push(body, ring);
    }
    tv.add(g);
    return g;
  }
  knob(0.32 + PANEL_SHIFT, true);
  knob(-0.28 + PANEL_SHIFT, false);

  // 频道刻度盘：直接印在面板上的数字和细刻度，比一圈塑料凸点更像老电视
  {
    const dialCanvas = document.createElement('canvas');
    dialCanvas.width = dialCanvas.height = 256;
    const dctx = dialCanvas.getContext('2d');
    dctx.translate(128, 128);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
      const major = i % 3 === 0;
      const r1 = major ? 92 : 96;
      const r2 = 106;
      dctx.beginPath();
      dctx.moveTo(Math.cos(a) * r1, Math.sin(a) * r1);
      dctx.lineTo(Math.cos(a) * r2, Math.sin(a) * r2);
      dctx.strokeStyle = 'rgba(228,230,226,0.9)';
      dctx.lineWidth = major ? 3.5 : 2;
      dctx.stroke();
      const num = i === 0 ? 12 : i;
      dctx.fillStyle = 'rgba(228,230,226,0.9)';
      dctx.font = (major ? '600 ' : '400 ') + (major ? 18 : 15) + 'px "Microsoft YaHei", sans-serif';
      dctx.textAlign = 'center';
      dctx.textBaseline = 'middle';
      dctx.fillText(String(num), Math.cos(a) * 116, Math.sin(a) * 116);
    }
    const dialTex = new THREE.CanvasTexture(dialCanvas);
    dialTex.colorSpace = THREE.SRGBColorSpace;
    const dial = new THREE.Mesh(
      new THREE.PlaneGeometry(0.52, 0.52),
      new THREE.MeshBasicMaterial({ map: dialTex, transparent: true, depthWrite: false, opacity: 0.82 })
    );
    dial.position.set(1.16, 0.32 + PANEL_SHIFT, 0.537);
    tv.add(dial);
  }

  // 音量旋钮的刻度环
  {
    const volCanvas = document.createElement('canvas');
    volCanvas.width = volCanvas.height = 256;
    const vctx = volCanvas.getContext('2d');
    vctx.translate(128, 128);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      vctx.beginPath();
      vctx.moveTo(Math.cos(a) * 96, Math.sin(a) * 96);
      vctx.lineTo(Math.cos(a) * 106, Math.sin(a) * 106);
      vctx.strokeStyle = 'rgba(228,230,226,0.8)';
      vctx.lineWidth = 2;
      vctx.stroke();
    }
    const volTex = new THREE.CanvasTexture(volCanvas);
    volTex.colorSpace = THREE.SRGBColorSpace;
    const volDial = new THREE.Mesh(
      new THREE.PlaneGeometry(0.5, 0.5),
      new THREE.MeshBasicMaterial({ map: volTex, transparent: true, depthWrite: false, opacity: 0.7 })
    );
    volDial.position.set(1.16, -0.28 + PANEL_SHIFT, 0.537);
    tv.add(volDial);
  }

  // 白色指示窗 + 一根调台指针
  tv.add(mesh(new THREE.BoxGeometry(0.22, 0.1, 0.03), whiteMat, 1.16, 0.02 + PANEL_SHIFT, 0.55));
  tv.add(mesh(
    new THREE.BoxGeometry(0.008, 0.082, 0.005),
    new THREE.MeshStandardMaterial({ color: 0x8f1a0f, roughness: 0.48 }),
    1.16, 0.02 + PANEL_SHIFT, 0.568
  ));

  // 电源指示灯：一点点暖红，让面板不至于死黑
  const pilot = mesh(
    new THREE.SphereGeometry(0.028, 16, 12),
    new THREE.MeshStandardMaterial({
      color: 0x6f110a, roughness: 0.4,
      emissive: 0xff3a18, emissiveIntensity: 0.9
    }),
    1.16, -0.507 + PANEL_SHIFT, 0.54
  );
  pilot.scale.z = 0.5;
  tv.add(pilot);

  // 扬声器栅格：正面面板一块，侧面红壳一块（转过去也能看到）。
  // 侧面那块顺着侧壁的收窄角旋转，背板一半嵌进壳体，栅条只略微凸出。
  function grille(x, y, z, rotateY, width, depth) {
    const w = width || 0.44;
    const d = depth || 0.024;
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotateY;
    g.add(new THREE.Mesh(new THREE.BoxGeometry(w, 0.5, d), grilleBg));
    const barW = w - 0.04;
    for (let i = 0; i < 11; i++) {
      const line = new THREE.Mesh(new THREE.BoxGeometry(barW, 0.016, 0.01), lineMat);
      line.position.set(0, -0.218 + i * 0.0436, d / 2 + 0.003);
      g.add(line);
    }
    tv.add(g);
  }
  grille(1.16, -0.8 + PANEL_SHIFT, 0.54, 0, 0.44, 0.02);
  const sideGrilleZ = -0.05;
  grille(sideX(sideGrilleZ), -0.45, sideGrilleZ, Math.PI / 2 + Math.atan(SIDE_SLOPE), 0.30, 0.024);

  // 机脚：四只深色橡胶脚垫，厚机壳落地才稳
  const footGeo = new RoundedBoxGeometry(0.4, 0.14, 0.44, 3, 0.04);
  tv.add(mesh(footGeo, rubberMat, -1.1, -1.3, 0.08));
  tv.add(mesh(footGeo, rubberMat, 1.1, -1.3, 0.08));
  tv.add(mesh(footGeo, rubberMat, -0.9, -1.3, -1.02));
  tv.add(mesh(footGeo, rubberMat, 0.9, -1.3, -1.02));

  // 兔耳天线：红色半球基座 + 两根黑杆 + 末端小球。
  // 基座落在机顶斜面上并随斜面倾斜、略微下沉，整圈底边都埋进壳体里。
  const tilt = -TOP_TILT;
  const baseZ = -0.10;
  const base = new THREE.Mesh(new THREE.SphereGeometry(0.3, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), red);
  base.scale.y = 0.62;
  base.position.set(-0.33, topY(baseZ) - 0.01, baseZ);
  base.rotation.x = tilt;
  tv.add(base);
  function rod(from, to) {
    const dir = new THREE.Vector3().subVectors(to, from);
    const len = dir.length();
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, len, 8), lineMat);
    bar.position.copy(from).addScaledVector(dir, 0.5);
    bar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    tv.add(bar);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 12), lineMat);
    tip.position.copy(to);
    tv.add(tip);
  }
  // 基座顶点：局部 (0, 0.3*0.62, 0) 随斜面倾斜后的位置
  const apexY = base.position.y + 0.186 * Math.cos(tilt);
  const apexZ = base.position.z + 0.186 * Math.sin(tilt);
  const root = new THREE.Vector3(-0.33, apexY - 0.012, apexZ);
  const insulator = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.07, 12), whiteMat);
  insulator.position.copy(root);
  tv.add(insulator);
  rod(root, new THREE.Vector3(-0.86, 2.12, apexZ));
  rod(root, new THREE.Vector3(0.35, 2.12, apexZ));

  // 自阴影：天线在机顶、面板在机壳上投下一点软影，比纯高光更有实体感
  tv.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    o.castShadow = !mats.some((m) => m.transparent || m === seamMat);
    o.receiveShadow = true;
  });

  // 拖拽旋转
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.minDistance = 4.6;
  controls.maxDistance = 9;
  controls.minPolarAngle = 0.45;
  controls.maxPolarAngle = 2.05;
  controls.target.set(0, 0.08, 0);
  controls.update();

  // 把原 2D 轨道的文字画到 CanvasTexture 上
  const reelEl = document.getElementById('reel');
  const track = document.getElementById('reelTrack');
  const reelWindow = document.getElementById('reelWindow');
  const REDUCED_MOTION = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  let lastTextureDraw = 0;

  /* 中心行超长文案的跑马灯状态：只在落定静止且 A 方案字号阶梯仍放不下时启动 */
  const MARQUEE_SPEED = 75;        // 纹理像素/秒（约 18 CSS px/秒，滚动字幕可读又不拖沓）
  const MARQUEE_HOLD_START = 650;  // 开头停顿
  const MARQUEE_HOLD_END = 800;    // 结尾停顿
  const marquee = {
    key: '',
    active: false,
    overflow: 0,
    offset: 0,
    phase: 'holdStart',
    phaseStart: 0,
    lastDraw: 0
  };

  function advanceMarquee(key, overflow, now) {
    if (marquee.key !== key) {
      marquee.key = key;
      marquee.overflow = overflow;
      marquee.offset = 0;
      marquee.phase = 'holdStart';
      marquee.phaseStart = now;
    }
    marquee.overflow = overflow;
    let guard = 0;
    while (guard++ < 8) {
      const dur = marquee.phase === 'scrollLeft' || marquee.phase === 'scrollRight'
        ? (overflow / MARQUEE_SPEED) * 1000
        : (marquee.phase === 'holdStart' ? MARQUEE_HOLD_START : MARQUEE_HOLD_END);
      const dt = now - marquee.phaseStart;
      if (dt < dur) {
        if (marquee.phase === 'holdStart') marquee.offset = 0;
        else if (marquee.phase === 'scrollLeft') marquee.offset = Math.min(overflow, (dt / 1000) * MARQUEE_SPEED);
        else if (marquee.phase === 'holdEnd') marquee.offset = overflow;
        else marquee.offset = Math.max(0, overflow - (dt / 1000) * MARQUEE_SPEED);
        break;
      }
      marquee.phaseStart += dur;
      if (marquee.phase === 'holdStart') marquee.phase = 'scrollLeft';
      else if (marquee.phase === 'scrollLeft') marquee.phase = 'holdEnd';
      else if (marquee.phase === 'holdEnd') marquee.phase = 'scrollRight';
      else marquee.phase = 'holdStart';
    }
    marquee.active = true;
    marquee.lastDraw = now;
    return Math.round(marquee.offset);
  }

  const noiseCanvas = document.createElement('canvas');
  noiseCanvas.width = noiseCanvas.height = 180;
  const nctx = noiseCanvas.getContext('2d');
  for (let i = 0; i < 9000; i++) {
    const a = Math.random() * 0.05;
    nctx.fillStyle = (Math.random() > 0.5 ? 'rgba(255,255,255,' : 'rgba(0,0,0,') + a + ')';
    nctx.fillRect(Math.random() * 180, Math.random() * 180, 1, 1);
  }
  const noisePattern = ctx.createPattern(noiseCanvas, 'repeat');

  function drawScreen(now) {
    if (now === undefined) now = performance.now();
    const w = texCanvas.width, h = texCanvas.height;
    const bx = SCREEN_BORDER, by = SCREEN_BORDER;
    const bw = w - SCREEN_BORDER * 2, bh = h - SCREEN_BORDER * 2;
    const midX = bx + bw / 2, midY = by + bh / 2;
    // 黑边是等宽矩形框：白区四边都内缩同样的像素，不再用大圆角
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#070907';
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.beginPath();
    ctx.rect(bx, by, bw, bh);
    ctx.clip();

    const grad = ctx.createLinearGradient(bx, by, bx + bw, by + bh);
    grad.addColorStop(0, '#e0e2d3');
    grad.addColorStop(0.5, '#d6dac7');
    grad.addColorStop(1, '#cbd0bd');
    ctx.fillStyle = grad;
    ctx.fillRect(bx, by, bw, bh);

    if (track) {
      /* 浏览器会把 transform 规范化成 translate3d(0px, ...)，0 后面可能带 px */
      const m = /translate3d\([^,]+,\s*(-?[\d.]+)px/.exec(track.style.transform || '');
      const ty = m ? parseFloat(m[1]) : 0;
      const winH = reelWindow && reelWindow.clientHeight ? reelWindow.clientHeight : 242;
      const slots = track.querySelectorAll('.reel__slot');
      const pitch = slots.length ? (slots[0].offsetHeight || 42) : 42;
      /* 白区高度装 3.75 行槽位：正中三行完整，上下只各露出相邻行的一小截（约 1/5，<1/3）。
         槽位照样由 DOM 的 42px 位移驱动，这里只把它映射进纹理坐标。 */
      const scale = bh / (pitch * 3.75);
      const rowTexH = pitch * scale;
      const mid = by + bh / 2;
      const maxW = bw * 0.95;
      const contentLeft = bx + (bw - maxW) / 2;
      const FONT = '"Fusion Pixel", "Microsoft YaHei", monospace';
      /* 高速滚动时的速度模糊：按 0.5 帧快门把一行文字沿纵向做多次均匀采样，近似真实转轮的拖影。
         app.js 每帧把当前速度（行/秒）写进 track.dataset.speed，静止时就是 0。 */
      const speedRows = parseFloat(track.dataset.speed || '0') || 0;
      const settled = !!(reelEl && reelEl.classList.contains('is-done') && speedRows < 0.05);
      const blurTex = Math.min(rowTexH * 0.6, (speedRows / 60) * rowTexH * 0.62);
      const blurTaps = blurTex < 2.5 ? 1 : Math.min(11, Math.max(3, Math.round(blurTex / 6)));
      const artistSize = (titleFs) => Math.max(60, Math.round((titleFs * 0.70) / 12) * 12);
      const measure = (str, fs) => {
        if (!str) return 0;
        ctx.font = fs + 'px ' + FONT;
        return ctx.measureText(str).width;
      };
      const dotWidth = (fs) => Math.max(4, Math.round(fs / 12)) * 5;
      let marqueeSeen = false;
      for (let i = 0; i < slots.length; i++) {
        const slot = slots[i];
        const rowCenter = (i + 0.5) * pitch + ty;
        const center = mid + (rowCenter - winH / 2) * scale;
        if (center < -240 || center > h + 240) continue;
        /* 中心行跟着滚轮走：哪一行经过屏幕中央就放大哪一行 */
        const isCenter = Math.abs(center - mid) < rowTexH * 0.5;
        const title = (slot.querySelector('b')?.textContent || '').trim() || '—';
        const artistEl = slot.querySelector('span');
        const artist = artistEl && !artistEl.hidden ? (artistEl.textContent || '').trim() : '';

        /* A：多级字号自适应。歌名每档 12px（像素网格整数倍），歌手按 70% 跟随；
           中心 132→84，两侧 108→84；放到最小档仍略超时，再单独缩歌手并收紧间距。 */
        let titleText = title;
        let artistText = artist;
        let titleSuffixW = 0;
        let artistSuffixW = 0;
        const titleLadder = isCenter ? [132, 120, 108, 96, 84] : [108, 96, 84];
        let titleFs = titleLadder[0];
        let artistFs = artistSize(titleFs);
        let gap = Math.round(titleFs * 0.45);
        let titleW = 0, artistW = 0, totalW = 0;
        const applyLayout = (tfs, afs, gr) => {
          titleFs = tfs; artistFs = afs; gap = gr;
          titleW = measure(titleText, tfs);
          artistW = artistText ? measure(artistText, afs) : 0;
          totalW = titleW + (artistText ? gap + artistW : 0);
          return totalW <= maxW;
        };
        let fitted = false;
        for (let k = 0; k < titleLadder.length && !fitted; k++) {
          const tfs = titleLadder[k];
          if (applyLayout(tfs, artistSize(tfs), Math.round(tfs * 0.45))) fitted = true;
        }
        if (!fitted) {
          const tfs = titleLadder[titleLadder.length - 1];
          const maxA = artistSize(tfs);
          for (let afs = maxA; afs >= 48 && !fitted; afs -= 12) {
            for (let gi = 0; gi < 2 && !fitted; gi++) {
              const gr = Math.round(tfs * (gi === 0 ? 0.45 : 0.30));
              if (applyLayout(tfs, afs, gr)) fitted = true;
            }
          }
        }
        let overflowW = 0;
        if (fitted) {
          overflowW = 0;
        } else if (isCenter) {
          /* C：中心行保留完整文案，落定静止后交给跑马灯；
             这里把最小档、缩歌手/间距后的完整宽度留作滚动距离。 */
          overflowW = Math.max(0, totalW - maxW);
        } else {
          /* 两侧行兜底：先省略歌手，再省略歌名；省略号改成紧凑的像素三点 */
          if (artistText) {
            const avail = maxW - titleW - gap;
            const awEll = dotWidth(artistFs);
            let at = artistText;
            while (at.length > 1 && measure(at, artistFs) + awEll > avail) at = at.slice(0, -1);
            if (measure(artistText.slice(0, 1), artistFs) + awEll <= avail) {
              artistText = at;
              artistSuffixW = awEll;
              artistW = measure(at, artistFs) + awEll;
              totalW = titleW + gap + artistW;
            } else {
              artistText = '';
              artistW = 0;
              artistSuffixW = 0;
              totalW = titleW;
            }
          }
          if (totalW > maxW) {
            artistText = '';
            artistW = 0;
            artistSuffixW = 0;
            const twEll = dotWidth(titleFs);
            if (titleW > maxW) {
              let tt = titleText;
              while (tt.length > 1 && measure(tt, titleFs) + twEll > maxW) tt = tt.slice(0, -1);
              titleText = tt;
              titleSuffixW = twEll;
              titleW = measure(tt, titleFs) + twEll;
            }
            totalW = titleW;
          }
        }

        let startX;
        if (isCenter && !fitted) {
          if (settled && overflowW > 1) {
            const mKey = title + '\u0001' + artist + '|' + titleFs + '|' + artistFs + '|' + Math.round(overflowW);
            const travel = Math.ceil(overflowW) + 12;
            const shift = advanceMarquee(mKey, travel, now);
            marqueeSeen = true;
            startX = Math.round(contentLeft - shift);
          } else {
            startX = Math.round(contentLeft);
          }
        } else if (totalW > maxW) {
          startX = Math.round(contentLeft);
        } else {
          startX = Math.round(w / 2 - totalW / 2);
        }

        ctx.save();
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        const titleX = startX;
        const artistX = Math.round(startX + titleW + gap);
        const inkY = (str, fs) => {
          ctx.font = fs + 'px ' + FONT;
          const tm = ctx.measureText(str);
          const asc = tm.actualBoundingBoxAscent || 0;
          const desc = tm.actualBoundingBoxDescent || 0;
          return Math.round(center + (asc - desc) / 2);
        };
        const titleY = inkY(titleText, titleFs);
        const artistY = artistText ? inkY(artistText, artistFs) : 0;

        const paint = (str, x, y, fs, color, alpha, rgb, blurBlur) => {
          ctx.save();
          ctx.font = fs + 'px ' + FONT;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'alphabetic';
          ctx.fillStyle = color;
          if (blurTaps === 1) {
            ctx.globalAlpha = alpha;
            if (rgb) {
              ctx.save();
              ctx.shadowBlur = 0;
              ctx.fillStyle = 'rgba(126,46,36,0.28)';
              ctx.fillText(str, x - 2, y);
              ctx.fillStyle = 'rgba(38,82,96,0.24)';
              ctx.fillText(str, x + 2, y);
              ctx.restore();
            }
            // 磷光晕：先带模糊画一遍，再画清晰的字芯
            ctx.shadowColor = isCenter ? 'rgba(45,66,50,0.5)' : 'rgba(45,66,50,0.35)';
            ctx.shadowBlur = blurBlur;
            ctx.fillText(str, x, y);
            ctx.shadowBlur = 0;
            ctx.shadowColor = 'transparent';
            ctx.fillText(str, x, y);
          } else {
            // 运动模糊：快门期间匀速经过的多个子帧等权叠加
            ctx.globalAlpha = alpha / blurTaps;
            for (let k = 0; k < blurTaps; k++) {
              const off = ((k + 0.5) / blurTaps - 0.5) * blurTex;
              ctx.fillText(str, x, y + off);
            }
          }
          ctx.restore();
        };

        /* 紧凑像素省略号：三个像素方块，比全角“…”省一半宽度 */
        const paintDots = (x, y, fs, color, alpha) => {
          const dot = Math.max(4, Math.round(fs / 12));
          const top = Math.round(y - fs * 0.34 - dot / 2);
          ctx.save();
          ctx.fillStyle = color;
          if (blurTaps === 1) {
            ctx.globalAlpha = alpha;
            for (let d = 0; d < 3; d++) ctx.fillRect(x + d * dot * 2, top, dot, dot);
          } else {
            ctx.globalAlpha = alpha / blurTaps;
            for (let k = 0; k < blurTaps; k++) {
              const off = ((k + 0.5) / blurTaps - 0.5) * blurTex;
              for (let d = 0; d < 3; d++) ctx.fillRect(x + d * dot * 2, Math.round(top + off), dot, dot);
            }
          }
          ctx.restore();
        };

        // 中心行歌名保持最深，歌手稍浅；两侧行整体退后
        const titleColor = isCenter ? '#0c1510' : '#26332c';
        const titleAlpha = isCenter ? 1 : 0.5;
        paint(titleText, titleX, titleY, titleFs, titleColor, titleAlpha, isCenter, isCenter ? 7 : 4);
        if (titleSuffixW) paintDots(titleX + measure(titleText, titleFs), titleY, titleFs, titleColor, titleAlpha);
        if (artistText) {
          const artistColor = isCenter ? '#20352b' : '#26332c';
          const artistAlpha = isCenter ? 0.92 : 0.42;
          paint(artistText, artistX, artistY, artistFs, artistColor, artistAlpha, false, isCenter ? 5 : 3);
          if (artistSuffixW) paintDots(artistX + measure(artistText, artistFs), artistY, artistFs, artistColor, artistAlpha);
        }
        ctx.restore();
      }
      if (!marqueeSeen) {
        marquee.active = false;
        marquee.key = '';
      }
    }

    // 扫描线 + 颗粒：压掉数码文字的锐利感
    for (let y = by; y < by + bh; y += 10) {
      ctx.fillStyle = 'rgba(25,36,28,0.09)';
      ctx.fillRect(bx, y, bw, 4);
    }
    if (noisePattern) {
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = noisePattern;
      ctx.fillRect(bx, by, bw, bh);
      ctx.globalAlpha = 1;
    }

    // 落定瞬间显像管闪一下：从 dataset.settle 时间戳衰减到 0，和中心行回弹同一节拍
    const settleAt = reelEl && reelEl.dataset.settle ? parseFloat(reelEl.dataset.settle) : 0;
    const sinceSettle = settleAt ? now - settleAt : Infinity;
    if (!REDUCED_MOTION && sinceSettle >= 0 && sinceSettle < 320) {
      const k = 1 - sinceSettle / 320;
      ctx.fillStyle = 'rgba(247,255,232,' + (0.26 * k * k).toFixed(3) + ')';
      ctx.fillRect(bx, by, bw, bh);
    }

    // 玻璃边缘的暗角，模拟显像管的透光衰减
    const vg = ctx.createRadialGradient(midX, midY, Math.min(bw, bh) * 0.2, midX, midY, Math.max(bw, bh) * 0.72);
    vg.addColorStop(0, 'rgba(34,46,36,0)');
    vg.addColorStop(0.72, 'rgba(34,46,36,0.04)');
    vg.addColorStop(1, 'rgba(24,34,27,0.2)');
    ctx.fillStyle = vg;
    ctx.fillRect(bx, by, bw, bh);

    // 显像管边框投在玻璃上的内阴影：四边同宽同强度，白区四周的框宽看起来才一致
    const edge = 18;
    const edgeInk = 'rgba(18,26,20,0.3)';
    const edgeClear = 'rgba(18,26,20,0)';
    const topG = ctx.createLinearGradient(0, by, 0, by + edge);
    topG.addColorStop(0, edgeInk);
    topG.addColorStop(1, edgeClear);
    ctx.fillStyle = topG;
    ctx.fillRect(bx, by, bw, edge);
    const botG = ctx.createLinearGradient(0, by + bh - edge, 0, by + bh);
    botG.addColorStop(0, edgeClear);
    botG.addColorStop(1, edgeInk);
    ctx.fillStyle = botG;
    ctx.fillRect(bx, by + bh - edge, bw, edge);
    const leftG = ctx.createLinearGradient(bx, 0, bx + edge, 0);
    leftG.addColorStop(0, edgeInk);
    leftG.addColorStop(1, edgeClear);
    ctx.fillStyle = leftG;
    ctx.fillRect(bx, by, edge, bh);
    const rightG = ctx.createLinearGradient(bx + bw - edge, 0, bx + bw, 0);
    rightG.addColorStop(0, edgeClear);
    rightG.addColorStop(1, edgeInk);
    ctx.fillStyle = rightG;
    ctx.fillRect(bx + bw - edge, by, edge, bh);

    ctx.restore();
    lastTextureDraw = now;
    texture.needsUpdate = true;
  }

  let lastKey = null;
  let rafId = 0;
  let roomVisible = false;
  function loop() {
    rafId = 0;
    if (!roomVisible) return;
    rafId = requestAnimationFrame(loop);
    if (document.hidden) return;
    /* 电视藏在独立的命运之轮房间里：收起时由 syncRoomLoop 停掉 rAF，
       预加载完之后也不会在后台空转 */
    if (canvas.getClientRects().length === 0) return;
    const now = performance.now();
    const settleAt = reelEl && reelEl.dataset.settle ? parseFloat(reelEl.dataset.settle) : 0;
    const sinceSettle = settleAt ? now - settleAt : Infinity;
    const speedNow = track ? parseFloat(track.dataset.speed || '0') || 0 : 0;
    /* 落定时机身极轻的阻尼回弹；高速滚动带一点等幅细颤，和纹理拖影共用速度值 */
    if (REDUCED_MOTION) {
      if (tv.position.y !== 0) tv.position.y = 0;
    } else {
      let bounce = 0;
      if (sinceSettle >= 0 && sinceSettle < 520) {
        const k = sinceSettle / 520;
        bounce = Math.sin(k * Math.PI * 3) * (1 - k) * (1 - k) * 0.032;
      }
      const jitter = speedNow > 1 ? Math.sin(now * 0.055) * 0.0035 * Math.min(1, speedNow / 26) : 0;
      tv.position.y = bounce + jitter;
    }
    /* transform / 速度 / 落定状态 / 浮层里的实际尺寸任一变化都要重画；
       停下时速度归零，最后一帧自动清焦 */
    const settledFlag = reelEl && reelEl.classList.contains('is-done') ? '1' : '0';
    const layoutKey = reelWindow
      ? reelWindow.clientWidth + 'x' + reelWindow.clientHeight + 'x' + (track && track.firstElementChild ? track.firstElementChild.offsetHeight : 0)
      : '';
    const key = (track
      ? track.style.transform + '|' + (track.dataset.speed || '0') + '|' + settledFlag + '|' + settleAt
      : '') + '|' + layoutKey;
    const lockFlashActive = !REDUCED_MOTION && sinceSettle >= 0 && sinceSettle < 330;
    if (key !== lastKey) {
      lastKey = key;
      marquee.key = '';
      drawScreen(now);
    } else if (lockFlashActive && now - lastTextureDraw >= 16) {
      drawScreen(now);
    } else if (marquee.active && settledFlag === '1' && now - marquee.lastDraw >= 30) {
      /* 跑马灯只在中心行超长且已落定时运行，约 30fps 重绘纹理 */
      drawScreen(now);
    }
    controls.update();
    renderer.render(scene, camera);
  }
  drawScreen();
  if (document.fonts && document.fonts.load) {
    document.fonts.load('132px "Fusion Pixel"', '好想你').then(() => drawScreen()).catch(() => {});
    if (document.fonts.ready) document.fonts.ready.then(() => drawScreen()).catch(() => {});
  }

  /* 预加载时房间是 hidden 的，不启动 rAF；等房间打开再跑，关闭即停 */
  function syncRoomLoop() {
    const room = document.getElementById('tvRoom');
    const visible = (!room || !room.hidden) && canvas.getClientRects().length > 0;
    if (visible === roomVisible) return;
    roomVisible = visible;
    if (visible) {
      lastKey = null;
      if (!rafId) rafId = requestAnimationFrame(loop);
    } else {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
      if (tv.position.y !== 0) tv.position.y = 0;
    }
  }
  const tvRoomEl = document.getElementById('tvRoom');
  if (tvRoomEl && window.MutationObserver) {
    new MutationObserver(syncRoomLoop).observe(tvRoomEl, { attributes: true, attributeFilter: ['hidden'] });
  }
  syncRoomLoop();

  window.__tv3d = { camera, clickTargets, renderer, screenMesh, controls };

  // 点旋钮抽歌 / 点屏幕复制；拖动旋转时不触发点击
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let down = null;
  canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
  canvas.addEventListener('pointerup', (e) => {
    if (!down) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    down = null;
    if (moved > 6) return;
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(clickTargets, false);
    if (!hits.length) return;
    const action = hits[0].object.userData.action;
    if (action === 'knob') document.dispatchEvent(new CustomEvent('vsl:reel-spin'));
    else if (action === 'screen') document.getElementById('reelWindow')?.click();
  });
}
