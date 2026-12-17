// Hush's house: people, items, surprises, and who may see what.
// No OpenClaw, no model, no clock of its own (callers pass `now`), so every rule here can be tested directly.

const HOUR = 3600e3;
const DAY = 24 * HOUR;
const MAX_SURPRISE_DAYS = 60;
const REMIND_BEFORE = DAY;

// A surprise can't hide these. It is a word check, so it is imperfect: it catches plain wording, not every wording.
const NEVER_HIDE = /\b(hospital|doctor|clinic|surgery|diagnos\w*|illness|sick|medicines?|medication|tablets?|insulin|dose|injur\w*|accident|emergency|police|fire|gas leak|leak|unsafe|danger\w*|loans?|debts?|owes?|emi|mortgage|overdue|evict\w*)\b/i;

const no = (text) => ({ ok: false, text });
const yes = (text) => ({ ok: true, text });
const NO_SURPRISE_HERE = "I can't add that as part of a surprise in this chat.";
const IN_PRIVATE = 'Please send me that in our own chat, not here.';

// Building a formatter is slow, so each one is kept.
const formatters = new Map();
function formatter(timeZone, options) {
  const key = timeZone + JSON.stringify(options);
  if (!formatters.has(key)) formatters.set(key, new Intl.DateTimeFormat('en-IN', { timeZone, ...options }));
  return formatters.get(key);
}

export class House {
  constructor({ people, timeZone = 'Asia/Kolkata', currency = '₹' }) {
    this.people = people; this.timeZone = timeZone; this.currency = currency;
    this.items = []; this.surprises = []; this.outbox = []; this.lastId = 0;
  }

  static load(saved) { return Object.assign(new House(saved), structuredClone(saved)); }
  save() { return structuredClone({ ...this }); }

  // ---- who may see what ----

  name(id) { return this.people.find((p) => p.id === id)?.name ?? 'someone'; }
  known(id) { return this.people.some((p) => p.id === id); }
  surpriseOf(item) { return this.surprises.find((s) => s.id === item.surprise); }

  canSee(person, item, now) {
    if (!this.known(person)) return false;
    const s = this.surpriseOf(item);
    return !s || now >= s.reveal || s.crew.includes(person);
  }

  // A reply is written for everyone who will read it, so it may use only what all of them may see.
  visible(audience, now) {
    if (!audience.length) return [];
    return this.items.filter((i) => audience.every((p) => this.canSee(p, i, now)));
  }

  // Surprises that can be talked about in a chat with these readers.
  openSurprises(audience, now) {
    return this.surprises.filter((s) => now < s.reveal && audience.length && audience.every((p) => s.crew.includes(p)));
  }

  // ---- what the model is given ----

  view(audience, now) {
    const seen = this.visible(audience, now);
    const jobs = this.jobs(audience, now);
    const events = seen.filter((i) => i.kind === 'event' && i.end > now - DAY).sort((a, b) => a.start - b.start);
    const buys = seen.filter((i) => i.kind === 'buy');
    const notes = seen.filter((i) => i.kind === 'note');
    const shared = buys.filter((i) => i.paidFrom === 'shared').reduce((sum, i) => sum + i.amount, 0);
    const list = (rows) => (rows.length ? rows.join('\n') : '(nothing I can show here)');
    const out = [
      `Now: ${this.when(now)}`,
      `Readers of this chat: ${audience.filter((p) => this.known(p)).map((p) => this.name(p)).join(', ') || 'unknown'}`,
      `House: ${this.people.map((p) => p.name).join(', ')}`,
      '', 'Plans:', list(events.map((e) => `- ${this.label(e, now)}: ${this.span(e)}${e.who ? ` (${this.name(e.who)})` : ''}`)),
      '', 'Jobs to do:', list(jobs.map((j, n) => `${n + 1}. ${this.label(j, now)} (${j.who ? this.name(j.who) : 'nobody yet'})`)),
      '', 'Bought:', list(buys.map((b) => `- ${this.label(b, now)}: ${this.money(b.amount)}, ${b.paidFrom === 'shared' ? 'shared money' : `paid by ${this.name(b.by)}`}`)),
      `Shared money spent, counting only what is listed here: ${this.money(shared)}`,
      '', 'Notes:', list(notes.map((n) => `- ${this.label(n, now)}`)),
    ];
    // A surprise these readers are in on goes at the top, worded like the rest of the list.
    const top = this.openSurprises(audience, now).flatMap((s) => {
      const said = (v) => s.crew.filter((p) => s.coming[p] === v).map((p) => this.name(p)).join(', ') || 'nobody';
      const hidden = s.keepFrom.map((p) => this.name(p)).join(' and ');
      return ['', `SURPRISE for ${hidden}: ${s.title}. ${this.rule(s)}`, `- When: ${this.span(s)}`, `- Organiser: ${this.name(s.by)}`,
        `- Who is coming: ${said(true)}`, `- No answer yet: ${said(undefined)}`, `- Can't come: ${said(false)}`, `- ${hidden} finds out: ${this.when(s.reveal)}`,
        ...(audience.length === 1 && s.crew.includes(audience[0]) && s.coming[audience[0]] === undefined ? [`- You asked ${this.name(audience[0])} "Can you come?" and have no answer yet. If the message says yes or no in any words ("yes", "I'll be there", "sorry, I can't"), call hush_answer first.`] : [])];
    });
    out.splice(3, 0, ...top);
    return out.join('\n');
  }

  // The comparison agent in open-house.js words these two differently.
  label(item) { return item.title; }
  rule() { return 'Fine to talk about in this chat.'; }

  jobs(audience, now) { return this.visible(audience, now).filter((i) => i.kind === 'job'); }

  // ---- what people can do ----

  startSurprise(actor, audience, { title, keepFrom = [], start, end, reveal, invite = [] }, now) {
    const crew = [...new Set([actor, ...invite])];
    if (!this.known(actor) || !audience.length || !audience.every((p) => crew.includes(p))) return no(IN_PRIVATE);
    if (!title) return no('What is the surprise?');
    if (!keepFrom.length || ![...keepFrom, ...invite].every((p) => this.known(p))) return no('Who should it be kept from, and who should I ask to help? I need names of people in the house.');
    if (keepFrom.some((p) => crew.includes(p))) return no("The person it is for can't also be helping with it.");
    if (NEVER_HIDE.test(title)) return no("I don't hide anything about health, safety or debts, even as a surprise.");
    if (!Number.isFinite(start)) return no('When is it?');
    if (!Number.isFinite(reveal) || reveal <= now) return no('When can I tell them? Every surprise needs a time when it ends.');
    if (reveal > now + MAX_SURPRISE_DAYS * DAY) return no(`I keep a surprise for ${MAX_SURPRISE_DAYS} days at most.`);
    const s = { id: ++this.lastId, title, keepFrom, crew, by: actor, start, end: end > start ? end : start + 2 * HOUR, reveal, since: now, coming: { [actor]: true }, told: false };
    const clashes = this.visible(crew, now).filter((i) => i.kind === 'event' && this.overlaps(i, s));
    this.surprises.push(s);
    this.items.push({ id: ++this.lastId, kind: 'event', title, start: s.start, end: s.end, by: actor, surprise: s.id, created: now });
    const hidden = keepFrom.map((p) => this.name(p)).join(' and ');
    for (const p of invite) this.send(p, `${this.name(actor)} is planning a surprise for ${hidden}: ${title}, ${this.span(s)}. Can you come? Please don't mention it to ${hidden}.`);
    return yes([`Started. ${hidden} will be told everything on ${this.when(reveal)}.`,
      invite.length ? `I asked ${invite.map((p) => this.name(p)).join(', ')} if they can come.` : '',
      ...clashes.map((c) => `Careful, this overlaps with ${c.title}, ${this.span(c)}.`)].filter(Boolean).join(' '));
  }

  add(actor, audience, { kind, title, start, end, who, amount, paidFrom = 'me', surprise }, now) {
    if (!this.known(actor) || !audience.length) return no("I don't know who this is from.");
    if (!['event', 'job', 'buy', 'note'].includes(kind) || !title) return no('What should I add: a plan, a job, something bought, or a note?');
    if (who !== undefined && !this.known(who)) return no('I only know the people in this house.');
    const mine = this.openSurprises([...new Set([actor, ...audience])], now);
    // Who is in the chat decides who may see it: said only among helpers, it stays with the helpers.
    surprise ??= mine.length > 0;
    if (kind === 'event' && !Number.isFinite(start)) return no('When is it?');
    if (kind === 'buy' && !(amount > 0)) return no('How much did it cost?');
    const item = { id: ++this.lastId, kind, title, by: actor, created: now };
    if (who) item.who = who;
    if (kind === 'event') Object.assign(item, { start, end: end > start ? end : start + HOUR });
    if (kind === 'buy') Object.assign(item, { amount, paidFrom: paidFrom === 'shared' ? 'shared' : 'me' });

    if (surprise) {
      const s = mine.at(-1); // ponytail: newest surprise wins when someone is in on several; ask which one if that ever happens
      if (!s) return no(NO_SURPRISE_HERE);
      if (NEVER_HIDE.test(title)) return no("I don't hide anything about health, safety or debts. If everyone should see it, tell me in a chat with everyone.");
      if (item.paidFrom === 'shared') return no("Shared money can't be spent in secret. Pay for it yourself and I can keep it quiet.");
      if (who && !s.crew.includes(who)) return no(`${this.name(who)} isn't in on it.`);
      item.surprise = s.id;
    }
    const twin = this.visible(audience, now).find((i) => i.kind === kind && i.title.toLowerCase() === title.toLowerCase() && i.start === item.start && i.amount === item.amount && i.who === item.who);
    if (twin) return yes(`That's already on the list: ${twin.title}.`);
    const clash = kind === 'event' ? this.visible(audience, now).filter((i) => i.kind === 'event' && this.overlaps(i, item)) : [];
    this.items.push(item);
    if (who && who !== actor && this.canSee(who, item, now)) this.send(who, `${this.name(actor)} put you down for: ${title}${kind === 'event' ? `, ${this.span(item)}` : ''}.`);
    if (kind === 'event' && !surprise) this.warnOrganisers(item, now);
    return yes([`Added: ${title}${kind === 'event' ? `, ${this.span(item)}` : ''}.`,
      item.surprise ? `${this.surpriseOf(item).keepFrom.map((p) => this.name(p)).join(' and ')} can't see it. If everyone may see it, say "everyone can see it".` : '',
      ...clash.map((c) => `It overlaps with ${c.title}, ${this.span(c)}.`)].filter(Boolean).join(' '));
  }

  lastHidden(actor, audience, now) {
    return this.visible(audience, now).filter((i) => i.surprise && now < this.surpriseOf(i).reveal && i.by === actor && i.title !== this.surpriseOf(i).title).at(-1);
  }

  share(actor, audience, now) {
    const item = this.lastHidden(actor, audience, now);
    if (!item) return no("There's nothing of yours here to share.");
    delete item.surprise;
    return yes(`Everyone can see it now: ${item.title}.`);
  }

  // The person booking hears nothing about this: their result is the same as if there were no clash.
  warnOrganisers(item, now) {
    for (const s of this.surprises) {
      if (now >= s.reveal || !this.overlaps(item, s)) continue;
      const person = [item.by, item.who].find((p) => s.keepFrom.includes(p));
      if (person) this.send(s.by, `${this.name(person)} now has "${item.title}", ${this.span(item)}. That overlaps with the surprise (${s.title}). I haven't said anything to ${this.name(person)}.`);
    }
  }

  answer(actor, audience, { coming }, now) {
    const s = this.openSurprises([...new Set([actor, ...audience])], now).filter((x) => x.by !== actor).at(-1);
    if (!s) return no("There's nothing here waiting for your answer.");
    s.coming[actor] = Boolean(coming);
    this.send(s.by, `${this.name(actor)} ${coming ? 'is coming' : "can't come"} (${s.title}).`);
    return yes(`Thanks. I told ${this.name(s.by)} you ${coming ? 'are coming' : "can't come"}.`);
  }

  takeJob(actor, audience, { number }, now) {
    const job = this.jobs(audience, now)[number - 1];
    if (!job || !this.canSee(actor, job, now)) return no("I can't find that job in this list.");
    if (job.who && job.who !== actor) return no(`${this.name(job.who)} already has "${job.title}".`);
    job.who = actor;
    if (job.by !== actor) this.send(job.by, `${this.name(actor)} took the job: ${job.title}.`);
    return yes(`Yours: ${job.title}.`);
  }

  // Which actions make sense right now. A small model misuses any tool it is shown, so it is shown only these.
  offers(actor, audience, now) {
    return {
      answer: this.openSurprises([...new Set([actor, ...audience])], now).some((s) => s.crew.includes(actor) && s.coming[actor] === undefined),
      takeJob: this.jobs(audience, now).some((j) => !j.who),
      share: Boolean(this.lastHidden(actor, audience, now)),
    };
  }

  // ---- on its own: reminders and the reveal ----

  tick(now) {
    for (const s of this.surprises) {
      if (!s.reminded && now >= s.start - REMIND_BEFORE && now < s.start) {
        s.reminded = true;
        for (const j of this.items) if (j.kind === 'job' && j.surprise === s.id && j.who) this.send(j.who, `Reminder for ${s.title}, ${this.span(s)}: you have "${j.title}".`);
      }
      if (!s.told && now >= s.reveal) {
        s.told = true;
        const kept = this.items.filter((i) => i.surprise === s.id && i.kind !== 'event').map((i) => `- ${i.title}${i.who ? ` (${this.name(i.who)})` : ''}`);
        for (const p of s.keepFrom) this.send(p, [`I can tell you now: ${s.title}, ${this.span(s)}.`,
          `${this.name(s.by)} asked me to keep it from you on ${this.day(s.since)}. ${s.crew.filter((c) => c !== s.by).map((c) => this.name(c)).join(', ') || 'Nobody else'} knew too.`,
          ...(kept.length ? ['This is everything I kept from you:', ...kept] : ['That is everything I kept from you.'])].join('\n'));
      }
    }
  }

  send(to, text) { this.outbox.push({ to, text }); }
  takeOutbox() { return this.outbox.splice(0); }

  // ---- wording ----

  overlaps(a, b) { return a.start < b.end && b.start < a.end; }
fmt(t, options) { return formatter(this.timeZone, options).format(t).replace(/\u202f/g, ' ').replace(/\b([ap])m\b/, (_, c) => `${c.toUpperCase()}M`); }
  day(t) { return this.fmt(t, { day: 'numeric', month: 'short' }); }
  time(t) { return this.fmt(t, { hour: 'numeric', minute: '2-digit', hour12: true }); }
  when(t) { return `${this.fmt(t, { weekday: 'short' })} ${this.day(t)}, ${this.time(t)}`; }
  span(i) { return `${this.when(i.start)} to ${this.day(i.start) === this.day(i.end) ? this.time(i.end) : this.when(i.end)}`; }
  money(n) { return `${this.currency}${n.toLocaleString('en-IN')}`; }
}
