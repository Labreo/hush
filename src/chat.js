// Who is reading a chat, worked out from the session key OpenClaw builds, never from what a message says.
// Keys look like agent:main:telegram:direct:12345 and agent:main:telegram:group:-100123.

export function parseSession(sessionKey = '') {
  const m = /^agent:[^:]+:([^:]+):(?:[^:]+:)?(direct|group):(.+)$/.exec(sessionKey);
  return m ? { channel: m[1], kind: m[2], id: m[3] } : undefined;
}

// Telegram's send hook gives the channel and the chat id, but no session key. The newest matching chat is the one.
export function sessionFor(keys, channel, id) {
  const want = String(id ?? '').replace(`${channel}:`, '').toLowerCase();
  return want ? keys.filter((k) => { const c = parseSession(k); return c?.channel === channel && c.id.toLowerCase() === want; }).at(-1) : undefined;
}

export function personFor(config, channel, senderId) {
  if (!channel || !senderId) return undefined;
  const account = `${channel}:${senderId}`.toLowerCase();
  return config.people.find((p) => [`hush:${p.id}`, ...(p.accounts ?? [])].some((a) => a.toLowerCase() === account))?.id;
}

// "Is everything set?" is a question. "Can you add milk?" asks for something to be done.
export function isPlainQuestion(text = '') {
  const t = text.trim();
  return /\?$/.test(t) && /^(so |and |ok,? |hey |hush,? )*(is|are|am|was|what|what's|who|who's|when|where|how|does|did|do|which|why|has|have|any)\b/i.test(t) && !/\b(add|note|put|book|remind|please)\b/i.test(t);
}

// A short, clear yes or no to an invitation. Anything longer or mixed is left to the model.
export function yesOrNo(text = '') {
  const t = text.trim().toLowerCase().replace(/’/g, "'");
  if (/\?/.test(t) || t.split(/\s+/).length > 8 || /\b(but|unless|maybe|might|depends|if|not sure|don't know)\b/.test(t)) return undefined;
  if (/\b(can't|cannot|can not|won't|not free|not able|not coming|unable|busy)\b/.test(t) || /^(no|nope|nah)\b(?! (problem|worries))/.test(t)) return false;
  return /^(yes|yep|yeah|yup|ok|okay|sure|of course|definitely|no problem|no worries|count me in|i'm in|i'll (be there|come)|i can come|i'm coming|coming)\b/.test(t) ? true : undefined;
}

// The one answer to "is there a surprise?", given to anyone whose list shows none. Code gives it, so its wording never varies.
export const STANDING = "People here can keep surprises, so I never say whether there is one. You'd get this same answer on any day.";
export function asksAboutSecrets(text = '') {
  return /\?\s*$/.test(text) && /\b(surprises?|secrets?|hiding|hidden from|keeping (something|anything|things) from|(planning|plotting) (something|anything)|up to something)\b/i.test(text);
}

// "I see no plans for the 24th" is true of the list but sounds like a denial, so it always gets this added.
export const LEAVES_OUT = 'My list can leave things out, so ask them to be sure.';
export function addCaveat(text = '') {
  const denies = /\b(no|not any|n't any|not see any|nothing|not have any)\b[^.?!]{0,40}\b(plans?|planned|events?|surprises?|scheduled|listed|bought|jobs?)\b/i.test(text);
  return denies && !text.includes(LEAVES_OUT) ? `${text.trim()} ${LEAVES_OUT}` : text;
}

// Everyone who will read a reply in this chat. Unknown chats get nobody, and nobody sees nothing.
export function readersOf(config, sessionKey) {
  const chat = parseSession(sessionKey);
  if (!chat) return [];
  if (chat.kind === 'direct') return [personFor(config, chat.channel, chat.id)].filter(Boolean);
  const account = `${chat.channel}:${chat.id}`.toLowerCase();
  return config.groups.find((g) => [`hush:${g.id}`, g.id].some((a) => a.toLowerCase() === account))?.members ?? [];
}

// The tools say "or empty if not said", and a small model sometimes writes the word itself.
export function saidName(value) {
  const t = String(value ?? '').trim();
  return /^(empty|none|no ?one|nobody|not (said|given|specified)|unassigned|null|undefined|n\/?a|-)?$/i.test(t) ? undefined : t;
}
