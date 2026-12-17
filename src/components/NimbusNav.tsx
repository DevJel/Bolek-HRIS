import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import type { NavItem, NavTone } from '../types/hr';
import { playDropSound } from '../utils/sound';
import { NavIcons } from './Icons';

const PAD = 14;

const DEFAULT_NAV_ITEMS: NavItem[] = [
  { label: 'Home', icon: NavIcons.home, fx: 'glow' },
  { label: 'Explore', icon: NavIcons.globe, fx: 'spin' },
  { label: 'Flights', icon: NavIcons.plane, fx: 'plane' },
  { label: 'Weather', icon: NavIcons.drop, fx: 'drop' },
  { label: 'Profile', icon: NavIcons.user, fx: 'wave' },
];

const VERTEX_SHADER = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';

const FRAGMENT_SHADER = `precision highp float;
uniform vec2 uRes;
uniform float uDpr;
uniform float uTime;
uniform vec4 uPill;
uniform vec4 uBlob[6];
uniform float uSy[6];
uniform vec4 uRip[6];
uniform vec3 uMouse;
uniform float uDark;
uniform float uAmb;

float sdRB(vec2 p,vec2 b,float r){
  vec2 q=abs(p)-b+r;
  return length(max(q,0.))+min(max(q.x,q.y),0.)-r;
}
float sdCap(vec2 p,vec4 B,float sy){
  p-=B.xy;
  p.y/=sy;
  p.x=max(abs(p.x)-B.z,0.);
  return (length(p)-B.w)*min(1.,sy);
}
float smin(float a,float b,float k){
  float h=clamp(.5+.5*(b-a)/k,0.,1.);
  return mix(b,a,h)-k*h*(1.-h);
}
float dropD(vec2 p){
  float d=1e4;
  for(int i=0;i<6;i++){
    if(uBlob[i].w>.5){
      d=smin(d,sdCap(p,uBlob[i],uSy[i]),13.);
    }
  }
  return d;
}
float pillD(vec2 p){
  vec2 h=uPill.zw*.5;
  return sdRB(p-uPill.xy-h,h,h.y);
}
float lens(float d,float w){
  float t=clamp(-d/w,0.,1.);
  return sqrt(1.-(1.-t)*(1.-t));
}
float waves(vec2 p){
  float w=0.;
  for(int i=0;i<6;i++){
    vec4 R=uRip[i];
    if(R.w>0.){
      float x=length(p-R.xy)-R.z*240.;
      w+=R.w*exp(-R.z*1.7)*sin(x*.3)*exp(-x*x/700.);
    }
  }
  vec2 m=p-uMouse.xy;
  w+=uMouse.z*3.6*exp(-dot(m,m)/1000.);
  w+=uAmb*(sin(p.x*.05+uTime*1.2)*.45+sin(p.x*.13-uTime*.85+p.y*.2)*.25);
  return w;
}
float H(vec2 p){
  float dp=pillD(p);
  return lens(dp,uPill.w*.36)*2.4+lens(dropD(p),11.)*7.5+waves(p)*smoothstep(0.,7.,-dp);
}
float caus(vec2 p,float t){
  vec2 q=p;
  float c=0.;
  for(int i=0;i<3;i++){
    q+=vec2(sin(q.y*1.1+t),cos(q.x*1.3-t*.7))*.6;
    c+=1./(1.+16.*abs(sin(q.x)*sin(q.y)));
  }
  return c/3.;
}
void main(){
  vec2 p=vec2(gl_FragCoord.x,uRes.y*uDpr-gl_FragCoord.y)/uDpr;
  float dp=pillD(p);
  float dd=dropD(p);
  float h0=H(p);
  vec3 n=normalize(vec3(h0-H(p+vec2(1.,0.)),h0-H(p+vec2(0.,1.)),1.));
  vec3 V=vec3(0.,0.,1.);
  float spec=pow(max(dot(reflect(-normalize(vec3(-.45,-.8,.85)),n),V),0.),70.);
  float spec2=pow(max(dot(reflect(-normalize(vec3(.6,.75,.7)),n),V),0.),22.)*.3;
  float fres=clamp((1.-n.z)*4.,0.,1.);
  vec3 irid=.5+.5*cos(6.2831*(vec3(0.,0.,0.)+fres*.85+p.x*.0028+uTime*.035));
  float pm=smoothstep(1.,-1.,dp);
  float dm=smoothstep(1.,-1.,dd)*smoothstep(1.,-2.,dp);
  float sh=smoothstep(9.,-9.,dropD(p-vec2(0.,5.)))*(1.-dm)*pm*(.11+.07*uDark);
  vec3 c=vec3(.08,.08,.08)*sh;
  float a=sh;
  float pa=clamp(pm*(fres*.5+spec*.9+spec2),0.,1.);
  c=mix(vec3(1.),irid,.5*fres)*pa+c*(1.-pa);
  a=pa+a*(1.-pa);
  float th=lens(dd,11.);
  float cs=caus((p+n.xy*th*18.)*.085,uTime*.9);
  vec3 tint=mix(vec3(.96,.96,.96),vec3(.82,.82,.82),uDark);
  float rim=dm*(1.-smoothstep(0.,8.,-dd));
  float cres=dm*smoothstep(.12,.55,dot(n.xy,normalize(vec2(.55,.85))))*smoothstep(0.,3.,-dd);
  float body=.5+.5*clamp(-n.y*3.,-1.,1.);
  float da=dm*(.26+.14*body)*(1.-.35*uDark);
  vec3 dc=mix(tint,vec3(1.),body*.6);
  float la=rim*.22;
  vec3 lc=mix(vec3(.2,.2,.2),vec3(.45,.45,.45),uDark);
  dc=lc*la+dc*da*(1.-la);
  da=la+da*(1.-la);
  la=clamp(cres*.7+smoothstep(.6,1.,cs)*.28*th*dm,0.,1.);
  dc=vec3(1.)*la+dc*(1.-la);
  da=la+da*(1.-la);
  la=clamp(dm*(spec*1.2+spec2*.5),0.,1.);
  dc=vec3(1.)*la+dc*(1.-la);
  da=la+da*(1.-la);
  la=dm*smoothstep(-2.,0.,dd)*.4;
  dc=mix(vec3(1.),irid,.35)*la+dc*(1.-la);
  da=la+da*(1.-la);
  c=dc+c*(1.-da);
  a=da+a*(1.-da);
  gl_FragColor=vec4(c,a);
}`;

interface Spring1D {
  x: number;
  v: number;
}

interface SquashSpring {
  s: number;
  v: number;
}

interface SatelliteDroplet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  k: number;
}

interface RippleWave {
  x: number;
  y: number;
  age: number;
  amp: number;
}

interface NavUniforms {
  uRes: WebGLUniformLocation | null;
  uDpr: WebGLUniformLocation | null;
  uTime: WebGLUniformLocation | null;
  uPill: WebGLUniformLocation | null;
  uBlob: WebGLUniformLocation | null;
  uSy: WebGLUniformLocation | null;
  uRip: WebGLUniformLocation | null;
  uMouse: WebGLUniformLocation | null;
  uDark: WebGLUniformLocation | null;
  uAmb: WebGLUniformLocation | null;
}

interface GlContextState {
  gl: WebGLRenderingContext;
  u: NavUniforms;
}

interface PhysicsState {
  a: Spring1D;
  b: Spring1D;
  sy: SquashSpring;
  lead: 0 | 1;
  lagFrom: number;
  sats: SatelliteDroplet[];
  rips: RippleWave[];
  t: { x: number; cy: number; q: number; r: number };
  q: number;
  mouse: { x: number; y: number; s: number; on: boolean };
  moving: boolean;
  split: boolean;
  ready: boolean;
  w: number;
  h: number;
  visible: boolean;
  reduce: boolean;
  raf: number;
  last: number;
  time: number;
  glc: GlContextState | null;
}

function createPhysicsState(): PhysicsState {
  return {
    a: { x: 0, v: 0 },
    b: { x: 0, v: 0 },
    sy: { s: 1, v: 0 },
    lead: 0,
    lagFrom: 0,
    sats: [],
    rips: [],
    t: { x: 0, cy: 0, q: 0, r: 21 },
    q: 0,
    mouse: { x: 0, y: 0, s: 0, on: false },
    moving: false,
    split: false,
    ready: false,
    w: 0,
    h: 0,
    visible: true,
    reduce: false,
    raf: 0,
    last: 0,
    time: 0,
    glc: null,
  };
}

function initWebGL(canvas: HTMLCanvasElement): GlContextState | null {
  const gl = canvas.getContext('webgl', {
    premultipliedAlpha: true,
    alpha: true,
    antialias: false,
  });
  if (!gl) return null;

  const compile = (type: number, source: string): WebGLShader | null => {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null;
  };

  const vs = compile(gl.VERTEX_SHADER, VERTEX_SHADER);
  const fs = compile(gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
  if (!vs || !fs) return null;

  const program = gl.createProgram();
  if (!program) return null;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;

  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const posAttr = gl.getAttribLocation(program, 'a');
  gl.enableVertexAttribArray(posAttr);
  gl.vertexAttribPointer(posAttr, 2, gl.FLOAT, false, 0, 0);

  const u: NavUniforms = {
    uRes: gl.getUniformLocation(program, 'uRes'),
    uDpr: gl.getUniformLocation(program, 'uDpr'),
    uTime: gl.getUniformLocation(program, 'uTime'),
    uPill: gl.getUniformLocation(program, 'uPill'),
    uBlob: gl.getUniformLocation(program, 'uBlob'),
    uSy: gl.getUniformLocation(program, 'uSy'),
    uRip: gl.getUniformLocation(program, 'uRip'),
    uMouse: gl.getUniformLocation(program, 'uMouse'),
    uDark: gl.getUniformLocation(program, 'uDark'),
    uAmb: gl.getUniformLocation(program, 'uAmb'),
  };

  return { gl, u };
}

function supportsSvgRefraction(): boolean {
  if (typeof window === 'undefined' || typeof CSS === 'undefined') return false;
  const ua = navigator.userAgent;
  return (
    /Chrome\/|Chromium\/|Edg\//.test(ua) &&
    !/Firefox\//.test(ua) &&
    !!CSS.supports?.('backdrop-filter', 'url(#a)')
  );
}

export interface NimbusNavProps {
  items?: NavItem[];
  defaultActive?: number;
  active?: number;
  onChange?: (index: number, item: NavItem) => void;
  tone?: NavTone;
  compact?: boolean;
  sound?: boolean;
  className?: string;
  style?: CSSProperties;
}

export function NimbusNav({
  items = DEFAULT_NAV_ITEMS,
  defaultActive = 0,
  active,
  onChange,
  tone = 'light',
  compact,
  sound = false,
  className,
  style,
}: NimbusNavProps) {
  const [internalActive, setInternalActive] = useState<number>(defaultActive);
  const currentActive = active ?? internalActive;

  const navRef = useRef<HTMLElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dropRef = useRef<HTMLSpanElement | null>(null);
  const itemRefs = useRef<(HTMLButtonElement | HTMLAnchorElement | null)[]>([]);
  const iconRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const stateRef = useRef<PhysicsState>(createPhysicsState());

  const [glStatus, setGlStatus] = useState<'on' | 'off'>('on');
  const [refractOn, setRefractOn] = useState<boolean>(false);
  const [fxTrigger, setFxTrigger] = useState<{ i: number; n: number }>({ i: -1, n: 0 });

  const darkValue = tone === 'dark' ? 1 : 0;
  const darkRef = useRef<number>(darkValue);
  darkRef.current = darkValue;

  const drawFrame = useCallback(() => {
    const s = stateRef.current;
    const t = s.t;
    const dist = Math.abs(s.a.x - s.b.x);
    const stretch = Math.min(dist / (2 * (s.q + t.r) || 1), 1);
    const radius = t.r * (1 - 0.3 * stretch);

    if (s.glc) {
      const { gl, u } = s.glc;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.uniform2f(u.uRes, s.w + PAD * 2, s.h + PAD * 2);
      gl.uniform1f(u.uDpr, dpr);
      gl.uniform1f(u.uTime, s.time);
      gl.uniform4f(u.uPill, PAD, PAD, s.w, s.h);

      const blobs = new Float32Array(24);
      const syArr = new Float32Array(6).fill(1);
      const leadBlob = s.lead === 0 ? s.a : s.b;
      const lagBlob = s.lead === 0 ? s.b : s.a;

      blobs.set(
        [
          leadBlob.x,
          t.cy,
          s.q * (1 - 0.25 * stretch),
          t.r * (1 - 0.12 * stretch),
          lagBlob.x,
          t.cy,
          s.q * (1 - 0.8 * stretch),
          t.r * (1 - 0.5 * stretch),
        ],
        0,
      );
      syArr[0] = syArr[1] = s.sy.s;

      s.sats.slice(0, 4).forEach((sat, idx) => {
        blobs.set([sat.x, sat.y, 0, sat.r], 8 + idx * 4);
      });

      gl.uniform4fv(u.uBlob, blobs);
      gl.uniform1fv(u.uSy, syArr);

      const rips = new Float32Array(24);
      s.rips.slice(-6).forEach((rip, idx) => {
        rips.set([rip.x, rip.y, rip.age, rip.amp], idx * 4);
      });

      gl.uniform4fv(u.uRip, rips);
      gl.uniform3f(u.uMouse, s.mouse.x, s.mouse.y, s.mouse.s);
      gl.uniform1f(u.uDark, darkRef.current);
      gl.uniform1f(u.uAmb, s.reduce ? 0 : 1);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    } else if (dropRef.current) {
      const left = Math.min(s.a.x, s.b.x) - s.q - radius - PAD;
      const width = dist + 2 * (s.q + radius);
      dropRef.current.style.width = `${width}px`;
      dropRef.current.style.transform = `translateX(${left}px) scaleY(${s.sy.s})`;
    }
  }, []);

  const stepPhysics = useCallback((dt: number, now: number) => {
    const s = stateRef.current;
    const t = s.t;
    s.time += dt;
    s.q += (t.q - s.q) * Math.min(1, dt * 12);

    const blobs: [Spring1D, Spring1D] = [s.a, s.b];
    let settled = true;

    if (s.reduce) {
      s.a.x = s.b.x = t.x;
      s.a.v = s.b.v = 0;
      s.sy.s = 1;
      s.sats = [];
    } else {
      blobs.forEach((blob, idx) => {
        const isLead = idx === s.lead;
        const stiffness = isLead ? 210 : 72;
        const damping = isLead ? 25 : 13;
        const lagFactor = !isLead && now < s.lagFrom ? 0.08 : 1;

        blob.v += (stiffness * (t.x - blob.x) - damping * blob.v) * dt * lagFactor;
        blob.x += blob.v * dt;

        const minX = PAD + 6 + s.q + t.r - 3;
        const maxX = PAD + s.w - 6 - s.q - t.r + 3;
        if (blob.x < minX || blob.x > maxX) {
          s.sy.v -= Math.min(Math.abs(blob.v), 900) * 0.0016;
          blob.x = Math.max(minX, Math.min(maxX, blob.x));
          blob.v *= -0.25;
        }
        if (Math.abs(t.x - blob.x) > 0.3 || Math.abs(blob.v) > 3) {
          settled = false;
        }
      });

      const leadBlob = blobs[s.lead];
      const targetSy = 1 - 0.2 * Math.min(Math.abs(leadBlob.v) / 1500, 1);
      s.sy.v += (280 * (targetSy - s.sy.s) - 9 * s.sy.v) * dt;
      s.sy.s += s.sy.v * dt;
      if (Math.abs(s.sy.s - 1) > 0.002 || Math.abs(s.sy.v) > 0.02) {
        settled = false;
      }

      const sep = Math.abs(s.a.x - s.b.x);
      const rScaled = t.r * (1 - 0.3 * Math.min(sep / (2 * (t.q + t.r) || 1), 1));
      if (!s.split && s.moving && sep - 2 * t.q - 2 * rScaled > -6) {
        s.split = true;
        const lagBlob = blobs[1 - s.lead];
        const curLead = blobs[s.lead];
        [0.3, 0.5, 0.72].forEach((frac, idx) => {
          s.sats.push({
            x: lagBlob.x + (curLead.x - lagBlob.x) * frac + (Math.random() - 0.5) * 6,
            y: t.cy + (Math.random() - 0.5) * 10,
            vx: (lagBlob.v + curLead.v) * 0.45,
            vy: (Math.random() - 0.5) * 60,
            r: 5 + Math.random() * 3 - idx * 0.5,
            k: 70 + Math.random() * 90,
          });
        });
      }

      s.sats = s.sats.filter((sat) => {
        sat.vx += (sat.k * (t.x - sat.x) - 9 * sat.vx) * dt;
        sat.vy += (90 * (t.cy - sat.y) - 7 * sat.vy) * dt;
        sat.x += sat.vx * dt;
        sat.y += sat.vy * dt;
        sat.x = Math.max(PAD + 8 + sat.r, Math.min(PAD + s.w - 8 - sat.r, sat.x));
        sat.y = Math.max(t.cy - t.r + sat.r, Math.min(t.cy + t.r - sat.r, sat.y));
        if (Math.abs(t.x - sat.x) < t.q + t.r * 0.5) {
          sat.r -= dt * 26;
        }
        return sat.r > 0.6;
      });
      if (s.sats.length) settled = false;
    }

    if (s.moving && settled) {
      s.moving = false;
      if (s.split || !s.reduce) {
        s.rips.push({ x: t.x, y: t.cy, age: 0, amp: s.split ? 1.2 : 0.7 });
      }
    }

    s.rips.forEach((rip) => {
      rip.age += dt;
    });
    s.rips = s.rips.filter((rip) => rip.age < 2.4);

    const targetMouse = s.mouse.on ? 1 : 0;
    s.mouse.s += (targetMouse - s.mouse.s) * Math.min(1, dt * 7);
  }, []);

  const ensureLoop = useCallback(() => {
    const s = stateRef.current;
    if (s.raf) return;
    s.last = performance.now();

    const tick = (now: number) => {
      const dt = Math.min((now - s.last) / 1000, 1 / 30);
      s.last = now;
      stepPhysics(dt, now);
      drawFrame();
      const activeMotion = s.moving || s.rips.length > 0 || s.sats.length > 0 || s.mouse.s > 0.01;
      if (s.visible && (!s.reduce || activeMotion)) {
        s.raf = requestAnimationFrame(tick);
      } else {
        s.raf = 0;
      }
    };

    s.raf = requestAnimationFrame(tick);
  }, [drawFrame, stepPhysics]);

  const measureTarget = useCallback(() => {
    const navEl = navRef.current;
    const activeEl = itemRefs.current[currentActive];
    if (!navEl || !activeEl) return;

    const s = stateRef.current;
    s.w = navEl.offsetWidth;
    s.h = navEl.offsetHeight;

    const t = s.t;
    t.r = activeEl.offsetHeight / 2;
    t.q = Math.max(0, activeEl.offsetWidth / 2 - t.r);
    t.cy = PAD + activeEl.offsetTop + activeEl.offsetHeight / 2;
    const targetX = PAD + activeEl.offsetLeft + activeEl.offsetWidth / 2;

    if (!s.ready) {
      s.a.x = s.b.x = targetX;
      s.q = t.q;
      s.ready = true;
    } else if (Math.abs(targetX - t.x) > 0.5) {
      s.lead = Math.abs(targetX - s.a.x) <= Math.abs(targetX - s.b.x) ? 0 : 1;
      s.lagFrom = performance.now() + 70;
      s.moving = true;
      s.split = false;
    }
    t.x = targetX;

    const canvas = canvasRef.current;
    if (canvas) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = s.w + PAD * 2;
      const ch = s.h + PAD * 2;
      if (
        canvas.width !== Math.round(cw * dpr) ||
        canvas.height !== Math.round(ch * dpr)
      ) {
        canvas.width = Math.round(cw * dpr);
        canvas.height = Math.round(ch * dpr);
        canvas.style.width = `${cw}px`;
        canvas.style.height = `${ch}px`;
      }
    }
    ensureLoop();
  }, [currentActive, ensureLoop]);

  const measureRef = useRef(measureTarget);
  measureRef.current = measureTarget;

  useEffect(() => {
    setRefractOn(supportsSvgRefraction());
    const s = stateRef.current;
    s.reduce = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const canvas = canvasRef.current;
    s.glc = canvas ? initWebGL(canvas) : null;
    if (!s.glc) setGlStatus('off');

    const handleContextLost = (ev: Event) => {
      ev.preventDefault();
      s.glc = null;
      setGlStatus('off');
    };
    canvas?.addEventListener('webglcontextlost', handleContextLost);

    const observer = new IntersectionObserver(([entry]) => {
      s.visible = entry.isIntersecting;
      if (s.visible) ensureLoop();
    });
    if (navRef.current) observer.observe(navRef.current);

    const handleVisibility = () => {
      s.visible = document.visibilityState === 'visible';
      if (s.visible) ensureLoop();
    };
    document.addEventListener('visibilitychange', handleVisibility);

    let cancelled = false;
    document.fonts?.ready.then(() => {
      if (!cancelled) {
        stateRef.current.ready = false;
        measureRef.current();
      }
    });

    return () => {
      cancelled = true;
      canvas?.removeEventListener('webglcontextlost', handleContextLost);
      observer.disconnect();
      document.removeEventListener('visibilitychange', handleVisibility);
      cancelAnimationFrame(s.raf);
      s.raf = 0;
    };
  }, [ensureLoop]);

  useLayoutEffect(() => {
    measureTarget();
  }, [measureTarget, items.length, compact, currentActive]);

  useEffect(() => {
    let prevW = -1;
    const ro = new ResizeObserver(() => {
      const w = navRef.current?.offsetWidth ?? 0;
      if (w !== prevW) {
        prevW = w;
        stateRef.current.ready = false;
        measureRef.current();
      }
    });
    if (navRef.current) ro.observe(navRef.current);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    ensureLoop();
  }, [tone, ensureLoop]);

  const toCanvasCoords = (clientX: number, clientY: number) => {
    const rect = navRef.current!.getBoundingClientRect();
    return { x: clientX - rect.left + PAD, y: clientY - rect.top + PAD };
  };

  const addRipple = (x: number, y: number, amp: number) => {
    const s = stateRef.current;
    if (s.reduce) return;
    s.rips.push({ x, y, age: 0, amp });
    ensureLoop();
  };

  const getIconCenter = (idx: number) => {
    const ico = iconRefs.current[idx];
    if (!ico) return null;
    const rect = ico.getBoundingClientRect();
    return toCanvasCoords(rect.left + rect.width / 2, rect.top + rect.height / 2);
  };

  const activateItem = (idx: number) => {
    const fx = items[idx]?.fx ?? (items[idx]?.icon ? 'pop' : 'none');
    setFxTrigger((prev) => ({ i: idx, n: prev.n + 1 }));
    playDropSound(sound);

    const center = getIconCenter(idx);
    if (center && fx === 'drop') {
      window.setTimeout(() => addRipple(center.x, stateRef.current.t.cy, 1.4), 430);
    }
    if (center && fx === 'plane') {
      addRipple(center.x, center.y, 0.6);
    }

    if (idx !== currentActive) {
      if (active === undefined) setInternalActive(idx);
      onChange?.(idx, items[idx]);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const nextIdx = (currentActive + (e.key === 'ArrowRight' ? 1 : -1) + items.length) % items.length;
    activateItem(nextIdx);
    itemRefs.current[nextIdx]?.focus();
  };

  const handlePointerMove = (e: PointerEvent<HTMLElement>) => {
    if (e.pointerType !== 'mouse') return;
    const pos = toCanvasCoords(e.clientX, e.clientY);
    const s = stateRef.current;
    s.mouse.x = pos.x;
    s.mouse.y = pos.y;
    s.mouse.on = true;
    ensureLoop();
  };

  const handlePointerDown = (e: PointerEvent<HTMLElement>) => {
    const pos = toCanvasCoords(e.clientX, e.clientY);
    addRipple(pos.x, pos.y, 0.8);
  };

  return (
    <nav
      ref={navRef}
      className={['nimbus-nav', className].filter(Boolean).join(' ')}
      data-tone={tone}
      data-gl={glStatus}
      data-compact={compact === undefined ? undefined : String(compact)}
      data-refract={refractOn ? 'on' : 'off'}
      aria-label="Main"
      onKeyDown={handleKeyDown}
      onPointerMove={handlePointerMove}
      onPointerLeave={() => {
        stateRef.current.mouse.on = false;
        ensureLoop();
      }}
      onPointerDown={handlePointerDown}
      style={style}
    >
      <svg width="0" height="0" className="absolute pointer-events-none" aria-hidden="true">
        <filter
          id="nimbus-refract"
          x="0"
          y="0"
          width="100%"
          height="100%"
          colorInterpolationFilters="sRGB"
        >
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.006 0.02"
            numOctaves={2}
            seed={7}
            result="noise"
          />
          <feGaussianBlur in="noise" stdDeviation={2} result="soft" />
          <feDisplacementMap
            in="SourceGraphic"
            in2="soft"
            scale={60}
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </svg>

      <span className="nimbus-glass" aria-hidden="true" />
      <canvas className="nimbus-water" ref={canvasRef} aria-hidden="true" />
      <span className="nimbus-drop" ref={dropRef} aria-hidden="true" />

      {items.map((item, idx) => {
        const fx = item.fx ?? 'pop';
        const isTriggered = fxTrigger.i === idx && fx !== 'none';
        const content = (
          <Fragment>
            {item.icon && (
              <span
                key={isTriggered ? fxTrigger.n : 0}
                className="nv-ico"
                data-fx={isTriggered ? fx : undefined}
                ref={(el) => {
                  iconRefs.current[idx] = el;
                }}
              >
                {item.icon}
              </span>
            )}
            <span className="nimbus-label">{item.label}</span>
          </Fragment>
        );

        if (item.href) {
          return (
            <a
              key={item.label + idx}
              ref={(el) => {
                itemRefs.current[idx] = el;
              }}
              className="nimbus-item"
              aria-current={idx === currentActive ? 'page' : undefined}
              onClick={() => activateItem(idx)}
              href={item.href}
              aria-label={item.label}
            >
              {content}
            </a>
          );
        }

        return (
          <button
            key={item.label + idx}
            ref={(el) => {
              itemRefs.current[idx] = el;
            }}
            className="nimbus-item"
            type="button"
            aria-current={idx === currentActive ? 'page' : undefined}
            onClick={() => activateItem(idx)}
            aria-label={item.label}
          >
            {content}
          </button>
        );
      })}
    </nav>
  );
}
