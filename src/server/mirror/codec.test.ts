import { describe, expect, it } from 'vitest';
import { DISCORD_CONTENT_LIMIT, buildMirrorMessage, type MirrorRecord } from './codec';

const base = (overrides: Partial<MirrorRecord> = {}): MirrorRecord => ({
  seq: 7,
  kind: 'games',
  entityId: 'round-1',
  tournamentId: 't-1',
  summary: 'Tur 1 maçları · 2 masa',
  payload: { games: [{ boardNumber: 1, result: 1 }] },
  createdAt: '2026-12-09 10:00:00',
  ...overrides,
});

function extractEnvelope(content: string): unknown {
  const match = content.match(/```json\n([\s\S]*)\n```/);
  if (!match) throw new Error('no json block');
  return JSON.parse(match[1]!);
}

describe('buildMirrorMessage', () => {
  it('inlines small records as a parseable JSON block with no attachment', () => {
    const message = buildMirrorMessage(base());
    expect(message.file).toBeUndefined();
    expect(message.content.length).toBeLessThanOrEqual(DISCORD_CONTENT_LIMIT);
    const envelope = extractEnvelope(message.content) as { kind: string; v: number; data: unknown };
    expect(envelope.kind).toBe('games');
    expect(envelope.v).toBe(7);
    expect(envelope.data).toEqual({ games: [{ boardNumber: 1, result: 1 }] });
  });

  it('moves oversized records to an attachment and keeps the content under the limit', () => {
    const big = { rows: Array.from({ length: 400 }, (_, i) => ({ i, name: `Oyuncu ${i}` })) };
    const message = buildMirrorMessage(base({ payload: big }));
    expect(message.content.length).toBeLessThanOrEqual(DISCORD_CONTENT_LIMIT);
    expect(message.file).toBeDefined();
    expect(message.file!.name).toBe('games-round-1-v7.json');
    const parsed = JSON.parse(message.file!.body) as { data: typeof big };
    expect(parsed.data.rows).toHaveLength(400);
  });

  it('keeps the JSON block parseable when text contains backticks', () => {
    const message = buildMirrorMessage(base({ payload: { note: 'bir ``` blok ``` içinde' } }));
    const envelope = extractEnvelope(message.content) as { data: { note: string } };
    expect(envelope.data.note).toBe('bir ``` blok ``` içinde');
  });
});
