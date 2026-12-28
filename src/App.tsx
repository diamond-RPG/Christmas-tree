import { useState, useMemo, useRef, useEffect, useCallback, Suspense } from 'react';
import { Canvas, useFrame, extend } from '@react-three/fiber';
import {
  OrbitControls,
  PerspectiveCamera,
  shaderMaterial,
  Float,
  Stars,
  Sparkles,
  useTexture
} from '@react-three/drei';
import { EffectComposer, Bloom, Vignette } from '@react-three/postprocessing';
import * as THREE from 'three';
import { MathUtils } from 'three';
import * as random from 'maath/random';
import { GestureRecognizer, FilesetResolver, DrawingUtils } from "@mediapipe/tasks-vision";
import './App.css';
import { Lyrics } from './Lyrics';

// --- 动态生成照片列表 (1.jpg 到 60.jpg) ---
const TOTAL_NUMBERED_PHOTOS = 60;
const bodyPhotoPaths = Array.from(
  { length: TOTAL_NUMBERED_PHOTOS },
  (_, i) => `/photos/${i + 1}.jpg`
);

// --- 视觉配置 ---
const CONFIG = {
  colors: {
    emerald: '#39C9AF', // 深邃祖母绿
    deepEmerald: '#02170F',
    gold: '#FFD76A', // 鎏金
    champagne: '#F6E2B3',
    roseGold: '#E8B4A0',
    blush: '#FFB7D5', // 粉紫照片氛围
    lavender: '#C9B6FF',
    warmPink: '#FF8FB8',
    silver: '#ECEFF1',
    red: '#8E2438',
    green: '#1F5C46',
    white: '#FFFFFF',
    warmLight: '#FFD9A0',
    lights: ['#FFD76A', '#FFE9B0', '#FF9EC7', '#D9C2FF', '#FFF4D6'],
    // 拍立得边框：奶油、香槟、粉紫、珍珠色系
    borders: ['#FFF7EC', '#FFE3C2', '#F7D6E0', '#E7DAFF', '#D9F3E4', '#F6E7C1', '#FFD9C7'],
    // 圣诞元素颜色
    giftColors: ['#8E2438', '#B76E79', '#C9A24B', '#6D4C8F', '#1F5C46', '#E8B4B8'],
    candyColors: ['#FF6F91', '#FFFFFF']
  },
  counts: {
    foliage: 32000,
    ornaments: 300,   // 拍立得照片数量
    elements: 200,    // 圣诞元素数量
    lights: 400,      // 彩灯数量
    groundGifts: 16,
    halos: 220
  },
  tree: { height: 22, radius: 9 }, // 树体尺寸
  photos: {
    body: bodyPhotoPaths
  }
};

// --- 照片留言本地存储 ---
type PhotoNote = {
  title: string;
  date: string;
  message: string;
};

const EMPTY_NOTE: PhotoNote = { title: '', date: '', message: '' };
const NOTE_STORAGE_KEY = 'christmas-tree-photo-notes-v1';

const usePhotoNotes = () => {
  const [notes, setNotes] = useState<Record<string, PhotoNote>>(() => {
    try {
      const raw = localStorage.getItem(NOTE_STORAGE_KEY);
      return raw ? JSON.parse(raw) as Record<string, PhotoNote> : {};
    } catch {
      return {};
    }
  });

  const updateNote = useCallback((photoIndex: number, patch: Partial<PhotoNote>) => {
    setNotes(prev => {
      const key = String(photoIndex);
      const next = {
        ...prev,
        [key]: { ...EMPTY_NOTE, ...prev[key], ...patch }
      };
      try {
        localStorage.setItem(NOTE_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // 隐私模式或存储已满时仅保留当前会话状态
      }
      return next;
    });
  }, []);

  return { notes, updateNote };
};

// --- 背景音乐：优先读取本地版权音频，未提供时使用内置合成旋律 ---
const LOCAL_MUSIC_CANDIDATES = [
  '/music/lonely-christmas.mp3',
  '/music/lonely-christmas.m4a',
  '/music/lonely-christmas.flac',
  '/music/lonely-christmas.wav',
  '/music/lonely-christmas.ogg'
];

const resolveLocalMusic = async () => {
  for (const url of LOCAL_MUSIC_CANDIDATES) {
    try {
      const response = await fetch(url, { method: 'HEAD', cache: 'no-store' });
      if (response.ok) return url;
    } catch {
      // 继续尝试下一种格式
    }
  }
  return null;
};

const useChristmasMusic = () => {
  const [playing, setPlaying] = useState(false);
  const [source, setSource] = useState<'file' | 'synth'>('synth');
  const contextRef = useRef<AudioContext | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const playingRef = useRef(false);

  const stop = useCallback(() => {
    playingRef.current = false;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const context = contextRef.current;
    if (context) {
      context.close().catch(() => undefined);
      contextRef.current = null;
    }
    audioRef.current?.pause();
    setPlaying(false);
  }, []);

  const startSynth = useCallback(async () => {
    if (playingRef.current) return;
    const AudioCtor = window.AudioContext
      ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;

    const context = new AudioCtor();
    contextRef.current = context;
    await context.resume().catch(() => undefined);
    if (contextRef.current !== context) return;

    playingRef.current = true;
    setPlaying(true);

    const master = context.createGain();
    master.gain.value = 0.2;
    master.connect(context.destination);

    const E4 = 329.63;
    const G4 = 392.0;
    const C4 = 261.63;
    const D4 = 293.66;
    const F4 = 349.23;
    const beat = 0.3;

    // 《Jingle Bells》旋律片段（公有领域传统旋律）
    const melody: Array<[number, number]> = [
      [E4, 1], [E4, 1], [E4, 2],
      [E4, 1], [E4, 1], [E4, 2],
      [E4, 1], [G4, 1], [C4, 1.5], [D4, 0.5], [E4, 3],
      [F4, 1], [F4, 1], [F4, 1.5], [F4, 0.5],
      [F4, 1], [E4, 1], [E4, 1], [E4, 0.5], [E4, 0.5],
      [E4, 1], [D4, 1], [D4, 1], [E4, 1], [D4, 2], [G4, 2]
    ];

    const scheduleLoop = () => {
      if (!playingRef.current || contextRef.current !== context) return;

      let cursor = context.currentTime + 0.08;
      melody.forEach(([frequency, beats]) => {
        const duration = beats * beat;
        [1, 0.5].forEach((multiplier, voiceIndex) => {
          const oscillator = context.createOscillator();
          const gain = context.createGain();
          oscillator.type = voiceIndex === 0 ? 'triangle' : 'sine';
          oscillator.frequency.value = frequency * multiplier;
          const peak = voiceIndex === 0 ? 0.16 : 0.055;

          gain.gain.setValueAtTime(0, cursor);
          gain.gain.linearRampToValueAtTime(peak, cursor + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.001, cursor + duration * 0.92);

          oscillator.connect(gain);
          gain.connect(master);
          oscillator.start(cursor);
          oscillator.stop(cursor + duration);
        });
        cursor += duration;
      });

      timerRef.current = window.setTimeout(scheduleLoop, (cursor - context.currentTime) * 1000 + 520);
    };

    scheduleLoop();
  }, []);

  const toggle = useCallback(() => {
    if (playingRef.current) {
      stop();
      return;
    }

    void (async () => {
      const localUrl = await resolveLocalMusic();

      if (localUrl) {
        try {
          if (!audioRef.current) {
            const audio = new Audio();
            audio.loop = true;
            audio.preload = 'auto';
            audioRef.current = audio;
          }
          audioRef.current.src = localUrl;
          await audioRef.current.play();
          playingRef.current = true;
          setSource('file');
          setPlaying(true);
          return;
        } catch {
          audioRef.current?.pause();
        }
      }

      setSource('synth');
      await startSynth();
    })();
  }, [startSynth, stop]);

  useEffect(() => () => {
    playingRef.current = false;
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    contextRef.current?.close().catch(() => undefined);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
      audioRef.current = null;
    }
  }, []);

  return { playing, source, toggle, audioRef };
};

const FoliageMaterial = shaderMaterial(
  { uTime: 0, uColor: new THREE.Color(CONFIG.colors.emerald), uProgress: 0 },
  `uniform float uTime; uniform float uProgress;
  attribute vec3 aTargetPos; attribute float aRandom;
  varying float vLight; varying float vHue;
  void main() {
    float t = smoothstep(0.0, 1.0, uProgress);
    float wave = uTime * 0.7 + aRandom * 35.0 + aTargetPos.y * 0.65;
    vec3 drift = vec3(sin(wave), cos(wave * 0.8), sin(wave * 0.7)) * 0.13;
    vec3 pos = mix(position, aTargetPos + drift, t);
    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    vLight = 0.65 + 0.35 * sin(wave * 2.0);
    vHue = aRandom;
    gl_PointSize = (42.0 + 55.0 * aRandom) / max(1.0, -mv.z);
    gl_Position = projectionMatrix * mv;
  }`,
  `uniform vec3 uColor; varying float vLight; varying float vHue;
  void main() {
    float r = length(gl_PointCoord - vec2(0.5)) * 2.0;
    if (r > 1.0) discard;
    float glow = pow(1.0 - r, 1.5);
    vec3 color = mix(uColor, vec3(0.23, 0.65, 1.0), vHue * 0.65);
    color = mix(color, vec3(0.8, 1.0, 0.91), glow * vHue * 0.65);
    gl_FragColor = vec4(color * (1.0 + vLight), glow * vLight);
  }`
);
extend({ FoliageMaterial });

// --- Helper: Tree Shape ---
const getTreePosition = () => {
  const h = CONFIG.tree.height; const rBase = CONFIG.tree.radius;
  const y = (Math.random() * h) - (h / 2); const normalizedY = (y + (h/2)) / h;
  const currentRadius = rBase * (1 - normalizedY); const theta = Math.random() * Math.PI * 2;
  const r = Math.random() * currentRadius;
  return [r * Math.cos(theta), y, r * Math.sin(theta)];
};

// --- Helpers: 程序化贴图与舞台装饰 ---
const createRadialTexture = (stops: Array<[number, string]>) => {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const gradient = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    stops.forEach(([offset, color]) => gradient.addColorStop(offset, color));
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 256, 256);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
};

const DreamBackground = () => {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1536;
    canvas.height = 768;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const base = ctx.createLinearGradient(0, 0, 0, canvas.height);
      base.addColorStop(0, '#080d26');
      base.addColorStop(0.48, '#071c32');
      base.addColorStop(1, '#020918');
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const clouds: Array<[number, number, number, string]> = [
        [260, 280, 250, '30, 109, 139'],
        [560, 180, 220, '86, 58, 145'],
        [820, 340, 260, '23, 112, 128'],
        [1150, 210, 240, '78, 60, 148'],
        [1430, 300, 220, '30, 109, 139']
      ];
      for (const [x, y, radius, color] of clouds) {
        const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
        gradient.addColorStop(0, 'rgba(' + color + ',0.48)');
        gradient.addColorStop(0.5, 'rgba(' + color + ',0.17)');
        gradient.addColorStop(1, 'rgba(' + color + ',0)');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
    }
    const result = new THREE.CanvasTexture(canvas);
    result.colorSpace = THREE.SRGBColorSpace;
    return result;
  }, []);
  return (
    <mesh renderOrder={-10}>
      <sphereGeometry args={[140, 32, 16]} />
      <meshBasicMaterial map={texture} side={THREE.BackSide} depthWrite={false} />
    </mesh>
  );
};

const Stage = () => {
  const glowTexture = useMemo(
    () => createRadialTexture([
      [0, 'rgba(255, 214, 150, 0.55)'],
      [0.42, 'rgba(255, 158, 199, 0.16)'],
      [1, 'rgba(255, 214, 150, 0)']
    ]),
    []
  );

  return (
    <group position={[0, -11.38, 0]}>
      <mesh>
        <cylinderGeometry args={[11.75, 12.35, 0.55, 96]} />
        <meshStandardMaterial color="#17100E" metalness={0.58} roughness={0.27} />
      </mesh>
      <mesh position={[0, 0.286, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[10.72, 96]} />
        <meshStandardMaterial color="#241713" metalness={0.28} roughness={0.38} />
      </mesh>
      <mesh position={[0, 0.294, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[10.72, 11.72, 96]} />
        <meshStandardMaterial
          color={CONFIG.colors.gold}
          emissive={CONFIG.colors.gold}
          emissiveIntensity={0.52}
          metalness={0.95}
          roughness={0.16}
        />
      </mesh>
      <mesh position={[0, 0.305, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[25, 25]} />
        <meshBasicMaterial
          map={glowTexture}
          transparent
          opacity={0.9}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
};

const GroundGifts = () => {
  const gifts = useMemo(() => {
    return Array.from({ length: CONFIG.counts.groundGifts }, (_, i) => {
      const angle = (i / CONFIG.counts.groundGifts) * Math.PI * 2 + (Math.random() - 0.5) * 0.32;
      const radius = 9.65 + Math.random() * 1.55;
      const width = 0.72 + Math.random() * 0.72;
      const height = 0.55 + Math.random() * 0.78;
      const depth = 0.72 + Math.random() * 0.72;
      return {
        position: [Math.cos(angle) * radius, -11.08, Math.sin(angle) * radius] as [number, number, number],
        rotationY: -angle + Math.PI / 2 + (Math.random() - 0.5) * 0.35,
        width,
        height,
        depth,
        color: CONFIG.colors.giftColors[i % CONFIG.colors.giftColors.length],
        ribbon: i % 3 === 0 ? CONFIG.colors.blush : CONFIG.colors.gold
      };
    });
  }, []);

  return (
    <group>
      {gifts.map((gift, i) => (
        <group key={i} position={gift.position} rotation={[0, gift.rotationY, 0]}>
          <mesh position={[0, gift.height / 2, 0]}>
            <boxGeometry args={[gift.width, gift.height, gift.depth]} />
            <meshStandardMaterial
              color={gift.color}
              roughness={0.32}
              metalness={0.3}
              emissive={gift.color}
              emissiveIntensity={0.08}
            />
          </mesh>
          <mesh position={[0, gift.height / 2, 0]}>
            <boxGeometry args={[gift.width * 1.045, gift.height * 1.045, gift.depth * 0.13]} />
            <meshStandardMaterial
              color={gift.ribbon}
              roughness={0.18}
              metalness={0.82}
              emissive={gift.ribbon}
              emissiveIntensity={0.16}
            />
          </mesh>
          <mesh position={[0, gift.height / 2, 0]}>
            <boxGeometry args={[gift.width * 0.13, gift.height * 1.045, gift.depth * 1.045]} />
            <meshStandardMaterial
              color={gift.ribbon}
              roughness={0.18}
              metalness={0.82}
              emissive={gift.ribbon}
              emissiveIntensity={0.16}
            />
          </mesh>
          <mesh position={[-gift.width * 0.11, gift.height + 0.08, 0]} scale={[1.35, 0.55, 0.72]}>
            <sphereGeometry args={[0.12, 12, 8]} />
            <meshStandardMaterial color={gift.ribbon} metalness={0.75} roughness={0.2} />
          </mesh>
          <mesh position={[gift.width * 0.11, gift.height + 0.08, 0]} scale={[1.35, 0.55, 0.72]}>
            <sphereGeometry args={[0.12, 12, 8]} />
            <meshStandardMaterial color={gift.ribbon} metalness={0.75} roughness={0.2} />
          </mesh>
        </group>
      ))}
    </group>
  );
};

const SpiralGarland = ({
  state,
  color,
  radius = 0.052,
  turns = 3.15,
  phase = 0
}: {
  state: 'CHAOS' | 'FORMED';
  color: string;
  radius?: number;
  turns?: number;
  phase?: number;
}) => {
  const materialRef = useRef<THREE.MeshStandardMaterial>(null);

  const geometry = useMemo(() => {
    const points: THREE.Vector3[] = [];
    const segments = 260;
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const y = -10.35 + t * 21.1;
      const normalizedY = (y + CONFIG.tree.height / 2) / CONFIG.tree.height;
      const currentRadius = CONFIG.tree.radius * (1 - normalizedY) + 0.62;
      const angle = phase + t * turns * Math.PI * 2;
      points.push(new THREE.Vector3(
        Math.cos(angle) * currentRadius,
        y,
        Math.sin(angle) * currentRadius
      ));
    }
    const curve = new THREE.CatmullRomCurve3(points);
    return new THREE.TubeGeometry(curve, 280, radius, 8, false);
  }, [phase, radius, turns]);

  useFrame((rootState, delta) => {
    if (!materialRef.current) return;
    const targetOpacity = state === 'FORMED' ? 0.95 : 0;
    materialRef.current.opacity = MathUtils.damp(materialRef.current.opacity, targetOpacity, 2.4, delta);
    materialRef.current.emissiveIntensity = 2.15 + Math.sin(rootState.clock.elapsedTime * 2.2 + phase) * 0.35;
  });

  return (
    <mesh geometry={geometry}>
      <meshStandardMaterial
        ref={materialRef}
        color={color}
        emissive={color}
        emissiveIntensity={2.4}
        transparent
        opacity={0}
        depthWrite={false}
        toneMapped={false}
      />
    </mesh>
  );
};

const Snowfall = () => {
  const geometryRef = useRef<THREE.BufferGeometry>(null);
  const positions = useMemo(() => {
    const count = 820;
    const values = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      values[i * 3] = (Math.random() - 0.5) * 100;
      values[i * 3 + 1] = Math.random() * 58 - 26;
      values[i * 3 + 2] = (Math.random() - 0.5) * 56;
    }
    return values;
  }, []);
  const drift = useMemo(
    () => Array.from({ length: positions.length / 3 }, () => ({
      fall: 0.8 + Math.random() * 1.8,
      sway: 0.25 + Math.random() * 0.75,
      phase: Math.random() * Math.PI * 2,
      size: Math.random()
    })),
    [positions]
  );

  useFrame(({ clock }, delta) => {
    const geometry = geometryRef.current;
    if (!geometry) return;
    const attribute = geometry.getAttribute('position') as THREE.BufferAttribute;
    const time = clock.elapsedTime;
    for (let i = 0; i < drift.length; i++) {
      const y = attribute.getY(i) - drift[i].fall * delta;
      attribute.setY(i, y < -27 ? 32 + Math.random() * 8 : y);
      attribute.setX(i, attribute.getX(i) + Math.sin(time * 0.55 + drift[i].phase) * drift[i].sway * delta);
    }
    attribute.needsUpdate = true;
  });

  return (
    <points frustumCulled={false}>
      <bufferGeometry ref={geometryRef}>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        color="#dff7ff"
        size={0.13}
        transparent
        opacity={0.68}
        sizeAttenuation
        depthWrite={false}
        toneMapped={false}
      />
    </points>
  );
};
const GarlandDust = ({ state }: { state: 'CHAOS' | 'FORMED' }) => {
  const geometryRef = useRef<THREE.BufferGeometry>(null);
  const materialRef = useRef<THREE.PointsMaterial>(null);
  const positions = useMemo(() => new Float32Array(900 * 3), []);
  const offsets = useMemo(() => Array.from({ length: 900 }, () => [
    (Math.random() - 0.5) * 0.55,
    (Math.random() - 0.5) * 0.55
  ]), []);

  useFrame(({ clock }, delta) => {
    const geometry = geometryRef.current;
    const material = materialRef.current;
    if (!geometry || !material) return;
    const attribute = geometry.getAttribute('position') as THREE.BufferAttribute;
    const time = clock.elapsedTime;
    for (let i = 0; i < offsets.length; i++) {
      const t = (i / offsets.length + time * 0.025) % 1;
      const y = -10.35 + t * 21.1;
      const radius = CONFIG.tree.radius * (1 - (y + CONFIG.tree.height / 2) / CONFIG.tree.height) + 0.62 + offsets[i][0];
      const angle = t * 3.2 * Math.PI * 2;
      attribute.setXYZ(i, Math.cos(angle) * radius, y + offsets[i][1], Math.sin(angle) * radius);
    }
    attribute.needsUpdate = true;
    material.opacity = MathUtils.damp(material.opacity, state === 'FORMED' ? 0.85 : 0, 2.4, delta);
  });

  return (
    <points frustumCulled={false}>
      <bufferGeometry ref={geometryRef}>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        ref={materialRef}
        color="#ffe3a0"
        size={0.14}
        transparent
        opacity={0}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
        toneMapped={false}
      />
    </points>
  );
};
const PhotoHaloField = ({ state }: { state: 'CHAOS' | 'FORMED' }) => {
  const materialRef = useRef<THREE.PointsMaterial>(null);
  const glowTexture = useMemo(
    () => createRadialTexture([
      [0, 'rgba(255,255,255,0.95)'],
      [0.34, 'rgba(255,255,255,0.32)'],
      [1, 'rgba(255,255,255,0)']
    ]),
    []
  );

  const { positions, colors } = useMemo(() => {
    const count = CONFIG.counts.halos;
    const positionArray = new Float32Array(count * 3);
    const colorArray = new Float32Array(count * 3);
    const palette = [
      new THREE.Color(CONFIG.colors.gold),
      new THREE.Color(CONFIG.colors.blush),
      new THREE.Color(CONFIG.colors.lavender),
      new THREE.Color(CONFIG.colors.champagne)
    ];

    for (let i = 0; i < count; i++) {
      const y = (Math.random() * CONFIG.tree.height) - CONFIG.tree.height / 2;
      const normalizedY = (y + CONFIG.tree.height / 2) / CONFIG.tree.height;
      const currentRadius = CONFIG.tree.radius * (1 - normalizedY) + 0.9;
      const angle = Math.random() * Math.PI * 2;
      positionArray[i * 3] = Math.cos(angle) * currentRadius;
      positionArray[i * 3 + 1] = y;
      positionArray[i * 3 + 2] = Math.sin(angle) * currentRadius;

      const color = palette[i % palette.length];
      colorArray[i * 3] = color.r;
      colorArray[i * 3 + 1] = color.g;
      colorArray[i * 3 + 2] = color.b;
    }
    return { positions: positionArray, colors: colorArray };
  }, []);

  useFrame((_, delta) => {
    if (!materialRef.current) return;
    const targetOpacity = state === 'FORMED' ? 0.72 : 0;
    materialRef.current.opacity = MathUtils.damp(materialRef.current.opacity, targetOpacity, 2, delta);
  });

  return (
    <points>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-color" args={[colors, 3]} />
      </bufferGeometry>
      <pointsMaterial
        ref={materialRef}
        map={glowTexture}
        size={1.35}
        vertexColors
        transparent
        opacity={0}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
        sizeAttenuation
        toneMapped={false}
      />
    </points>
  );
};

const TreeBody = ({ state }: { state: 'CHAOS' | 'FORMED' }) => {
  const groupRef = useRef<THREE.Group>(null);
  const growthRef = useRef(0);

  const layers = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const baseY = -8.92 + i * 2.58;
      const height = 4.95;
      const normalizedBase = (baseY + CONFIG.tree.height / 2) / CONFIG.tree.height;
      const treeRadius = CONFIG.tree.radius * (1 - normalizedBase);
      return {
        baseY,
        height,
        centerY: baseY + height / 2,
        radius: Math.max(treeRadius * 0.98 + 0.35, 0.72),
        rotationY: i * 0.37
      };
    });
  }, []);

  useFrame((_, delta) => {
    const target = state === 'FORMED' ? 1 : 0;
    growthRef.current = MathUtils.damp(growthRef.current, target, 2.3, delta);
    if (!groupRef.current) return;

    const growth = Math.max(growthRef.current, 0.001);
    groupRef.current.visible = growthRef.current > 0.015;
    groupRef.current.scale.setScalar(growth);
  });

  return (
    <group ref={groupRef} visible={false}>
      {/* 树干 */}
      <mesh position={[0, -8.82, 0]}>
        <cylinderGeometry args={[0.62, 1.02, 4.65, 20]} />
        <meshStandardMaterial
          color="#8A542F"
          roughness={0.88}
          metalness={0.02}
          emissive="#4A260F"
          emissiveIntensity={0.5}
        />
      </mesh>

      {/* 分层低多边形树叶，形成更扎实的树冠轮廓 */}
      {layers.map((layer, i) => (
        <mesh
          key={i}
          position={[0, layer.centerY, 0]}
          rotation={[0, layer.rotationY, 0]}
        >
          <coneGeometry args={[layer.radius, layer.height, 14, 1, false]} />
          <meshStandardMaterial
            color={i % 2 === 0 ? '#053821' : '#074A2D'}
            roughness={0.96}
            metalness={0}
            flatShading
            emissive="#021F13"
            emissiveIntensity={0.12}
            transparent
            opacity={0.18}
            depthWrite={false}
          />
        </mesh>
      ))}
    </group>
  );
};

// --- Component: Foliage ---
const Foliage = ({ state }: { state: 'CHAOS' | 'FORMED' }) => {
  const materialRef = useRef<any>(null);
  const { positions, targetPositions, randoms } = useMemo(() => {
    const count = CONFIG.counts.foliage;
    const positions = new Float32Array(count * 3); const targetPositions = new Float32Array(count * 3); const randoms = new Float32Array(count);
    const spherePoints = random.inSphere(new Float32Array(count * 3), { radius: 25 }) as Float32Array;
    for (let i = 0; i < count; i++) {
      positions[i*3] = spherePoints[i*3]; positions[i*3+1] = spherePoints[i*3+1]; positions[i*3+2] = spherePoints[i*3+2];
      const [tx, ty, tz] = getTreePosition();
      targetPositions[i*3] = tx; targetPositions[i*3+1] = ty; targetPositions[i*3+2] = tz;
      randoms[i] = Math.random();
    }
    return { positions, targetPositions, randoms };
  }, []);
  useFrame((rootState, delta) => {
    if (materialRef.current) {
      materialRef.current.uTime = rootState.clock.elapsedTime;
      const targetProgress = state === 'FORMED' ? 1 : 0;
      materialRef.current.uProgress = MathUtils.damp(materialRef.current.uProgress, targetProgress, 1.5, delta);
    }
  });
  return (
    <points>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-aTargetPos" args={[targetPositions, 3]} />
        <bufferAttribute attach="attributes-aRandom" args={[randoms, 1]} />
      </bufferGeometry>
      {/* @ts-ignore */}
      <foliageMaterial ref={materialRef} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
    </points>
  );
};

// --- Component: Photo Ornaments (Double-Sided Polaroid) ---
const PhotoOrnaments = ({
  state,
  onSelect
}: {
  state: 'CHAOS' | 'FORMED';
  onSelect: (photoIndex: number) => void;
}) => {
  const textures = useTexture(CONFIG.photos.body);
  const count = CONFIG.counts.ornaments;
  const groupRef = useRef<THREE.Group>(null);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const hoveredRef = useRef<number | null>(null);
  const pointerDownRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    hoveredRef.current = hoveredIndex;
  }, [hoveredIndex]);

  const borderGeometry = useMemo(() => new THREE.PlaneGeometry(1.2, 1.5), []);
  const photoGeometry = useMemo(() => new THREE.PlaneGeometry(1, 1), []);

  const data = useMemo(() => {
    return new Array(count).fill(0).map((_, i) => {
      const chaosPos = new THREE.Vector3((Math.random()-0.5)*70, (Math.random()-0.5)*70, (Math.random()-0.5)*70);
      const h = CONFIG.tree.height;
      // 底部留出树干区域，避免拍立得把树干完全遮住
      const y = -8.35 + Math.random() * (h - 2.55);
      const rBase = CONFIG.tree.radius;
      const currentRadius = (rBase * (1 - (y + (h/2)) / h)) + 0.5;
      const theta = Math.random() * Math.PI * 2;
      const targetPos = new THREE.Vector3(currentRadius * Math.cos(theta), y, currentRadius * Math.sin(theta));

      const isBig = Math.random() < 0.2;
      const baseScale = isBig ? 2.2 : 0.8 + Math.random() * 0.6;
      const weight = 0.8 + Math.random() * 1.2;
      const borderColor = CONFIG.colors.borders[Math.floor(Math.random() * CONFIG.colors.borders.length)];

      const rotationSpeed = {
        x: (Math.random() - 0.5) * 1.0,
        y: (Math.random() - 0.5) * 1.0,
        z: (Math.random() - 0.5) * 1.0
      };
      const chaosRotation = new THREE.Euler(Math.random()*Math.PI, Math.random()*Math.PI, Math.random()*Math.PI);

      return {
        chaosPos, targetPos, scale: baseScale, weight,
        textureIndex: i % textures.length,
        borderColor,
        currentPos: chaosPos.clone(),
        chaosRotation,
        rotationSpeed,
        wobbleOffset: Math.random() * 10,
        wobbleSpeed: 0.5 + Math.random() * 0.5
      };
    });
  }, [textures, count]);

  useFrame((stateObj, delta) => {
    if (!groupRef.current) return;
    const isFormed = state === 'FORMED';
    const time = stateObj.clock.elapsedTime;

    groupRef.current.children.forEach((group, i) => {
      const objData = data[i];
      const target = isFormed ? objData.targetPos : objData.chaosPos;

      objData.currentPos.lerp(target, delta * (isFormed ? 0.8 * objData.weight : 0.5));
      group.position.copy(objData.currentPos);

      const hoverScale = hoveredRef.current === i ? 1.18 : 1;
      const targetScale = objData.scale * hoverScale;
      const nextScale = MathUtils.damp(group.scale.x, targetScale, 10, delta);
      group.scale.setScalar(nextScale);

      if (isFormed) {
         const targetLookPos = new THREE.Vector3(group.position.x * 2, group.position.y + 0.5, group.position.z * 2);
         group.lookAt(targetLookPos);

         const wobbleX = Math.sin(time * objData.wobbleSpeed + objData.wobbleOffset) * 0.05;
         const wobbleZ = Math.cos(time * objData.wobbleSpeed * 0.8 + objData.wobbleOffset) * 0.05;
         group.rotation.x += wobbleX;
         group.rotation.z += wobbleZ;

      } else {
         group.rotation.x += delta * objData.rotationSpeed.x;
         group.rotation.y += delta * objData.rotationSpeed.y;
         group.rotation.z += delta * objData.rotationSpeed.z;
      }
    });
  });

  return (
    <group ref={groupRef}>
      {data.map((obj, i) => (
        <group
          key={i}
          scale={[obj.scale, obj.scale, obj.scale]}
          rotation={state === 'CHAOS' ? obj.chaosRotation : [0, 0, 0]}
          onPointerDown={(event) => {
            pointerDownRef.current = {
              x: event.nativeEvent.clientX,
              y: event.nativeEvent.clientY
            };
          }}
          onPointerOver={(event) => {
            event.stopPropagation();
            setHoveredIndex(i);
            document.body.style.cursor = 'pointer';
          }}
          onPointerOut={() => {
            setHoveredIndex(null);
            document.body.style.cursor = '';
          }}
          onClick={(event) => {
            event.stopPropagation();
            const down = pointerDownRef.current;
            const nativeEvent = event.nativeEvent;
            if (down && Math.hypot(nativeEvent.clientX - down.x, nativeEvent.clientY - down.y) > 8) return;
            onSelect(obj.textureIndex);
          }}
        >
          {/* 正面 */}
          <group position={[0, 0, 0.015]}>
            <mesh geometry={photoGeometry}>
              <meshStandardMaterial
                map={textures[obj.textureIndex]}
                roughness={0.5} metalness={0}
                emissive={CONFIG.colors.white} emissiveMap={textures[obj.textureIndex]} emissiveIntensity={0.52}
                side={THREE.FrontSide}
              />
            </mesh>
            <mesh geometry={borderGeometry} position={[0, -0.15, -0.01]}>
              <meshStandardMaterial
                color={obj.borderColor}
                roughness={0.62}
                metalness={0.04}
                emissive={obj.borderColor}
                emissiveIntensity={0.26}
                side={THREE.FrontSide}
              />
            </mesh>
          </group>
          {/* 背面 */}
          <group position={[0, 0, -0.015]} rotation={[0, Math.PI, 0]}>
            <mesh geometry={photoGeometry}>
              <meshStandardMaterial
                map={textures[obj.textureIndex]}
                roughness={0.5} metalness={0}
                emissive={CONFIG.colors.white} emissiveMap={textures[obj.textureIndex]} emissiveIntensity={0.52}
                side={THREE.FrontSide}
              />
            </mesh>
            <mesh geometry={borderGeometry} position={[0, -0.15, -0.01]}>
              <meshStandardMaterial
                color={obj.borderColor}
                roughness={0.62}
                metalness={0.04}
                emissive={obj.borderColor}
                emissiveIntensity={0.26}
                side={THREE.FrontSide}
              />
            </mesh>
          </group>
        </group>
      ))}
    </group>
  );
};

// --- Component: Christmas Elements ---
const ChristmasElements = ({ state }: { state: 'CHAOS' | 'FORMED' }) => {
  const count = CONFIG.counts.elements;
  const groupRef = useRef<THREE.Group>(null);

  const boxGeometry = useMemo(() => new THREE.BoxGeometry(0.8, 0.8, 0.8), []);
  const sphereGeometry = useMemo(() => new THREE.SphereGeometry(0.5, 16, 16), []);
  const caneGeometry = useMemo(() => new THREE.CylinderGeometry(0.15, 0.15, 1.2, 8), []);

  const data = useMemo(() => {
    return new Array(count).fill(0).map(() => {
      const chaosPos = new THREE.Vector3((Math.random()-0.5)*60, (Math.random()-0.5)*60, (Math.random()-0.5)*60);
      const h = CONFIG.tree.height;
      const y = (Math.random() * h) - (h / 2);
      const rBase = CONFIG.tree.radius;
      const currentRadius = (rBase * (1 - (y + (h/2)) / h)) * 0.95;
      const theta = Math.random() * Math.PI * 2;

      const targetPos = new THREE.Vector3(currentRadius * Math.cos(theta), y, currentRadius * Math.sin(theta));

      const type = Math.floor(Math.random() * 3);
      let color; let scale = 1;
      if (type === 0) { color = CONFIG.colors.giftColors[Math.floor(Math.random() * CONFIG.colors.giftColors.length)]; scale = 0.8 + Math.random() * 0.4; }
      else if (type === 1) { color = CONFIG.colors.giftColors[Math.floor(Math.random() * CONFIG.colors.giftColors.length)]; scale = 0.6 + Math.random() * 0.4; }
      else { color = Math.random() > 0.5 ? CONFIG.colors.red : CONFIG.colors.white; scale = 0.7 + Math.random() * 0.3; }

      const rotationSpeed = { x: (Math.random()-0.5)*2.0, y: (Math.random()-0.5)*2.0, z: (Math.random()-0.5)*2.0 };
      return { type, chaosPos, targetPos, color, scale, currentPos: chaosPos.clone(), chaosRotation: new THREE.Euler(Math.random()*Math.PI, Math.random()*Math.PI, Math.random()*Math.PI), rotationSpeed };
    });
  }, [boxGeometry, sphereGeometry, caneGeometry]);

  useFrame((_, delta) => {
    if (!groupRef.current) return;
    const isFormed = state === 'FORMED';
    groupRef.current.children.forEach((child, i) => {
      const mesh = child as THREE.Mesh;
      const objData = data[i];
      const target = isFormed ? objData.targetPos : objData.chaosPos;
      objData.currentPos.lerp(target, delta * 1.5);
      mesh.position.copy(objData.currentPos);
      mesh.rotation.x += delta * objData.rotationSpeed.x; mesh.rotation.y += delta * objData.rotationSpeed.y; mesh.rotation.z += delta * objData.rotationSpeed.z;
    });
  });

  return (
    <group ref={groupRef}>
      {data.map((obj, i) => {
        let geometry; if (obj.type === 0) geometry = boxGeometry; else if (obj.type === 1) geometry = sphereGeometry; else geometry = caneGeometry;
        return ( <mesh key={i} scale={[obj.scale, obj.scale, obj.scale]} geometry={geometry} rotation={obj.chaosRotation}>
          <meshStandardMaterial color={obj.color} roughness={0.3} metalness={0.4} emissive={obj.color} emissiveIntensity={0.52} />
        </mesh> )})}
    </group>
  );
};

// --- Component: Fairy Lights ---
const FairyLights = ({ state }: { state: 'CHAOS' | 'FORMED' }) => {
  const count = CONFIG.counts.lights;
  const groupRef = useRef<THREE.Group>(null);
  const geometry = useMemo(() => new THREE.SphereGeometry(0.8, 8, 8), []);

  const data = useMemo(() => {
    return new Array(count).fill(0).map(() => {
      const chaosPos = new THREE.Vector3((Math.random()-0.5)*60, (Math.random()-0.5)*60, (Math.random()-0.5)*60);
      const h = CONFIG.tree.height; const y = (Math.random() * h) - (h / 2); const rBase = CONFIG.tree.radius;
      const currentRadius = (rBase * (1 - (y + (h/2)) / h)) + 0.3; const theta = Math.random() * Math.PI * 2;
      const targetPos = new THREE.Vector3(currentRadius * Math.cos(theta), y, currentRadius * Math.sin(theta));
      const color = CONFIG.colors.lights[Math.floor(Math.random() * CONFIG.colors.lights.length)];
      const speed = 2 + Math.random() * 3;
      return { chaosPos, targetPos, color, speed, currentPos: chaosPos.clone(), timeOffset: Math.random() * 100 };
    });
  }, []);

  useFrame((stateObj, delta) => {
    if (!groupRef.current) return;
    const isFormed = state === 'FORMED';
    const time = stateObj.clock.elapsedTime;
    groupRef.current.children.forEach((child, i) => {
      const objData = data[i];
      const target = isFormed ? objData.targetPos : objData.chaosPos;
      objData.currentPos.lerp(target, delta * 2.0);
      const mesh = child as THREE.Mesh;
      mesh.position.copy(objData.currentPos);
      const intensity = (Math.sin(time * objData.speed + objData.timeOffset) + 1) / 2;
      if (mesh.material) { (mesh.material as THREE.MeshStandardMaterial).emissiveIntensity = isFormed ? 3 + intensity * 4 : 0; }
    });
  });

  return (
    <group ref={groupRef}>
      {data.map((obj, i) => ( <mesh key={i} scale={[0.15, 0.15, 0.15]} geometry={geometry}>
          <meshStandardMaterial color={obj.color} emissive={obj.color} emissiveIntensity={0} toneMapped={false} />
        </mesh> ))}
    </group>
  );
};

// --- Component: Top Star (No Photo, Pure Gold 3D Star) ---
const TopStar = ({ state }: { state: 'CHAOS' | 'FORMED' }) => {
  const groupRef = useRef<THREE.Group>(null);

  const starShape = useMemo(() => {
    const shape = new THREE.Shape();
    const outerRadius = 1.3; const innerRadius = 0.7; const points = 5;
    for (let i = 0; i < points * 2; i++) {
      const radius = i % 2 === 0 ? outerRadius : innerRadius;
      const angle = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
      i === 0 ? shape.moveTo(radius*Math.cos(angle), radius*Math.sin(angle)) : shape.lineTo(radius*Math.cos(angle), radius*Math.sin(angle));
    }
    shape.closePath();
    return shape;
  }, []);

  const starGeometry = useMemo(() => {
    return new THREE.ExtrudeGeometry(starShape, {
      depth: 0.4, // 增加一点厚度
      bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.1, bevelSegments: 3,
    });
  }, [starShape]);

  // 纯金材质
  const goldMaterial = useMemo(() => new THREE.MeshStandardMaterial({
    color: CONFIG.colors.gold,
    emissive: CONFIG.colors.gold,
    emissiveIntensity: 1.8,
    roughness: 0.1,
    metalness: 1.0,
  }), []);

  const haloTexture = useMemo(
    () => createRadialTexture([
      [0, 'rgba(255, 236, 170, 0.95)'],
      [0.28, 'rgba(255, 190, 110, 0.38)'],
      [1, 'rgba(255, 190, 110, 0)']
    ]),
    []
  );

  useFrame((_, delta) => {
    if (groupRef.current) {
      groupRef.current.rotation.y += delta * 0.5;
      const targetScale = state === 'FORMED' ? 1 : 0;
      groupRef.current.scale.lerp(new THREE.Vector3(targetScale, targetScale, targetScale), delta * 3);
    }
  });

  return (
    <group ref={groupRef} position={[0, CONFIG.tree.height / 2 + 1.8, 0]}>
      <Float speed={2} rotationIntensity={0.2} floatIntensity={0.2}>
        <sprite scale={[7.5, 7.5, 1]}>
          <spriteMaterial
            map={haloTexture}
            color={CONFIG.colors.gold}
            transparent
            opacity={0.78}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </sprite>
        <mesh geometry={starGeometry} material={goldMaterial} />
      </Float>
    </group>
  );
};

// --- Main Scene Experience ---
type MotionRef = { current: { yaw: number; pitch: number } };

const Experience = ({
  sceneState,
  motionRef,
  onSelectPhoto
}: {
  sceneState: 'CHAOS' | 'FORMED';
  motionRef: MotionRef;
  onSelectPhoto: (photoIndex: number) => void;
}) => {
  const controlsRef = useRef<any>(null);
  const idleTimeRef = useRef(0);

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;
    const { yaw, pitch } = motionRef.current;
    const active = Math.abs(yaw) > 0.0002 || Math.abs(pitch) > 0.0002;

    if (active) {
      // 手掌移动：yaw 控制水平旋转，pitch 控制俯仰
      controls.setAzimuthalAngle(controls.getAzimuthalAngle() + yaw);
      const nextPolar = THREE.MathUtils.clamp(
        controls.getPolarAngle() + pitch,
        Math.PI / 3.2,
        Math.PI / 1.7
      );
      controls.setPolarAngle(nextPolar);
      controls.update();
      idleTimeRef.current = 0;
    } else {
      idleTimeRef.current += delta;
      // 聚合成树后，无手势操作时缓慢自转
      if (sceneState === 'FORMED' && idleTimeRef.current > 1.5) {
        controls.setAzimuthalAngle(controls.getAzimuthalAngle() + delta * 0.08);
        controls.update();
      }
    }
  });

  return (
    <>
      <PerspectiveCamera makeDefault position={[0, 4, 42]} fov={48} />
      <OrbitControls ref={controlsRef} target={[0, -1, 0]} enablePan={false} enableZoom={true} minDistance={27} maxDistance={90} maxPolarAngle={Math.PI / 1.7} />

      <DreamBackground />
      <Stars radius={100} depth={50} count={6500} factor={4} saturation={0.35} fade speed={0.55} />
      <Snowfall />

      <ambientLight intensity={0.42} color="#24142B" />
      <hemisphereLight args={['#CBB8FF', '#241408', 0.48]} />
      <pointLight position={[30, 28, 30]} intensity={96} color={CONFIG.colors.warmLight} />
      <pointLight position={[-30, 12, -24]} intensity={62} color={CONFIG.colors.gold} />
      <pointLight position={[0, 4, 24]} intensity={38} color={CONFIG.colors.warmPink} />
      <pointLight position={[0, -14.5, 5]} intensity={32} distance={10} decay={2} color="#FFB36B" />
      <spotLight
        position={[0, 28, 14]}
        angle={0.52}
        penumbra={1}
        intensity={92}
        color="#FFE6B0"
      />

      <group position={[8, -1, 0]} scale={0.84}>
        <Stage />
        <GroundGifts />
        <TreeBody state={sceneState} />
        <Foliage state={sceneState} />
        <PhotoHaloField state={sceneState} />
        <SpiralGarland state={sceneState} color={CONFIG.colors.gold} radius={0.055} turns={3.2} />
        <GarlandDust state={sceneState} />
        <SpiralGarland state={sceneState} color={CONFIG.colors.blush} radius={0.026} turns={2.35} phase={Math.PI} />
        <Suspense fallback={null}>
           <PhotoOrnaments state={sceneState} onSelect={onSelectPhoto} />
           <ChristmasElements state={sceneState} />
           <FairyLights state={sceneState} />
           <TopStar state={sceneState} />
        </Suspense>
        <Sparkles count={420} scale={[36, 30, 36]} size={5} speed={0.35} opacity={0.55} color={CONFIG.colors.champagne} />
        <Sparkles count={260} scale={[32, 26, 32]} size={7} speed={0.24} opacity={0.36} color={CONFIG.colors.blush} />
      </group>

      <EffectComposer>
        <Bloom luminanceThreshold={0.72} luminanceSmoothing={0.16} intensity={1.02} radius={0.56} mipmapBlur />
        <Vignette eskil={false} offset={0.16} darkness={1.02} />
      </EffectComposer>
    </>
  );
};

// --- Gesture Controller ---
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const GestureController = ({ onGesture, onMove, onStatus, debugMode }: any) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // 用 ref 保存回调与调试开关，避免切换 DEBUG 时重建摄像头连接
  const debugRef = useRef(debugMode);
  const callbacksRef = useRef({ onGesture, onMove, onStatus });
  useEffect(() => { debugRef.current = debugMode; }, [debugMode]);
  useEffect(() => { callbacksRef.current = { onGesture, onMove, onStatus }; }, [onGesture, onMove, onStatus]);

  useEffect(() => {
    let cancelled = false;
    let gestureRecognizer: GestureRecognizer | null = null;
    let stream: MediaStream | null = null;
    let rafId = 0;
    let lastUiUpdate = 0;
    let lastUiText = '';
    let lastVideoTime = -1;
    let lastPose: { yaw: number; pitch: number } | null = null;

    const setStatus = (text: string, force = false) => {
      const now = performance.now();
      if (!force) {
        if (text === lastUiText) return;
        if (now - lastUiUpdate < 200) return;
      }
      lastUiText = text;
      lastUiUpdate = now;
      callbacksRef.current.onStatus(text);
    };

    const stopStream = () => {
      if (stream) {
        stream.getTracks().forEach(t => t.stop());
        stream = null;
      }
      const video = videoRef.current;
      if (video) {
        try { video.pause(); } catch { /* ignore */ }
        video.srcObject = null;
      }
    };

    const describeCameraError = (err: any) => {
      const name = err?.name || '';
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        return '摄像头权限被拒绝：点击地址栏左侧的相机图标允许访问，然后点「重试」';
      }
      if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        return '未检测到摄像头：请连接摄像头后点「重试」';
      }
      if (name === 'NotReadableError' || name === 'TrackStartError') {
        return '摄像头被其他程序占用：关闭腾讯会议 / 钉钉 / 相机 等占用摄像头的程序后点「重试」';
      }
      return '摄像头打开失败：' + (err?.message || name || '未知错误');
    };

    const setup = async () => {
      try {
        setStatus("DOWNLOADING AI...", true);
        const base = import.meta.env.BASE_URL;
        const vision = await FilesetResolver.forVisionTasks(`${base}mediapipe/wasm`);
        if (cancelled) return;

        const modelAssetPath = `${base}models/gesture_recognizer.task`;
        let recognizer: GestureRecognizer;
        try {
          recognizer = await GestureRecognizer.createFromOptions(vision, {
            baseOptions: { modelAssetPath, delegate: "GPU" },
            runningMode: "VIDEO",
            numHands: 1
          });
        } catch {
          // 部分显卡/浏览器不支持 GPU delegate，回退到 CPU
          recognizer = await GestureRecognizer.createFromOptions(vision, {
            baseOptions: { modelAssetPath, delegate: "CPU" },
            runningMode: "VIDEO",
            numHands: 1
          });
        }
        if (cancelled) { recognizer.close(); return; }
        gestureRecognizer = recognizer;

        setStatus("REQUESTING CAMERA...", true);
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          setStatus("ERROR: 当前浏览器不支持摄像头访问，请使用新版 Chrome / Edge", true);
          return;
        }

        // 摄像头可能被刚关闭的标签页短暂占用，失败时重试几次
        let lastErr: any = null;
        for (let attempt = 0; attempt < 3 && !cancelled; attempt++) {
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
              audio: false
            });
            lastErr = null;
            break;
          } catch (err: any) {
            lastErr = err;
            if (err?.name === 'NotAllowedError' || err?.name === 'NotFoundError' || err?.name === 'SecurityError') break;
            await new Promise(r => setTimeout(r, 700));
          }
        }
        if (cancelled) { stopStream(); return; }
        if (lastErr || !stream) {
          stopStream();
          setStatus(`ERROR: ${describeCameraError(lastErr)}`, true);
          return;
        }

        const video = videoRef.current;
        if (!video) { stopStream(); return; }
        video.srcObject = stream;
        try { await video.play(); } catch { /* 自动播放被拦截时忽略 */ }

        // 等待摄像头真正产出画面
        await new Promise<void>(resolve => {
          if (video.videoWidth > 0) { resolve(); return; }
          const onReady = () => {
            if (video.videoWidth > 0) {
              video.removeEventListener('loadeddata', onReady);
              video.removeEventListener('playing', onReady);
              resolve();
            }
          };
          video.addEventListener('loadeddata', onReady);
          video.addEventListener('playing', onReady);
        });
        if (cancelled) { stopStream(); return; }

        setStatus("AI READY: SHOW HAND", true);
        predictWebcam();
      } catch (err: any) {
        if (cancelled) return;
        setStatus(`ERROR: ${err?.message || 'AI 模型加载失败'}`, true);
      }
    };

    const sendMotion = (yaw: number, pitch: number) => {
      const prev = lastPose;
      if (prev && Math.abs(prev.yaw - yaw) < 0.0008 && Math.abs(prev.pitch - pitch) < 0.0008) return;
      lastPose = { yaw, pitch };
      callbacksRef.current.onMove(yaw, pitch);
    };

    const predictWebcam = () => {
      if (cancelled) return;
      rafId = requestAnimationFrame(predictWebcam);

      const video = videoRef.current;
      const canvas = canvasRef.current;
      const recognizer = gestureRecognizer;
      if (!video || !canvas || !recognizer) return;
      if (video.readyState < 2 || video.videoWidth === 0) return;
      if (video.currentTime === lastVideoTime) return; // 同一帧不重复识别
      lastVideoTime = video.currentTime;

      let results: ReturnType<GestureRecognizer['recognizeForVideo']>;
      try {
        results = recognizer.recognizeForVideo(video, performance.now());
      } catch {
        return;
      }

      if (debugRef.current) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          if (canvas.width !== video.videoWidth) canvas.width = video.videoWidth;
          if (canvas.height !== video.videoHeight) canvas.height = video.videoHeight;
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          if (results.landmarks) {
            const drawingUtils = new DrawingUtils(ctx);
            for (const landmarks of results.landmarks) {
              drawingUtils.drawConnectors(landmarks, GestureRecognizer.HAND_CONNECTIONS, { color: "#FFD700", lineWidth: 2 });
              drawingUtils.drawLandmarks(landmarks, { color: "#FF0000", lineWidth: 1 });
            }
          }
        }
      }

      const hand = results.landmarks?.[0];
      if (hand) {
        // 用手腕 + 四指根部的均值作为手掌中心，比单点更稳定
        const points = [0, 5, 9, 13, 17];
        let cx = 0, cy = 0;
        for (const i of points) { cx += hand[i].x; cy += hand[i].y; }
        cx /= points.length;
        cy /= points.length;

        const DEAD = 0.05; // 中心死区，手放中间不旋转
        const dx = 0.5 - cx; // 手在画面左侧 → dx > 0
        const dy = cy - 0.5; // 手在画面上方 → dy < 0
        const yaw = Math.abs(dx) > DEAD ? Math.sign(dx) * (Math.abs(dx) - DEAD) * 0.11 : 0;
        const pitch = Math.abs(dy) > DEAD ? Math.sign(dy) * (Math.abs(dy) - DEAD) * 0.07 : 0;
        sendMotion(yaw, pitch);
      } else {
        sendMotion(0, 0);
      }

      if (results.gestures.length > 0) {
        const name = results.gestures[0][0].categoryName;
        const score = results.gestures[0][0].score;
        if (score > 0.45) {
          if (name === "Open_Palm") callbacksRef.current.onGesture("CHAOS");
          if (name === "Closed_Fist") callbacksRef.current.onGesture("FORMED");
          if (debugRef.current) setStatus(`DETECTED: ${name} (${Math.round(score * 100)}%)`);
        }
      } else if (debugRef.current) {
        setStatus("AI READY: NO HAND");
      }
    };

    setup();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      stopStream();
      try { gestureRecognizer?.close(); } catch { /* ignore */ }
      gestureRecognizer = null;
    };
  }, []);

  return (
    <>
      <video ref={videoRef} style={{ opacity: debugMode ? 0.6 : 0, position: 'fixed', top: 0, right: 0, width: debugMode ? '320px' : '1px', zIndex: debugMode ? 100 : -1, pointerEvents: 'none', transform: 'scaleX(-1)' }} playsInline muted autoPlay />
      <canvas ref={canvasRef} style={{ position: 'fixed', top: 0, right: 0, width: debugMode ? '320px' : '1px', height: debugMode ? 'auto' : '1px', zIndex: debugMode ? 101 : -1, pointerEvents: 'none', transform: 'scaleX(-1)' }} />
    </>
  );
};

// --- App Entry ---
export default function GrandTreeApp() {
  const [sceneState, setSceneState] = useState<'CHAOS' | 'FORMED'>('FORMED');
  const [aiStatus, setAiStatus] = useState("INITIALIZING...");
  const [debugMode, setDebugMode] = useState(false);
  const [aiRetryKey, setAiRetryKey] = useState(0);
  const motionRef = useRef({ yaw: 0, pitch: 0 });
  const handleMove = useCallback((yaw: number, pitch: number) => {
    motionRef.current.yaw = yaw;
    motionRef.current.pitch = pitch;
  }, []);

  const { notes, updateNote } = usePhotoNotes();
  const music = useChristmasMusic();
  const glRef = useRef<THREE.WebGLRenderer | null>(null);
  const [selectedPhoto, setSelectedPhoto] = useState<number | null>(null);
  const [cardUrl, setCardUrl] = useState<string | null>(null);
  const [cardBusy, setCardBusy] = useState(false);

  const stepPhoto = useCallback((delta: number) => {
    setSelectedPhoto(current => {
      if (current === null) return current;
      const total = bodyPhotoPaths.length;
      return (current + delta + total) % total;
    });
  }, []);

  useEffect(() => {
    if (selectedPhoto === null) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelectedPhoto(null);
      if (event.key === 'ArrowLeft') stepPhoto(-1);
      if (event.key === 'ArrowRight') stepPhoto(1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedPhoto, stepPhoto]);

  const generateCard = useCallback(async () => {
    if (cardBusy) return;
    const gl = glRef.current;
    if (!gl) return;

    setCardBusy(true);
    try {
      if (sceneState !== 'FORMED') {
        setSceneState('FORMED');
        await new Promise(resolve => window.setTimeout(resolve, 4200));
      }

      await document.fonts.ready;
      const source = gl.domElement;
      const width = 1200;
      const height = 1600;
      const output = document.createElement('canvas');
      output.width = width;
      output.height = height;
      const ctx = output.getContext('2d');
      if (!ctx) return;

      const coverScale = Math.max(width / source.width, height / source.height);
      const drawWidth = source.width * coverScale;
      const drawHeight = source.height * coverScale;

      ctx.fillStyle = '#030504';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(source, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight);

      const topShade = ctx.createLinearGradient(0, 0, 0, 360);
      topShade.addColorStop(0, 'rgba(0,0,0,0.68)');
      topShade.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = topShade;
      ctx.fillRect(0, 0, width, 360);

      const bottomShade = ctx.createLinearGradient(0, height - 430, height, height);
      bottomShade.addColorStop(0, 'rgba(0,0,0,0)');
      bottomShade.addColorStop(1, 'rgba(0,0,0,0.78)');
      ctx.fillStyle = bottomShade;
      ctx.fillRect(0, height - 430, width, 430);

      ctx.strokeStyle = 'rgba(255, 215, 106, 0.82)';
      ctx.lineWidth = 5;
      ctx.strokeRect(46, 46, width - 92, height - 92);
      ctx.strokeStyle = 'rgba(255, 183, 213, 0.42)';
      ctx.lineWidth = 2;
      ctx.strokeRect(66, 66, width - 132, height - 132);

      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255, 232, 180, 0.78)';
      ctx.font = '600 26px Georgia, serif';
      ctx.fillText('CHRISTMAS MEMORY GALLERY', width / 2, 122);

      const titleGradient = ctx.createLinearGradient(300, 150, 900, 240);
      titleGradient.addColorStop(0, '#FFF0BD');
      titleGradient.addColorStop(0.52, '#FFD76A');
      titleGradient.addColorStop(1, '#FFB7D5');
      ctx.fillStyle = titleGradient;
      ctx.font = '700 82px Georgia, "Times New Roman", serif';
      ctx.fillText('Merry Christmas', width / 2, 226);

      ctx.fillStyle = 'rgba(255, 246, 232, 0.94)';
      ctx.font = '600 44px "Microsoft YaHei", "PingFang SC", sans-serif';
      ctx.fillText('愿所有温暖与思念，都在这个冬天相聚', width / 2, height - 188);

      const dateText = new Date().toLocaleDateString('zh-CN', {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      });
      ctx.fillStyle = 'rgba(255, 226, 176, 0.66)';
      ctx.font = '400 28px "Microsoft YaHei", sans-serif';
      ctx.fillText(dateText, width / 2, height - 122);

      setCardUrl(output.toDataURL('image/png'));
    } catch (error) {
      console.error('生成贺卡失败', error);
    } finally {
      setCardBusy(false);
    }
  }, [cardBusy, sceneState]);

  const isError = aiStatus.includes('ERROR');
  const currentNote = selectedPhoto === null
    ? EMPTY_NOTE
    : notes[String(selectedPhoto)] ?? EMPTY_NOTE;

  return (
    <div className="tree-app">
      <div className="scene-layer">
        <Canvas
          dpr={[1, 1.75]}
          gl={{
            toneMapping: THREE.ReinhardToneMapping,
            preserveDrawingBuffer: true
          }}
          shadows
          onCreated={({ gl }) => { glRef.current = gl; }}
        >
            <Experience
              sceneState={sceneState}
              motionRef={motionRef}
              onSelectPhoto={setSelectedPhoto}
            />
        </Canvas>
      </div>
      <GestureController key={aiRetryKey} onGesture={setSceneState} onMove={handleMove} onStatus={setAiStatus} debugMode={debugMode} />

      <div className="aurora-overlay" aria-hidden="true" />

      <Lyrics audioRef={music.audioRef} playing={music.playing} source={music.source} />
      <header className="hero-copy">
        <p className="hero-eyebrow"><span /> WINTER LIGHTS · 2025 <span /></p>
        <h1>Merry<br /><em>Christmas</em></h1>
        <p className="hero-chinese">今夜，星光落满枝头</p>
        <p className="hero-description">把冬夜的微光，聚成一场会呼吸的圣诞梦。</p>
        <button
          className="light-tree-button"
          onClick={() => setSceneState('FORMED')}
          disabled={sceneState === 'FORMED'}
        >
          <span aria-hidden="true">✧</span>
          {sceneState === 'FORMED' ? '圣诞树已点亮' : '点亮圣诞树'}
        </button>
        <p className="hero-footnote">用手势让星尘，在掌心重新相遇</p>
      </header>

      <div className="scene-caption" aria-hidden="true">
        <span className="caption-rule" />
        <span>星尘粒子 · 手势交互 · 圣诞记忆</span>
      </div>

      <div className="gesture-hint glass-panel">
        <span>🖐 张开：散开</span>
        <i />
        <span>✊ 握拳：聚合</span>
        <i />
        <span>移动手掌旋转视角</span>
      </div>

      <div className="controls">
        <button
          onClick={music.toggle}
          className={'control-btn tool-btn ' + (music.playing ? 'active' : '')}
          aria-pressed={music.playing}
          title={music.source === 'file' ? '播放本地 Lonely Christmas' : '播放内置圣诞旋律'}
        >
          <span className="btn-icon">{music.playing ? 'Ⅱ' : '♫'}</span>
          <span className="btn-label">{music.playing ? '暂停音乐' : '播放音乐'}</span>
        </button>
        <button
          onClick={() => void generateCard()}
          className="control-btn tool-btn"
          disabled={cardBusy}
        >
          <span className="btn-icon">▣</span>
          <span className="btn-label">{cardBusy ? '生成中…' : '生成贺卡'}</span>
        </button>
        <button
          onClick={() => setDebugMode(!debugMode)}
          className={'control-btn tool-btn debug-btn ' + (debugMode ? 'active' : '')}
        >
          <span className="btn-icon">⌖</span>
          <span className="btn-label">{debugMode ? '隐藏调试' : '摄像头调试'}</span>
        </button>
        <button
          onClick={() => setSceneState(s => s === 'CHAOS' ? 'FORMED' : 'CHAOS')}
          className="control-btn primary-btn"
        >
          {sceneState === 'CHAOS' ? '✧ 聚合圣诞树' : '✧ 散开粒子'}
        </button>
      </div>

      <div className={'ai-status glass-panel ' + (isError ? 'is-error' : '')}>
        <span className="status-dot" />
        <span>{aiStatus}</span>
        {isError && (
          <button
            onClick={() => { setAiStatus('RETRYING...'); setAiRetryKey(k => k + 1); }}
            className="retry-btn"
          >
            重试
          </button>
        )}
      </div>
      {selectedPhoto !== null && (
        <div className="modal-overlay" onClick={() => setSelectedPhoto(null)}>
          <div className="photo-modal" onClick={event => event.stopPropagation()}>
            <button className="modal-close" onClick={() => setSelectedPhoto(null)} aria-label="关闭">×</button>
            <div className="photo-modal-image-wrap">
              <img src={bodyPhotoPaths[selectedPhoto]} alt={`圣诞回忆 ${selectedPhoto + 1}`} />
              <span className="photo-index">
                {selectedPhoto + 1} / {bodyPhotoPaths.length}
              </span>
            </div>
            <div className="photo-note-panel">
              <p className="modal-kicker">PHOTO MEMORY</p>
              <input
                className="note-title-input"
                value={currentNote.title}
                placeholder="给这张照片起个名字"
                onChange={event => updateNote(selectedPhoto, { title: event.target.value })}
              />
              <textarea
                className="note-message-input"
                value={currentNote.message}
                placeholder="写下这一刻的故事、祝福或心情…"
                rows={5}
                onChange={event => updateNote(selectedPhoto, { message: event.target.value })}
              />
              <input
                className="note-date-input"
                type="date"
                value={currentNote.date}
                onChange={event => updateNote(selectedPhoto, { date: event.target.value })}
              />
              <div className="note-footer">
                <button className="nav-btn" onClick={() => stepPhoto(-1)}>← 上一张</button>
                <span className="save-hint">留言自动保存在当前浏览器</span>
                <button className="nav-btn" onClick={() => stepPhoto(1)}>下一张 →</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {cardUrl && (
        <div className="modal-overlay" onClick={() => setCardUrl(null)}>
          <div className="card-modal" onClick={event => event.stopPropagation()}>
            <button className="modal-close" onClick={() => setCardUrl(null)} aria-label="关闭">×</button>
            <img className="card-preview" src={cardUrl} alt="生成的圣诞贺卡" />
            <div className="card-actions">
              <a className="download-card-btn" href={cardUrl} download="christmas-memory-card.png">
                下载贺卡 PNG
              </a>
              <button className="nav-btn" onClick={() => setCardUrl(null)}>关闭</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}