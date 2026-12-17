// Who is reading a chat, worked out from the session key OpenClaw builds, never from what a message says.
// Keys look like agent:main:telegram:direct:12345 and agent:main:telegram:group:-100123.

export function parseSession(sessionKey = '') {
  const m = /^agent:[^:]+:([^:]+):(?:[^:]+:)?(direct|group):(.+)$/.exec(sessionKey);
  return m ? { channel: m[1], kind: m[2], id: m[3] } : undefined;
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
