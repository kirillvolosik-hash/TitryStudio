import React from "react";
import { continueRender, delayRender, getRemotionEnvironment } from "remotion";

// «Мокрое стекло» (как в референсе @hatlyrics): текст будто стоит за стеклом, на котором капли.
// Каждая капля — маленькая линза: в ней перевёрнутое и сжатое отражение того, что вокруг,
// чуть со сдвигом вправо-вверх (стекло видно под углом). Поэтому внутри букв появляются
// тёмные крючки, а рядом с буквами — светлые брызги. По стеклу стекают струйки рывками.
//
// Как устроено: слова «Титров» остаются в DOM (по ним кликают, их раскладывает браузер),
// но они прозрачные — помечены data-gw. Каждый кадр мы находим их на экране, рисуем тем же
// шрифтом на холсте (маска текста) и через видеокарту (WebGL) пропускаем сквозь капли.
// Капли считаются формулой от времени, без памяти между кадрами — каждый кадр mp4 такой же,
// как в предпросмотре, и рендер можно вести в несколько потоков.
//
// mode 1 — «как в примере»: мелкие частые капли, всё время меняются, струйки, ровный ч/б.
// mode 2 — «красивее»: капли разного размера живут дольше и блестят (блик и кромка),
// каждое спетое слово — по нему ударяют новые капли, одна стекает со слова;
// струйки вздрагивают и проскальзывают на долях трека; лёгкое зерно и мягкое свечение текста.

export type GlassSplash = { x: number; y: number; w: number; h: number; age: number; seed: number; life: number };

const VERT = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

const FRAG = `
precision highp float;
uniform sampler2D uText;
uniform sampler2D uGlow;
uniform vec2 uRes;
uniform float uShort;
uniform float uT;
uniform float uTD;
uniform float uMode;
uniform vec3 uBg;
uniform vec3 uInk;
uniform float uSeed;
uniform float uFrame;
uniform vec4 uSp[12];
uniform vec4 uSq[12];

vec3 hash31(float p) {
  vec3 p3 = fract(vec3(p) * vec3(.1031, .1030, .0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xxy + p3.yzz) * p3.zyx);
}
vec3 hash32(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yzz) * p3.zyx);
}
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * .1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

// Накопители: сдвиг выборки (линза), покрытие каплей, нормаль (для бликов)
vec2 OFF;
float COV;
vec2 NRM;
vec2 BIAS;
float EDGE; // где начинается край капли (0…1): чем ближе к 1, тем резче край
float TRAIL; // толщина следа струйки (доля от размера капли)
float RAD; // размер капли, которая сверху (мелкие блестят слабее)

// Капля-линза с центром c и полуосями rr. K — во сколько раз шире она «видит» вокруг себя
void drop(vec2 p, vec2 c, vec2 rr, float K) {
  vec2 d = (p - c) / rr;
  // капля на вертикальном стекле — тяжёлая снизу, кверху сужается (как слеза)
  d.x *= 1.0 + max(0.0, -d.y) * 0.7;
  float l2 = dot(d, d);
  if (l2 >= 1.0) return;
  float l = sqrt(l2);
  float z = sqrt(1.0 - l2);
  float e = smoothstep(1.0, EDGE, l);
  // перевёрнутое отражение окрестности (к краю — сильнее, как у рыбьего глаза) + общий сдвиг под углом
  vec2 o = -d * rr.x * (1.0 + K) * (1.0 + 0.7 * l2) + BIAS * (0.35 + 0.65 * z);
  OFF = mix(OFF, o, e);
  COV = max(COV, e);
  NRM = mix(NRM, d, e);
  RAD = mix(RAD, rr.x, e);
}

// Мелкие капли, разбросанные по стеклу: по одной в клетке сетки. Каждая появляется,
// живёт и высыхает; на её месте потом появится другая, в другой точке клетки.
// el — насколько капли вытянуты по вертикали, jit — насколько разбросаны внутри клетки (0…1)
void dots(vec2 p, float cell, float rMin, float rMax, float rate, float dens, float K, float el, float jit, float seed) {
  vec2 id = floor(p / cell);
  vec3 h = hash32(id + seed);
  float cyc = uT * rate * (0.6 + 0.8 * h.z) + h.x * 7.0;
  float k = floor(cyc);
  float ph = fract(cyc);
  vec3 hk = hash32(id * 1.37 + vec2(k * 3.17, seed));
  if (hk.z > dens) return;
  float life = smoothstep(0.0, 0.06, ph) * (1.0 - smoothstep(0.8, 1.0, ph));
  float r = mix(rMin, rMax, hk.y * hk.y) * sqrt(life);
  if (r <= 0.0) return;
  vec2 c = (id + 0.5 + (hk.xy - 0.5) * jit) * cell;
  drop(p, c, vec2(r, r * el), K);
}

// Струйки: стекло поделено на полосы, в каждой время от времени сверху вниз
// рывками сползает крупная капля, оставляя мокрый след с бисером мелких капель.
float wob(float y, vec3 hk) {
  return 0.006 * sin(y * 23.0 + hk.x * 6.28) + 0.004 * sin(y * 61.0 + hk.y * 6.28);
}
void drips(vec2 p, float colW, float speedMin, float speedMax, float pause, float K, float trailK, float trailLife, float seed) {
  float col = floor(p.x / colW);
  vec3 h = hash31(col * 7.13 + seed);
  float Hu = uRes.y / uShort;
  float span = Hu + 0.5;
  float speed = mix(speedMin, speedMax, h.x);
  float runT = span / speed;
  float T = runT * (1.0 + pause * h.y);
  float cyc = uTD / T + h.z * 5.0;
  float k = floor(cyc);
  float tt = fract(cyc) * T;
  vec3 hk = hash31(col * 3.7 + k * 11.3 + seed);
  float R = mix(0.008, 0.019, hk.x);
  // рывками: капля стоит, набирает воду и проскальзывает
  float steps = 4.0 + 6.0 * hk.y;
  float q = min(tt / runT, 1.0) * steps;
  float prog = (floor(q) + smoothstep(0.5, 1.0, fract(q))) / steps;
  float headY = -0.25 + span * prog;
  float x0 = (col + 0.5 + (hk.z - 0.5) * 0.4) * colW;
  if (tt < runT) drop(p, vec2(x0 + wob(headY, hk), headY), vec2(R, R * 1.3), K);
  // след: тонкая водяная полоска выше головы, со временем подсыхает снизу вверх не сразу
  if (p.y < headY - R * 0.4 && p.y > -0.25) {
    float since = (headY - p.y) / speed + max(0.0, tt - runT);
    float fade = 1.0 - smoothstep(trailLife * 0.5, trailLife, since);
    if (fade > 0.0) {
      float tw = R * TRAIL * (0.55 + 0.45 * fade);
      float xc = x0 + wob(p.y, hk);
      float dx = (p.x - xc) / tw;
      if (abs(dx) < 1.0) {
        float z = sqrt(1.0 - dx * dx);
        float e = smoothstep(1.0, 0.6, abs(dx)) * fade;
        vec2 o = vec2(-dx * tw * (1.0 + trailK), 0.0) + BIAS * 0.5 * z;
        OFF = mix(OFF, o, e);
        COV = max(COV, e * 0.7);
        NRM = mix(NRM, vec2(dx, 0.0), e);
      }
      // бисер: мелкие капли, оставшиеся на следе
      float cy = 0.017;
      float j = floor(p.y / cy);
      vec3 hj = hash32(vec2(col * 5.1 + k, j) + seed);
      if (hj.x < 0.6) {
        float yc = (j + 0.5) * cy;
        float r = mix(0.0022, 0.0048, hj.y) * (0.6 + 0.4 * fade);
        drop(p, vec2(x0 + wob(yc, hk) + (hj.z - 0.5) * R * 0.9, yc), vec2(r, r * 1.1), K);
      }
    }
  }
}

// «Красивее»: по только что спетому слову ударяют капли; одна потом стекает вниз
void splashes(vec2 p) {
  for (int i = 0; i < 12; i++) {
    vec4 sp = uSp[i];
    vec4 sq = uSq[i];
    if (sq.x < 0.0) continue;
    // быстрая проверка: точка далеко от слова — пропускаем
    if (p.x < sp.x - 0.06 || p.x > sp.x + sp.z + 0.06 || p.y < sp.y - 0.06 || p.y > sp.y + sp.w + 0.25) continue;
    float age = sq.x;
    for (int j = 0; j < 7; j++) {
      vec3 hj = hash32(vec2(sq.y, float(j) * 1.7));
      float delay = hj.z * 0.09;
      float pj = clamp((age - delay) / 0.13, 0.0, 1.0);
      if (pj <= 0.0) continue;
      // капля выпрыгивает чуть больше и садится (лёгкий отскок)
      float gj = 1.0 + 2.70158 * pow(pj - 1.0, 3.0) + 1.70158 * pow(pj - 1.0, 2.0);
      vec2 c = vec2(sp.x - sp.z * 0.08 + hj.x * sp.z * 1.16, sp.y + sp.w * (0.1 + 0.85 * hj.y));
      float r = mix(0.006, 0.014, fract(hj.x * 7.3 + hj.y)) * gj * sq.z;
      if (j == 0) {
        // эта капля тяжелее остальных и через полсекунды сползает со слова
        float slide = max(0.0, age - 0.55);
        c.y += 0.05 * slide * slide + 0.02 * slide;
        r *= 1.25;
      }
      drop(p, c, vec2(r, r * 1.15), 9.0);
    }
  }
}

vec4 textAt(vec2 q) {
  return texture2D(uText, vec2(q.x * uShort / uRes.x, 1.0 - q.y * uShort / uRes.y));
}

void main() {
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 p = px / uShort;
  OFF = vec2(0.0);
  COV = 0.0;
  NRM = vec2(0.0);
  RAD = 0.0;
  float pretty = step(1.5, uMode);
  if (pretty < 0.5) {
    // как в примере: много мелких вытянутых капель, они всё время меняются; частые тонкие струйки
    BIAS = vec2(0.06, -0.038);
    EDGE = 0.9;
    TRAIL = 0.2;
    dots(p, 0.03, 0.0026, 0.0058, 1.1, 0.55, 2.4, 1.55, 0.5, uSeed + 2.0);
    dots(p, 0.018, 0.0016, 0.0036, 2.0, 0.65, 2.0, 1.6, 0.6, uSeed + 1.0);
    drips(p, 0.062, 0.12, 0.35, 0.6, 3.0, 6.0, 3.2, uSeed + 5.0);
  } else {
    BIAS = vec2(0.045, -0.03);
    EDGE = 0.84;
    TRAIL = 0.3;
    dots(p, 0.085, 0.009, 0.019, 0.07, 0.32, 8.0, 1.12, 0.5, uSeed + 3.0);
    dots(p, 0.042, 0.0045, 0.0095, 0.12, 0.55, 8.0, 1.12, 0.5, uSeed + 2.0);
    dots(p, 0.021, 0.0012, 0.0026, 0.2, 0.6, 9.0, 1.1, 0.75, uSeed + 1.0);
    drips(p, 0.13, 0.08, 0.22, 1.6, 8.0, 5.0, 4.0, uSeed + 5.0);
    splashes(p);
  }
  // само стекло немного неровное — буквы чуть «плывут» по краям, как в примере
  vec2 warp = (vec2(vnoise(p * 3.5 + 3.1), vnoise(p * 3.5 + 17.7)) - 0.5) * 0.012
            + (vec2(vnoise(p * 11.0 + 7.3), vnoise(p * 11.0 + 1.9)) - 0.5) * 0.004;
  vec4 tx = textAt(p + OFF + warp);
  vec3 col = uBg * (1.0 - tx.a) + tx.rgb;
  if (pretty > 0.5) {
    // мягкое свечение текста (размытая маска) — в каплях оно тоже преломляется
    vec4 gl = texture2D(uGlow, vec2((p.x + OFF.x * 0.6) * uShort / uRes.x, 1.0 - (p.y + OFF.y * 0.6) * uShort / uRes.y));
    col = mix(col, uInk, gl.a * 0.16 * (1.0 - tx.a));
    // кромка капли чуть темнее/светлее фона, блик сверху-слева — капли видно как воду
    float l = length(NRM);
    float big = smoothstep(0.0015, 0.007, RAD); // мелкие капли почти не блестят — без «сетки» точек на фоне
    float rim = smoothstep(0.55, 0.98, l) * COV * big;
    col = mix(col, uInk, rim * 0.13);
    float hl = smoothstep(0.32, 0.0, length(NRM - vec2(-0.38, -0.42))) * COV * big;
    col = mix(col, vec3(1.0), hl * 0.55);
    // тень капли снизу-справа (на светлом фоне) — объём
    float sh = smoothstep(0.35, 0.95, dot(NRM, vec2(0.5, 0.7))) * COV * big;
    col = mix(col, uInk, sh * 0.06);
    // зерно плёнки
    float gr = hash12(px + vec2(uFrame * 17.0, uFrame * 31.0)) - 0.5;
    col += gr * 0.045;
  }
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

type GL = {
  gl: WebGLRenderingContext;
  prog: WebGLProgram;
  text: WebGLTexture;
  glow: WebGLTexture;
  u: Record<string, WebGLUniformLocation | null>;
};

const compile = (gl: WebGLRenderingContext, type: number, src: string) => {
  const sh = gl.createShader(type)!;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(`Стекло: шейдер не собрался — ${gl.getShaderInfoLog(sh)}`);
  return sh;
};

const setup = (canvas: HTMLCanvasElement): GL | null => {
  const gl = canvas.getContext("webgl", { preserveDrawingBuffer: true, premultipliedAlpha: false, antialias: false });
  if (!gl) return null;
  const prog = gl.createProgram()!;
  gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(`Стекло: программа не собралась — ${gl.getProgramInfoLog(prog)}`);
  gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "aPos");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const tex = () => {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  const u: GL["u"] = {};
  for (const n of ["uText", "uGlow", "uRes", "uShort", "uT", "uTD", "uMode", "uBg", "uInk", "uSeed", "uFrame", "uSp", "uSq"])
    u[n] = gl.getUniformLocation(prog, n);
  return { gl, prog, text: tex(), glow: tex(), u };
};

const rgb = (c: string): [number, number, number] => {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(c);
  if (!m) return [0, 0, 0];
  return [parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255];
};

// Насколько элемент виден (прозрачность всех родителей до root) и насколько размыт (эхо)
const opacityAndBlur = (el: HTMLElement, root: HTMLElement) => {
  let op = 1;
  let blur = 0;
  for (let n: HTMLElement | null = el; n && n !== root; n = n.parentElement) {
    const cs = getComputedStyle(n);
    op *= parseFloat(cs.opacity) || 0;
    const m = /blur\(([\d.]+)px\)/.exec(cs.filter);
    if (m) blur += parseFloat(m[1]);
    if (op <= 0.003) break;
  }
  return { op, blur };
};

// Левый край окошка «Из слова» (слово выезжает из прошлого — левее окошка не рисуем)
const clipLeft = (el: HTMLElement, root: HTMLElement) => {
  for (let n: HTMLElement | null = el.parentElement; n && n !== root; n = n.parentElement)
    if (n.style.clipPath) return n.getBoundingClientRect().left;
  return null;
};

const range = typeof document !== "undefined" ? document.createRange() : null;

// Рисуем прозрачные слова из DOM на холст — той же гарнитурой, в том же месте и размере
const paintWords = (ctx: CanvasRenderingContext2D, root: HTMLElement, compW: number, k: number, splashes: GlassSplash[], unit: number) => {
  const rr = root.getBoundingClientRect();
  const sc = rr.width / compW || 1; // во сколько раз ролик показан крупнее/мельче своего размера
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  for (const el of root.querySelectorAll<HTMLElement>("[data-gw]")) {
    const node = el.firstChild;
    if (!node || node.nodeType !== Node.TEXT_NODE || !range) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden") continue;
    range.selectNodeContents(node);
    const r = range.getBoundingClientRect();
    if (r.width < 0.5 || r.height < 0.5) continue;
    const { op, blur } = opacityAndBlur(el, root);
    if (op <= 0.003) continue;
    const fsz = parseFloat(cs.fontSize);
    const font = `${cs.fontStyle} ${cs.fontWeight} ${fsz}px ${cs.fontFamily}`;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.font = font;
    const ls = parseFloat(cs.letterSpacing) || 0;
    ctx.letterSpacing = `${ls}px`;
    const text = cs.textTransform === "uppercase" ? (node.textContent ?? "").toUpperCase() : (node.textContent ?? "");
    const m = ctx.measureText(text);
    const asc = m.fontBoundingBoxAscent;
    const h0 = asc + m.fontBoundingBoxDescent;
    // масштаб слова на экране (родители могут его увеличивать: эхо, «Удар», движение строки)
    const s = r.height / sc / h0;
    const x = (r.left - rr.left) / sc;
    const y = (r.top - rr.top) / sc + asc * s;
    ctx.save();
    ctx.setTransform(k, 0, 0, k, 0, 0);
    const cl = clipLeft(el, root);
    if (cl !== null) {
      ctx.beginPath();
      ctx.rect((cl - rr.left) / sc, -1e4, 1e5, 2e4);
      ctx.clip();
    }
    ctx.globalAlpha = Math.min(1, op);
    ctx.filter = blur > 0 ? `blur(${(blur * s * k).toFixed(2)}px)` : "none";
    ctx.fillStyle = el.dataset.gc || "#ffffff";
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.fillText(text, 0, 0);
    ctx.restore();
    if (el.dataset.ga !== undefined && !blur)
      splashes.push({
        x: x / unit,
        y: (y - asc * s) / unit,
        w: r.width / sc / unit,
        h: (h0 * s) / unit,
        age: parseFloat(el.dataset.ga),
        seed: parseFloat(el.dataset.gs ?? "0"),
        life: op,
      });
  }
};

export const GlassLayer: React.FC<{
  mode: number;
  t: number; // секунды ролика
  td: number; // время для струек (в «красивее» на долях проскальзывает вперёд)
  frame: number;
  bg: string;
  ink: string;
  width: number;
  height: number;
  root: React.RefObject<HTMLDivElement | null>;
}> = ({ mode, t, td, frame, bg, ink, width, height, root }) => {
  const ref = React.useRef<HTMLCanvasElement>(null);
  const st = React.useRef<{ gl: GL | null; text: HTMLCanvasElement; glow: HTMLCanvasElement } | null>(null);

  // Рисует кадр. false — ролик ещё не на своём месте (нулевой размер), рисовать рано
  const draw = (): boolean => {
    const canvas = ref.current;
    const rootEl = root.current;
    if (!canvas || !rootEl) return false;
    // размер холста — по тому, как ролик реально показан (в предпросмотре — по размеру плеера)
    const rr = rootEl.getBoundingClientRect();
    if (rr.width < 1 || rr.height < 1) return false;
    if (!st.current) {
      st.current = { gl: null, text: document.createElement("canvas"), glow: document.createElement("canvas") };
      try {
        st.current.gl = setup(canvas);
      } catch (e) {
        console.error(e);
      }
    }
    const s = st.current;
    const k = Math.min(2.5, Math.max(1, (rr.width / width) * (window.devicePixelRatio || 1)));
    const W = Math.round(width * k);
    const H = Math.round(height * k);
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
    if (s.text.width !== W || s.text.height !== H) {
      s.text.width = W;
      s.text.height = H;
    }
    const ctx = s.text.getContext("2d")!;
    const short = Math.min(width, height);
    const splashes: GlassSplash[] = [];
    paintWords(ctx, rootEl, width, k, splashes, short);
    if (!s.gl) {
      // видеокарта недоступна — хотя бы текст без капель, чтобы ролик не остался пустым
      const c2 = canvas.getContext("2d");
      if (c2) {
        c2.fillStyle = bg;
        c2.fillRect(0, 0, W, H);
        c2.drawImage(s.text, 0, 0);
      }
      return true;
    }
    const { gl, u } = s.gl;
    gl.viewport(0, 0, W, H);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, s.gl.text);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, s.text);
    gl.uniform1i(u.uText, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, s.gl.glow);
    if (mode >= 2) {
      // свечение: маска текста в четверть размера, размытая
      const gw = Math.max(1, Math.round(W / 4));
      const gh = Math.max(1, Math.round(H / 4));
      if (s.glow.width !== gw || s.glow.height !== gh) {
        s.glow.width = gw;
        s.glow.height = gh;
      }
      const g = s.glow.getContext("2d")!;
      g.clearRect(0, 0, gw, gh);
      g.filter = `blur(${Math.max(1, short * 0.012 * (gw / width)).toFixed(1)}px)`;
      g.drawImage(s.text, 0, 0, gw, gh);
      g.filter = "none";
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, s.glow);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    }
    gl.uniform1i(u.uGlow, 1);
    gl.uniform2f(u.uRes, W, H);
    gl.uniform1f(u.uShort, Math.min(W, H));
    gl.uniform1f(u.uT, t);
    gl.uniform1f(u.uTD, td);
    gl.uniform1f(u.uMode, mode);
    gl.uniform3f(u.uBg, ...rgb(bg));
    gl.uniform3f(u.uInk, ...rgb(ink));
    gl.uniform1f(u.uSeed, 3.7);
    gl.uniform1f(u.uFrame, frame % 997);
    // самые свежие слова — по ним бьют капли
    const sp = new Float32Array(48);
    const sq = new Float32Array(48).fill(-1);
    splashes
      .sort((a, b) => a.age - b.age)
      .slice(0, 12)
      .forEach((x, i) => {
        sp.set([x.x, x.y, x.w, x.h], i * 4);
        sq.set([x.age, x.seed, Math.min(1, x.life), 0], i * 4);
      });
    gl.uniform4fv(u.uSp, sp);
    gl.uniform4fv(u.uSq, sq);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return true;
  };
  const drawRef = React.useRef(draw);
  drawRef.current = draw;

  React.useLayoutEffect(() => {
    if (drawRef.current()) return;
    // При рендере ролик сначала собирается за экраном (нулевого размера) и только потом встаёт
    // на своё место — ждём этого (рендер кадра придерживаем) и рисуем, когда у слов есть место
    const el = root.current;
    if (!el) return;
    let handle = getRemotionEnvironment().isRendering ? delayRender("Мокрое стекло ждёт, пока ролик встанет на место") : null;
    const release = () => {
      if (handle !== null) continueRender(handle);
      handle = null;
    };
    const ro = new ResizeObserver(() => {
      if (drawRef.current()) {
        ro.disconnect();
        release();
      }
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      release();
    };
  });

  return <canvas ref={ref} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }} />;
};
