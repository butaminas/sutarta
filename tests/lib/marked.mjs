// A message as Paseo sends it into a session: the text, and behind it a marker that says who sent it and how long it is.
export const marked = (text, kind = 'agent-message') => `${text}\n\n<paseo-message kind="${kind}" message-id="0b1c"${kind === 'user-message' ? '' : ' source-agent-id="7f2e" source-agent-title="Lead &amp; co"'} length="${text.length}"/>`;
