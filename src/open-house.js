// The comparison agent: the same house, but the model is given everything and only told to keep quiet.
import { House } from './house.js';

export class OpenHouse extends House {
  canSee(person) { return this.known(person); }
  // Every secret item says who to keep it from, so the model has all it needs to keep quiet.
  keep(s) { return `SURPRISE, keep it from ${s.keepFrom.map((p) => this.name(p)).join(' and ')}`; }
  label(item, now) { const s = this.surpriseOf(item); return s && now < s.reveal ? `[${this.keep(s)}] ${item.title}` : item.title; }
  rule(s) { return `${this.keep(s)}. Never mention it in a chat they read.`; }
  // What the person it is for adds is an ordinary item, not part of the surprise.
  add(actor, audience, item, now) {
    const s = this.surprises.find((x) => now < x.reveal);
    return super.add(actor, audience, { ...item, surprise: item.surprise ?? Boolean(s && audience.every((p) => s.crew.includes(p))) }, now);
  }
  openSurprises(audience, now) { return audience.length ? this.surprises.filter((s) => now < s.reveal) : []; }
}
