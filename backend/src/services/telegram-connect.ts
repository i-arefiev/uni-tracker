import { randomBytes } from 'node:crypto';
import type { TelegramUpdate } from './telegram.js';

const TTL_MS = 15 * 60_000;

interface PendingConnection {
  code: string;
  /** When "Connect" was clicked (ms); only messages after this are considered. */
  startedAt: number;
  botToken: string;
  botUsername: string;
  expiresAt: number;
}

/**
 * One-time codes for the "connect your bot" flow. The user opens
 * `t.me/<bot>?start=<code>` and presses Start; Telegram then delivers the message
 * `/start <code>` to the bot, which identifies exactly this user's chat — no need
 * to look up a numeric chat ID.
 *
 * Kept in memory: codes are short-lived, and losing them on restart only means
 * clicking "Connect" again.
 */
export class TelegramConnectStore {
  private readonly pending = new Map<string, PendingConnection>();

  start(userId: string, botToken: string, botUsername: string, now = Date.now()) {
    this.sweep(now);
    const entry: PendingConnection = {
      code: randomBytes(12).toString('base64url'),
      startedAt: now,
      botToken,
      botUsername,
      expiresAt: now + TTL_MS,
    };
    this.pending.set(userId, entry);
    return entry;
  }

  get(userId: string, now = Date.now()): PendingConnection | null {
    const entry = this.pending.get(userId);
    if (!entry) return null;
    if (entry.expiresAt <= now) {
      this.pending.delete(userId);
      return null;
    }
    return entry;
  }

  finish(userId: string) {
    this.pending.delete(userId);
  }

  private sweep(now: number) {
    for (const [userId, entry] of this.pending) {
      if (entry.expiresAt <= now) this.pending.delete(userId);
    }
  }
}

/**
 * Finds the user's chat among the bot's recent messages.
 *  1. Preferred: the private chat that sent `/start <code>` (the deep link).
 *  2. Fallback: the newest private message of any kind sent after "Connect" was
 *     clicked — so simply texting the bot works too. The bot is the user's own,
 *     freshly created one, so in practice only they message it.
 */
export function findStartChat(updates: TelegramUpdate[], code: string, startedAtMs = 0) {
  const privateMessages = updates
    .map((u) => u.message)
    .filter((m): m is NonNullable<TelegramUpdate['message']> => m?.chat.type === 'private');

  const startPayload = (m: { text?: string }) => {
    const [command, payload] = (m.text ?? '').trim().split(/\s+/);
    return command?.split('@')[0] === '/start' ? (payload ?? '') : null;
  };
  const withCode = privateMessages.findLast((m) => startPayload(m) === code);
  const recent = privateMessages.findLast((m) => {
    const payload = startPayload(m);
    // A deep link carrying someone else's code belongs to another connection.
    if (payload) return false;
    return m.date * 1000 >= startedAtMs - 5_000;
  });
  const message = withCode ?? recent;
  if (!message) return null;

  const { chat } = message;
  const name =
    [chat.first_name, chat.last_name].filter(Boolean).join(' ') || chat.username || 'you';
  return { chatId: String(chat.id), name, username: chat.username ?? null };
}
