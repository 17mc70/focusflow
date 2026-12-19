import type { Phase } from "./timerLogic";

/** 雨势:画面上的雨与听见的雨共用这一个数,越近尾声越疏。专注之外、暂停时都是 0 */
export function rainIntensity(phase: Phase, paused: boolean, progress: number): number {
  if (phase !== "focus" || paused) return 0;
  return 0.28 + 0.72 * (1 - progress);
}

/** 一声磬:功成用低而长的那一声,小憩毕用高而短的那一声 */
export type Chime = "gong" | "rest";

/**
 * 听雨:纯 WebAudio 合成的雨声与磬,零音频资产。
 * 起课落雨、暂停雨住、功成雨歇;雨声的疏密跟着雨势走。
 * 只在真正要出声时才建 AudioContext——它需要用户手势才能跑起来。
 */
class RainSound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private bodyFilter: BiquadFilterNode | null = null;
  private hiss: GainNode | null = null;
  private enabled = true;
  private intensity = 0;

  setEnabled(on: boolean) {
    this.enabled = on;
    if (on) {
      // 不在这里建声路:还没落过雨就保持静默,等 setRain / chime 真要出声时再建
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

  setRain(intensity: number) {
    this.intensity = intensity;
    // 从静到有声要先建声路;自动播放策略若拦着,等第一次手势
    if (intensity > 0 && this.enabled) this.ensure();
    this.apply();
  }

  chime(kind: Chime) {
    if (!this.enabled) return;
    const ctx = this.ensure();
    if (!ctx) return;
    const base = kind === "gong" ? 523.25 : 659.25;
    const partials = [1, 2.0, 2.98, 4.16, 5.43]; // 磬的非谐分音
    const t = ctx.currentTime + 0.02;
    const out = ctx.createGain();
    out.gain.value = kind === "gong" ? 0.5 : 0.32;
    out.connect(ctx.destination);
    partials.forEach((ratio, i) => {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = base * ratio;
      const g = ctx.createGain();
      const peak = 0.6 / (i + 1) ** 1.4;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 5.5 / (1 + i * 0.35));
      osc.connect(g);
      g.connect(out);
      osc.start(t);
      osc.stop(t + 6);
    });
  }

  private ensure(): AudioContext | null {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume().catch(() => {});
      return this.ctx;
    }
    try {
      const ctx = new AudioContext();
      const master = ctx.createGain();
      master.gain.value = 0;
      master.connect(ctx.destination);
      const noise = makeNoise(ctx);

      // 雨幕:白噪过低通,雨越疏越闷
      const bodyFilter = ctx.createBiquadFilter();
      bodyFilter.type = "lowpass";
      bodyFilter.Q.value = 0.4;
      const body = ctx.createGain();
      body.gain.value = 0.9;
      const curtain = ctx.createBufferSource();
      curtain.buffer = noise;
      curtain.loop = true;
      curtain.connect(bodyFilter);
      bodyFilter.connect(body);
      body.connect(master);
      curtain.start();

      // 檐滴:白噪过窄带通,再用慢速随机起伏调音量,一阵一阵地落
      const patter = ctx.createBiquadFilter();
      patter.type = "bandpass";
      patter.frequency.value = 4200;
      patter.Q.value = 3;
      const hiss = ctx.createGain();
      const drips = ctx.createBufferSource();
      drips.buffer = noise;
      drips.loop = true;
      drips.playbackRate.value = 1.31; // 与雨幕错开,免得两路一模一样
      drips.connect(patter);
      patter.connect(hiss);
      hiss.connect(master);
      drips.start();

      const swell = ctx.createBufferSource();
      swell.buffer = noise;
      swell.loop = true;
      const swellFilter = ctx.createBiquadFilter();
      swellFilter.type = "lowpass";
      swellFilter.frequency.value = 5;
      const swellDepth = ctx.createGain();
      swellDepth.gain.value = 0.08;
      swell.connect(swellFilter);
      swellFilter.connect(swellDepth);
      swellDepth.connect(hiss.gain);
      swell.start();

      this.ctx = ctx;
      this.master = master;
      this.bodyFilter = bodyFilter;
      this.hiss = hiss;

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
      return ctx;
    } catch {
      /* 没有 WebAudio 就静默,计时照常 */
      return null;
    }
  }

  private apply() {
    const { ctx, master, bodyFilter, hiss } = this;
    if (!ctx || !master || !bodyFilter || !hiss) return;
    const level = this.enabled ? this.intensity : 0;
    const t = ctx.currentTime;
    // 落雨慢慢起,雨住快快收
    master.gain.setTargetAtTime(0.5 * Math.sqrt(level), t, level > 0 ? 0.4 : 0.18);
    bodyFilter.frequency.setTargetAtTime(900 + 1700 * level, t, 0.8);
    hiss.gain.setTargetAtTime(0.04 + 0.16 * level, t, 0.8);
  }
}

/** 四秒白噪,循环使用 */
function makeNoise(ctx: AudioContext): AudioBuffer {
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

export const rainSound = new RainSound();
