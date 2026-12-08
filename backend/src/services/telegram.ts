/**
 * Minimal Telegram Bot API client (sendMessage only), built on native fetch.
 * It never throws: every outcome is returned as a TelegramResult so callers (the
 * scheduler, the test endpoint) can't crash the server on a bad token or network.
 */

export type TelegramErrorCode =
  | 'INVALID_TOKEN'
  | 'CHAT_NOT_FOUND'
  | 'BOT_BLOCKED'
  | 'RATE_LIMITED'
  | 'TIMEOUT'
  | 'NETWORK'
  | 'UNKNOWN';

export type TelegramResult =
  { ok: true } | { ok: false; code: TelegramErrorCode; description: string; retryAfter?: number };

export interface TelegramSender {
  sendMessage(botToken: string, chatId: string, html: string): Promise<TelegramResult>;
}

/** Error codes that will not go away by retrying — stop messaging this user for now. */
export const PERMANENT_TELEGRAM_ERRORS: ReadonlySet<TelegramErrorCode> = new Set([
  'INVALID_TOKEN',
  'CHAT_NOT_FOUND',
  'BOT_BLOCKED',
]);

/** Bot tokens look like `123456789:AA…`; validated before being placed in a URL path. */
export const BOT_TOKEN_RE = /^\d{5,15}:[A-Za-z0-9_-]{30,64}$/;
/** Numeric chat id (negative for groups) or a public @channel username. */
export const CHAT_ID_RE = /^(-?\d{1,20}|@[A-Za-z][A-Za-z0-9_]{4,31})$/;

export const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export class TelegramClient implements TelegramSender {
  constructor(
    private readonly baseUrl = 'https://api.telegram.org',
    private readonly timeoutMs = 10_000,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async sendMessage(botToken: string, chatId: string, html: string): Promise<TelegramResult> {
    if (!BOT_TOKEN_RE.test(botToken)) {
      return { ok: false, code: 'INVALID_TOKEN', description: 'The bot token format is invalid' };
    }

    let response: Response;
    try {
      response = await this.fetchImpl(
        `${this.baseUrl.replace(/\/$/, '')}/bot${botToken}/sendMessage`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text: html,
            parse_mode: 'HTML',
            link_preview_options: { is_disabled: true },
          }),
          signal: AbortSignal.timeout(this.timeoutMs),
        },
      );
    } catch (err) {
      const timedOut =
        err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
      return timedOut
        ? { ok: false, code: 'TIMEOUT', description: 'Telegram did not respond in time' }
        : { ok: false, code: 'NETWORK', description: 'Could not reach the Telegram API' };
    }

    let body: { ok?: boolean; description?: string; parameters?: { retry_after?: number } } = {};
    try {
      body = (await response.json()) as typeof body;
    } catch {
      // Non-JSON response (proxy error page etc.) — handled below by status code.
    }
    if (response.ok && body.ok) return { ok: true };

    const description = body.description ?? `HTTP ${response.status}`;
    return {
      ok: false,
      code: classify(response.status, description),
      description,
      retryAfter: body.parameters?.retry_after,
    };
  }
}

function classify(status: number, description: string): TelegramErrorCode {
  const d = description.toLowerCase();
  if (status === 401 || status === 404) return 'INVALID_TOKEN';
  if (status === 429) return 'RATE_LIMITED';
  if (status === 403) return 'BOT_BLOCKED';
  if (d.includes('chat not found') || d.includes('chat_id is empty')) return 'CHAT_NOT_FOUND';
  return 'UNKNOWN';
}

/** Human-friendly explanation shown in the UI for each error code. */
export function describeTelegramError(result: Extract<TelegramResult, { ok: false }>): string {
  switch (result.code) {
    case 'INVALID_TOKEN':
      return 'Telegram rejected the bot token. Copy it again from @BotFather.';
    case 'CHAT_NOT_FOUND':
      return 'Chat not found. Check the chat ID and send /start to your bot first.';
    case 'BOT_BLOCKED':
      return "The bot can't message this chat. Open your bot in Telegram, press Start (or unblock it), then retry.";
    case 'RATE_LIMITED':
      return `Telegram rate limit reached. Try again in ${result.retryAfter ?? 'a few'} seconds.`;
    case 'TIMEOUT':
      return 'Telegram did not respond in time. Try again later.';
    case 'NETWORK':
      return 'The server could not reach api.telegram.org. Check its internet connection.';
    default:
      return `Telegram error: ${result.description}`;
  }
}
