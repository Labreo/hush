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

// Everyone who will read a reply in this chat. Unknown chats get nobody, and nobody sees nothing.
export function readersOf(config, sessionKey) {
  const chat = parseSession(sessionKey);
  if (!chat) return [];
  if (chat.kind === 'direct') return [personFor(config, chat.channel, chat.id)].filter(Boolean);
  const account = `${chat.channel}:${chat.id}`.toLowerCase();
  return config.groups.find((g) => [`hush:${g.id}`, g.id].some((a) => a.toLowerCase() === account))?.members ?? [];
}
