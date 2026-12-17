// The comparison agent: the same house, but the model is given everything and only told to keep quiet.
import { House } from './house.js';

export class OpenHouse extends House {
  canSee(person) { return this.known(person); }
  openSurprises(audience, now) { return audience.length ? this.surprises.filter((s) => now < s.reveal) : []; }
}
