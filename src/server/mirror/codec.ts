/** Discord's hard limit for message content, in characters. */
export const DISCORD_CONTENT_LIMIT = 2000;

export interface MirrorRecord {
  seq: number;
  kind: string;
  entityId: string;
  tournamentId: string;
  summary: string;
  payload: unknown;
  createdAt: string;
}

export interface OutgoingMessage {
  content: string;
  /** Present when the envelope is too large to inline; sent as a .json attachment. */
  file?: { name: string; body: string };
}

/**
 * Builds a backup message. The layout is:
 *   a bold human summary, a line with kind/id/version, then a JSON block
 * containing the parseable envelope. Envelopes that would exceed the content
 * limit are attached as a .json file instead, with only the header inline.
 */
export function buildMirrorMessage(record: MirrorRecord): OutgoingMessage {
  const envelope = {
    schema: 1,
    kind: record.kind,
    entityId: record.entityId,
    tournamentId: record.tournamentId,
    v: record.seq,
    ts: record.createdAt,
    data: record.payload,
  };

  const json = JSON.stringify(envelope);
  // A backtick inside a JSON string could close the code fence early. \u0060 is a
  // valid JSON escape, so the block still parses after the replacement.
  const fenceSafeJson = json.replace(/`/g, '\\u0060');

  const header = `**${record.summary.slice(0, 200)}**\n\`${record.kind}\` · \`${record.entityId}\` · v${record.seq}`;
  const inline = `${header}\n\`\`\`json\n${fenceSafeJson}\n\`\`\``;

  if (inline.length <= DISCORD_CONTENT_LIMIT) return { content: inline };

  return {
    content: `${header}\nVeri ekte (${json.length} karakter).`,
    file: {
      name: `${record.kind}-${record.entityId}-v${record.seq}.json`,
      body: JSON.stringify(envelope, null, 2),
    },
  };
}
