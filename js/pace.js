// Smooth first, sharp second. Watches how frames arrive and picks how many pixels to draw.
// No graphics in here, so test/pace.js can run it against model phones.
export const TIERS = [1, .86, .72, .59, .48];
const N = 24, LOW = TIERS.length - 1;
export class Pace {
  constructor(tier = 0) { this.tier = Math.max(0, Math.min(LOW, tier | 0)); this.wait = 40; this.held = false; this.nolate = false; this.fresh(); }
  get k() { return TIERS[this.tier]; }
  // Loading, a new cave or a closed menu all make a few late frames that say nothing about the phone.
  fresh(n = 45) { this.skip = n; this.n = this.sum = this.late = this.rough = this.calm = this.bad = 0; this.trial = false; }
  to(t) { this.tier = Math.max(0, Math.min(LOW, t)); this.n = this.sum = this.late = this.rough = this.calm = this.bad = 0; this.skip = 3; }
  tick(dt) {
    if (this.skip > 0) { this.skip--; return; }
    this.sum += dt; if (dt > .025) this.late++; if (++this.n < N) return;
    const avg = this.sum / N, late = this.late > 1; this.n = this.sum = this.late = 0; this.rough = late ? this.rough + 1 : 0;
    const slow = avg > .0187 || (this.rough > 1 && !this.nolate);
    if (this.held) return this.hold(avg, slow);
    if (!slow) {
      this.bad = 0; if (this.trial && this.calm > 24) { this.trial = false; this.wait = 40; }
      if (++this.calm >= this.wait && this.tier) { this.to(this.tier - 1); this.trial = true; }
      return;
    }
    if (this.trial) { this.trial = false; this.wait = Math.min(2400, this.wait * 3); return this.to(this.tier + 1); } // sharper did not hold: ask much less often
    if (this.tier < LOW) return this.to(this.tier + (avg > .027 ? 2 : 1));
    this.calm = 0; if (++this.bad > 2) { this.held = true; this.base = avg; this.climb = true; this.good = this.bad = 0; if (avg <= .0187) this.nolate = true; }
  }
  // Still slow with the fewest pixels, so pixels may not be the reason (low power mode, a busy phone).
  // Sharpen again step by step, but only while that costs nothing.
  hold(avg, slow) {
    if (!slow) { if (++this.good > 3) { this.held = false; this.climb = false; this.calm = 0; } return; }
    this.good = 0;
    if (avg > this.base * 1.05) { if (++this.bad > 1) { this.climb = false; if (this.tier < LOW) this.to(this.tier + 1); else this.base = avg; } return; }
    this.bad = 0; if (this.climb && this.tier > 1 && ++this.calm > 2) this.to(this.tier - 1);
  }
}
