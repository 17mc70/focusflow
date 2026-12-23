import type { Phase } from "./timerLogic";
import { SOUND_VOLUME_MUL, type SoundVolume } from "@/lib/settings";
import type { SoundKind } from "@/lib/soundscape";
import birdsUrl from "@/assets/sound/birds.ogg";
import streamUrl from "@/assets/sound/stream.ogg";
import cricketsUrl from "@/assets/sound/crickets.ogg";

/** 雨势:画面上的雨与听见的雨共用这一个数,越近尾声越疏。专注之外、暂停时都是 0 */
export function rainIntensity(phase: Phase, paused: boolean, progress: number): number {
  if (phase !== "focus" || paused) return 0;
  return 0.28 + 0.72 * (1 - progress);
}

/**
 * 阵:雨脚时密时疏。两个不成倍数的周期(47 秒、31 秒)叠起来,约半分钟一轮、起伏一成半上下。
 * 画面上的雨丝与雨声同读这一个数
 */
export function gustAt(nowMs: number): number {
  const t = nowMs / 1000;
  return (
    1 +
    0.11 * Math.sin((2 * Math.PI * t) / 47 + 0.7) +
    0.07 * Math.sin((2 * Math.PI * t) / 31 + 2.1)
  );
}

/** 时辰:歇时雨霁的声跟着它偏 */
export type AmbienceBand = "morning" | "day" | "dusk" | "night";

/** 歇时雨霁:鸟、溪、风、虫四层各响多少(0 为不响);长歇风略明显 */
export interface BreakLayers {
  birds: number;
  stream: number;
  wind: number;
  crickets: number;
}
export function breakLayers(band: AmbienceBand, long: boolean): BreakLayers {
  const w = long ? 1.4 : 1;
  switch (band) {
    case "morning":
      return { birds: 1, stream: 0, wind: 0.35 * w, crickets: 0 };
    case "day":
      return { birds: 0, stream: 0.9, wind: 0.4 * w, crickets: 0 };
    case "dusk":
      return { birds: 0, stream: 0, wind: 0.6 * w, crickets: 0 };
    case "night":
      return { birds: 0, stream: 0, wind: 0.25 * w, crickets: 1 };
  }
}

/**
 * 山声在专注里的包络:起课为一,越近尾声越轻;闲置与歇着稳在一。
 * 暂停不掐山声——进度不走,包络就冻在那一刻(计时自己的雨仍是暂停雨住)
 */
export function soundscapeEnv(phase: Phase, progress: number): number {
  if (phase !== "focus") return 1;
  return rainIntensity("focus", false, progress);
}

/** 计时此刻的样子:雨声与歇时雨霁都从这一份里算 */
export interface TimerSound {
  phase: Phase;
  paused: boolean;
  progress: number;
  now: number;
  band: AmbienceBand;
  long: boolean;
}

/** 一声磬:起课用短而轻的引磬,功成用低而长的那一声,小憩毕用高而短的那一声 */
export type Chime = "start" | "gong" | "rest";

const CHIMES: Record<Chime, { base: number; gain: number; decay: number; partials: number[] }> = {
  start: { base: 783.99, gain: 0.2, decay: 1.6, partials: [1, 2.01, 3.02] },
  gong: { base: 523.25, gain: 0.5, decay: 5.5, partials: [1, 2.0, 2.98, 4.16, 5.43] },
  rest: { base: 659.25, gain: 0.32, decay: 5.5, partials: [1, 2.0, 2.98, 4.16, 5.43] },
};

/** 三样实录:林鸟、溪、草虫(CC0 / CC-BY,来源见 CREDITS.md) */
type LayerKey = "birds" | "stream" | "crickets";
const RECORDED: [LayerKey, string][] = [
  ["birds", birdsUrl],
  ["stream", streamUrl],
  ["crickets", cricketsUrl],
];

/** 歇时雨霁的总线响度 */
const AMB_BUS = 0.8;
/** 山声(非雨)的总线响度:实录已归一到约 -30 dB,抬一些才与雨相当 */
const SC_BUS = 1.0;
const SC_LAYER = 1.7;

/**
 * 听雨与山声:纯 WebAudio 合成的雨（雨幕、低层、檐滴、单滴）与松风,三样合法实录(鸟、溪、虫),加一声磬。
 * 计时模式:专注落雨（阵、远近、单滴）,歇时雨霁（余滴、松风、随时辰的鸟 / 溪 / 虫）。
 * 山声模式:选中的那一声随时能放、专注里随进度渐收,计时的雨与雨霁让位。
 * 只在真正要出声时才建 AudioContext——它需要用户手势才能跑起来。
 */
class RainSound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private bodyFilter: BiquadFilterNode | null = null;
  private hiss: GainNode | null = null;
  private far: GainNode | null = null;
  private amb: GainNode | null = null;
  private wind: GainNode | null = null;
  private layerGains: Partial<Record<LayerKey, GainNode>> = {};
  /** 三样实录的解码结果与正在响的实例:错开相位交叉淡化,听不出循环 */
  private buffers: Partial<Record<LayerKey, AudioBuffer>> = {};
  private layerVoices: Partial<Record<LayerKey, { src: AudioBufferSourceNode; g: GainNode }>> = {};
  private layerTimers: Partial<Record<LayerKey, number>> = {};
  private noise: AudioBuffer | null = null;
  private loading = false;
  private enabled = true;
  private volume: SoundVolume = "mid";
  private timer: TimerSound | null = null;
  /** 山声:开着时听哪一声;关着(null)就是计时的雨说了算 */
  private soundscape: SoundKind | null = null;
  private breakSince = 0;
  private dripTimer: ReturnType<typeof setInterval> | null = null;
  /** 上次撒单滴的时刻:setTimer 实际每秒才报一次,按真实间隔算雨点才不稀 */
  private lastDropAt = 0;

  /** 此刻要不要出声:山声开着、歇着、或专注落雨中 */
  private needsContext(): boolean {
    const t = this.timer;
    if (!t) return false;
    if (this.soundscape != null) return true;
    if (t.phase === "break") return true;
    return t.phase === "focus" && !t.paused;
  }

  /** 雨的总线上此刻该有多大的雨势(已含阵与开关);山声选了别的,雨就是零 */
  private rainLevel(): number {
    const t = this.timer;
    if (!this.enabled || !t) return 0;
    const gust = gustAt(t.now);
    if (this.soundscape == null) {
      return rainIntensity(t.phase, t.paused, t.progress) * gust;
    }
    if (this.soundscape !== "rain") return 0;
    return soundscapeEnv(t.phase, t.progress) * gust;
  }

  setEnabled(on: boolean) {
    this.enabled = on;
    if (on) {
      if (this.needsContext()) this.ensure();
      const ctx = this.ctx;
      if (ctx?.state === "suspended") void ctx.resume().catch(() => {});
      this.apply();
    } else {
      this.apply();
      // 淡出之后挂起,省电;再打开时 resume
      const ctx = this.ctx;
      if (ctx) setTimeout(() => (!this.enabled && ctx.suspend().catch(() => {})), 1200);
    }
  }

  setVolume(kind: SoundVolume) {
    this.volume = kind;
    this.apply();
  }

  /** 计时每跳一次就报一次:相位、进度、阵的时刻、时辰、长歇 */
  setTimer(t: TimerSound) {
    const prev = this.timer;
    if (t.phase === "break" && prev?.phase !== "break") this.breakSince = Date.now();
    this.timer = t;
    if (this.enabled && this.needsContext()) this.ensure();
    this.apply();
    // 专注里的单滴:计时落雨,或山声选了雨,都撒在雨的总线上
    const lv = this.rainLevel();
    if (this.enabled && this.master && t.phase === "focus" && lv > 0) {
      const nowMs = Date.now();
      const dt = this.lastDropAt ? Math.min(0.5, (nowMs - this.lastDropAt) / 1000) : 0.25;
      this.lastDropAt = nowMs;
      this.drops(0.3 + 2.4 * lv, dt, this.master, lv);
    } else {
      this.lastDropAt = 0;
    }
    // 歇时雨霁的余滴:只在山声关着时
    if (this.enabled && this.soundscape == null && t.phase === "break") this.startDripTimer();
    else this.stopDripTimer();
  }

  /** 山声:传选中的那一声即响;传 null 静下来,计时的雨与雨霁回来 */
  setSoundscape(kind: SoundKind | null) {
    this.soundscape = kind;
    if (kind != null && this.enabled) this.ensure();
    this.apply();
    const t = this.timer;
    if (this.enabled && kind == null && t?.phase === "break") this.startDripTimer();
    else this.stopDripTimer();
  }

  chime(kind: Chime) {
    if (!this.enabled) return;
    const ctx = this.ensure();
    if (!ctx) return;
    const { base, gain, decay, partials } = CHIMES[kind];
    const t = ctx.currentTime + 0.02;
    const out = ctx.createGain();
    out.gain.value = gain * SOUND_VOLUME_MUL[this.volume];
    out.connect(ctx.destination);
    partials.forEach((ratio, i) => {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = base * ratio;
      const g = ctx.createGain();
      const peak = 0.6 / (i + 1) ** 1.4;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + decay / (1 + i * 0.35));
      osc.connect(g);
      g.connect(out);
      osc.start(t);
      osc.stop(t + decay + 0.5);
    });
  }

  private ensure(): AudioContext | null {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume().catch(() => {});
      return this.ctx;
    }
    try {
      const ctx = new AudioContext();
      const noise = makeNoise(ctx);
      this.noise = noise;

      // 雨的总线
      const master = ctx.createGain();
      master.gain.value = 0;
      master.connect(ctx.destination);

      // 雨幕:白噪过低通,雨越疏越闷
      const bodyFilter = ctx.createBiquadFilter();
      bodyFilter.type = "lowpass";
      bodyFilter.Q.value = 0.4;
      const body = ctx.createGain();
      body.gain.value = 0.9;
      const curtain = loopSource(ctx, noise, 1);
      curtain.connect(bodyFilter);
      bodyFilter.connect(body);
      body.connect(master);

      // 山间雨幕的低层:更闷的一层,远远的,把远近撑开
      const farFilter = ctx.createBiquadFilter();
      farFilter.type = "lowpass";
      farFilter.frequency.value = 320;
      farFilter.Q.value = 0.5;
      const far = ctx.createGain();
      far.gain.value = 0.1;
      const farSource = loopSource(ctx, noise, 0.87);
      farSource.connect(farFilter);
      farFilter.connect(far);
      far.connect(master);

      // 檐滴:白噪过窄带通,再用慢速随机起伏调音量,一阵一阵地落
      const patter = ctx.createBiquadFilter();
      patter.type = "bandpass";
      patter.frequency.value = 4200;
      patter.Q.value = 3;
      const hiss = ctx.createGain();
      const drips = loopSource(ctx, noise, 1.31); // 与雨幕错开,免得两路一模一样
      drips.connect(patter);
      patter.connect(hiss);
      hiss.connect(master);

      const swell = loopSource(ctx, noise, 1);
      const swellFilter = ctx.createBiquadFilter();
      swellFilter.type = "lowpass";
      swellFilter.frequency.value = 5;
      const swellDepth = ctx.createGain();
      swellDepth.gain.value = 0.08;
      swell.connect(swellFilter);
      swellFilter.connect(swellDepth);
      swellDepth.connect(hiss.gain);

      // 风与鸟 / 溪 / 虫的总线:歇时雨霁与山声共用
      const amb = ctx.createGain();
      amb.gain.value = 0;
      amb.connect(ctx.destination);

      // 松风:低通噪声,一呼一吸地起伏(约十六秒一轮)
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = "lowpass";
      windFilter.frequency.value = 480;
      windFilter.Q.value = 0.4;
      const windMod = ctx.createGain();
      windMod.gain.value = 0.35;
      const windSource = loopSource(ctx, noise, 0.61);
      windSource.connect(windFilter);
      windFilter.connect(windMod);
      const wind = ctx.createGain();
      wind.gain.value = 0;
      windMod.connect(wind);
      wind.connect(amb);
      const breath = ctx.createOscillator();
      breath.type = "sine";
      breath.frequency.value = 0.06;
      const breathDepth = ctx.createGain();
      breathDepth.gain.value = 0.22;
      breath.connect(breathDepth);
      breathDepth.connect(windMod.gain);
      breath.start();

      this.ctx = ctx;
      this.master = master;
      this.bodyFilter = bodyFilter;
      this.hiss = hiss;
      this.far = far;
      this.amb = amb;
      this.wind = wind;

      // 自动播放策略可能把声路挂起:页面里第一次有手势就唤醒
      if (ctx.state === "suspended") {
        const wake = () => {
          void ctx
            .resume()
            .then(() => {
              if (ctx.state !== "running") return;
              window.removeEventListener("pointerdown", wake);
              window.removeEventListener("keydown", wake);
            })
            .catch(() => {});
        };
        window.addEventListener("pointerdown", wake);
        window.addEventListener("keydown", wake);
      }

      this.loadRecordings();
      return ctx;
    } catch {
      /* 没有 WebAudio 就静默,计时照常 */
      return null;
    }
  }

  /** 三样实录:第一次建声路时取回来、解码,挂成可循环的一层;取不到只是少一层声 */
  private loadRecordings() {
    if (this.loading || !this.ctx) return;
    this.loading = true;
    const ctx = this.ctx;
    for (const [key, url] of RECORDED) {
      fetch(url)
        .then((r) => r.arrayBuffer())
        .then((buf) => ctx.decodeAudioData(buf))
        .then((decoded) => this.attachLayer(key, decoded))
        .catch(() => {
          /* 资产不可用时只是少了这一层 */
        });
    }
  }

  private attachLayer(key: LayerKey, buffer: AudioBuffer) {
    const ctx = this.ctx;
    const amb = this.amb;
    if (!ctx || !amb) return;
    const g = ctx.createGain();
    g.gain.value = 0;
    g.connect(amb);
    this.layerGains[key] = g;
    this.buffers[key] = buffer;
    this.apply();
    this.swapLayer(key);
  }

  /**
   * 换一个错开相位的实例:新的从循环里的随机一点起、3 秒淡入,旧的 3 秒淡出,
   * 每 18–40 秒换一次——录得再短也听不出循环(溪、林鸟、草虫都靠它)
   */
  private swapLayer(key: LayerKey) {
    const ctx = this.ctx;
    const buf = this.buffers[key];
    const layer = this.layerGains[key];
    if (!ctx || !buf || !layer) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(1, t + 3);
    src.connect(g);
    g.connect(layer);
    src.start(t, Math.random() * buf.duration);
    const old = this.layerVoices[key];
    if (old) {
      old.g.gain.cancelScheduledValues(t);
      old.g.gain.setValueAtTime(old.g.gain.value, t);
      old.g.gain.linearRampToValueAtTime(0, t + 3);
      old.src.stop(t + 3.2);
    }
    this.layerVoices[key] = { src, g };
    this.layerTimers[key] = window.setTimeout(() => this.swapLayer(key), 18_000 + Math.random() * 22_000);
  }

  private apply() {
    const { ctx, master, bodyFilter, hiss, far, amb } = this;
    if (!ctx || !master || !bodyFilter || !hiss || !far || !amb) return;
    const vol = SOUND_VOLUME_MUL[this.volume];
    const tt = ctx.currentTime;
    const lv = this.rainLevel();
    // 落雨慢慢起,雨住快快收
    master.gain.setTargetAtTime(0.5 * Math.sqrt(lv) * vol, tt, lv > 0 ? 0.4 : 0.18);
    bodyFilter.frequency.setTargetAtTime(900 + 1700 * lv, tt, 0.8);
    hiss.gain.setTargetAtTime(0.04 + 0.16 * lv, tt, 0.8);
    far.gain.setTargetAtTime(0.1 + 0.22 * lv, tt, 0.8);

    // 风与鸟 / 溪 / 虫的总线:山声关着时只在歇时雨霁响;山声开着时只听选的那一声
    let bus = 0;
    let layers: BreakLayers = { birds: 0, stream: 0, wind: 0, crickets: 0 };
    const t = this.timer;
    if (this.enabled && t) {
      if (this.soundscape == null) {
        if (t.phase === "break") {
          bus = AMB_BUS * vol;
          layers = breakLayers(t.band, t.long);
        }
      } else if (this.soundscape !== "rain") {
        bus = SC_BUS * vol;
        const env = soundscapeEnv(t.phase, t.progress) * SC_LAYER;
        layers = {
          birds: this.soundscape === "birds" ? env : 0,
          stream: this.soundscape === "stream" ? env : 0,
          wind: this.soundscape === "wind" ? env : 0,
          crickets: this.soundscape === "crickets" ? env : 0,
        };
      }
    }
    amb.gain.setTargetAtTime(bus, tt, bus > 0 ? 0.8 : 0.4);
    const set = (node: GainNode | null | undefined, v: number) => {
      if (node) node.gain.setTargetAtTime(v, tt, 0.8);
    };
    set(this.wind, layers.wind);
    set(this.layerGains.birds, layers.birds);
    set(this.layerGains.stream, layers.stream);
    set(this.layerGains.crickets, layers.crickets);
  }

  /** 每 dt 秒撒下约 rate 颗雨点(泊松近似) */
  private drops(rate: number, dt: number, dest: GainNode, strength: number) {
    let n = rate * dt;
    while (n > 0) {
      if (Math.random() < n) this.drip(dest, strength);
      n -= 1;
    }
  }

  /** 一颗雨点:白噪过窄带通的短脉冲,音高、长短、轻重都不规则 */
  private drip(dest: GainNode, strength: number) {
    const ctx = this.ctx;
    const noise = this.noise;
    if (!ctx || !noise) return;
    const t = ctx.currentTime + 0.01;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 1600 + Math.random() * 2400;
    bp.Q.value = 6 + Math.random() * 6;
    const g = ctx.createGain();
    const peak = (0.06 + 0.2 * strength) * (0.4 + Math.random() * 0.6);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05 + Math.random() * 0.12);
    src.connect(bp);
    bp.connect(g);
    g.connect(dest);
    src.start(t, Math.random() * 3.5, 0.25);
  }

  /** 歇时的余滴:刚歇时密些,半分钟之后只剩零星 */
  private startDripTimer() {
    if (this.dripTimer != null) return;
    this.dripTimer = setInterval(() => {
      const t = this.timer;
      if (!t || t.phase !== "break" || this.soundscape != null || !this.enabled || !this.amb) return;
      const elapsed = (Date.now() - this.breakSince) / 1000;
      const rate = 0.12 + 1.1 * Math.exp(-elapsed / 25);
      this.drops(rate, 0.25, this.amb, 0.35);
    }, 250);
  }

  private stopDripTimer() {
    if (this.dripTimer == null) return;
    clearInterval(this.dripTimer);
    this.dripTimer = null;
  }
}

/** 四秒白噪,循环使用 */
function makeNoise(ctx: AudioContext): AudioBuffer {
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

/** 循环播放的一段噪声,可错开速率免得几路一模一样 */
function loopSource(ctx: AudioContext, buffer: AudioBuffer, rate: number): AudioBufferSourceNode {
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;
  src.playbackRate.value = rate;
  src.start();
  return src;
}

export const rainSound = new RainSound();
