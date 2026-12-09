import type { MirrorKind } from './outbox';
import type { OutgoingMessage } from './codec';

const DISCORD_API = 'https://discord.com/api/v10';
const MAX_ATTEMPTS = 5;
const MIN_INTERVAL_MS = 1100; // Discord allows about 5 messages per 5 s per channel; stay well under it.

export type ChannelKey = 'tournaments' | 'players' | 'rounds' | 'results' | 'audit';

export interface MirrorConfig {
  token: string;
  channels: Record<ChannelKey, string>;
}

const CHANNEL_ENV: Record<ChannelKey, string> = {
  tournaments: 'DISCORD_CHANNEL_TOURNAMENTS',
  players: 'DISCORD_CHANNEL_PLAYERS',
  rounds: 'DISCORD_CHANNEL_ROUNDS',
  results: 'DISCORD_CHANNEL_RESULTS',
  audit: 'DISCORD_CHANNEL_AUDIT',
};

export function channelKeyForKind(kind: MirrorKind): ChannelKey {
  switch (kind) {
    case 'tournament':
      return 'tournaments';
    case 'players':
      return 'players';
    case 'round':
      return 'rounds';
    case 'games':
      return 'results';
    case 'result_audit':
    case 'pairing_invalidation':
      return 'audit';
  }
}

type EnvSource = Record<string, string | undefined>;

export function missingMirrorEnv(env: EnvSource = process.env): string[] {
  const missing: string[] = [];
  if (!env.DISCORD_BOT_TOKEN?.trim()) missing.push('DISCORD_BOT_TOKEN');
  for (const variable of Object.values(CHANNEL_ENV)) {
    if (!env[variable]?.trim()) missing.push(variable);
  }
  return missing;
}

export function loadMirrorConfig(env: EnvSource = process.env): MirrorConfig | null {
  if (missingMirrorEnv(env).length > 0) return null;
  const channels = {} as Record<ChannelKey, string>;
  for (const key of Object.keys(CHANNEL_ENV) as ChannelKey[]) {
    channels[key] = env[CHANNEL_ENV[key]]!.trim();
  }
  return { token: env.DISCORD_BOT_TOKEN!.trim(), channels };
}

export class DiscordApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = 'DiscordApiError';
  }
}

/**
 * Transient failures (network, 5xx, auth or permission problems caused by
 * misconfiguration) stay queued so nothing is lost. Only 400/413 are treated as
 * permanent, since resending the same payload cannot succeed.
 */
export function isRetryableError(error: unknown): boolean {
  return error instanceof DiscordApiError ? error.retryable : true;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const backoffMs = (attempt: number) => Math.min(30_000, 1000 * 2 ** attempt);

function buildForm(message: OutgoingMessage): FormData {
  const form = new FormData();
  const payload: Record<string, unknown> = {
    content: message.content,
    allowed_mentions: { parse: [] }, // player names must never ping anyone
  };
  if (message.file) {
    payload.attachments = [{ id: 0, filename: message.file.name }];
    form.append('files[0]', new Blob([message.file.body], { type: 'application/json' }), message.file.name);
  }
  form.append('payload_json', JSON.stringify(payload));
  return form;
}

export class DiscordMirrorClient {
  private lastSentAt = 0;

  constructor(private readonly config: MirrorConfig) {}

  async send(kind: MirrorKind, message: OutgoingMessage): Promise<void> {
    const channelId = this.config.channels[channelKeyForKind(kind)];

    const waitMs = this.lastSentAt + MIN_INTERVAL_MS - Date.now();
    if (waitMs > 0) await sleep(waitMs);

    let lastStatus = 0;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      let response: Response;
      try {
        response = await fetch(`${DISCORD_API}/channels/${channelId}/messages`, {
          method: 'POST',
          headers: { Authorization: `Bot ${this.config.token}` },
          body: buildForm(message),
        });
      } catch {
        lastStatus = 0;
        await sleep(backoffMs(attempt));
        continue;
      }

      this.lastSentAt = Date.now();
      if (response.ok) return;
      lastStatus = response.status;

      if (response.status === 429) {
        const body = (await response.json().catch(() => ({}))) as { retry_after?: number };
        await sleep(Math.ceil((body.retry_after ?? 1) * 1000) + 250);
        continue;
      }
      if (response.status >= 500) {
        await sleep(backoffMs(attempt));
        continue;
      }

      const detail = (await response.text().catch(() => '')).slice(0, 300);
      throw new DiscordApiError(
        `Discord API ${response.status}: ${detail}`,
        response.status,
        response.status !== 400 && response.status !== 413,
      );
    }

    throw new DiscordApiError(
      `Discord API gave up after ${MAX_ATTEMPTS} attempts (last status ${lastStatus})`,
      lastStatus,
      true,
    );
  }
}
