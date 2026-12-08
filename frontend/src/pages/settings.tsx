import { AlertTriangle, Bell, CheckCircle2, ExternalLink, Loader2, Send } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  useCheckTelegramConnect,
  useNotificationSettings,
  useProfile,
  useSendTestNotification,
  useStartTelegramConnect,
  useUpdateNotificationSettings,
  type TelegramConnectStart,
} from '@/api/hooks';
import type { NotificationSettings } from '@/api/types';
import { useLocation } from 'react-router-dom';
import { PageHeader } from '@/components/layout/app-layout';
import { AcademicProfileCard, TestScoresCard } from '@/components/profile-settings';
import { SnippetsCard } from '@/components/snippets';
import { Button, buttonClasses } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, Input, Select } from '@/components/ui/input';
import { ErrorMessage, PageLoader } from '@/components/ui/misc';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';

const REMINDER_OPTIONS = [30, 14, 7, 3, 1];
const POLL_MS = 2000;

const browserTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

export default function SettingsPage() {
  const settings = useNotificationSettings();
  const profile = useProfile();
  const { hash } = useLocation();
  const ready = !settings.isLoading && !profile.isLoading;

  // Links such as /settings#profile scroll to their section once it has rendered.
  useEffect(() => {
    if (ready && hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [ready, hash]);

  return (
    <div className="max-w-3xl">
      <PageHeader
        title="Settings"
        description="Your academic profile and how UniTracker keeps you on top of deadlines."
      />
      <ErrorMessage error={settings.error ?? profile.error} />
      {!ready ? (
        <PageLoader />
      ) : (
        <div className="space-y-6">
          {profile.data && (
            <>
              <AcademicProfileCard
                key={`${profile.data.gpa}-${profile.data.gpaScale}-${profile.data.notes}`}
                profile={profile.data}
              />
              <TestScoresCard scores={profile.data.testScores} />
            </>
          )}
          <SnippetsCard />
          {settings.data && (
            // Re-mount when the server state changes so the form starts from fresh values.
            <TelegramCard key={settings.data.updatedAt ?? 'new'} settings={settings.data} />
          )}
        </div>
      )}
    </div>
  );
}

function TelegramCard({ settings }: { settings: NotificationSettings }) {
  const toast = useToast();
  const save = useUpdateNotificationSettings();
  const sendTest = useSendTestNotification();
  const timeZones = useMemo(() => {
    const zones = Intl.supportedValuesOf?.('timeZone') ?? [];
    return zones.includes('UTC') ? zones : ['UTC', ...zones];
  }, []);

  const connected =
    settings.hasBotToken && !settings.botTokenNeedsReentry && !!settings.telegramChatId;
  const [reconnecting, setReconnecting] = useState(false);
  const [enabled, setEnabled] = useState(settings.telegramEnabled);
  const [days, setDays] = useState<number[]>(settings.reminderDays);
  const [onStatusChange, setOnStatusChange] = useState(settings.notifyOnStatusChange);
  const [timezone, setTimezone] = useState(
    settings.updatedAt ? settings.timezone : browserTimeZone(),
  );

  const toggleDay = (d: number) =>
    setDays((current) => (current.includes(d) ? current.filter((x) => x !== d) : [...current, d]));

  const onSave = (e: FormEvent) => {
    e.preventDefault();
    if (enabled && days.length === 0) {
      toast('Pick at least one reminder interval.', 'error');
      return;
    }
    save.mutate(
      {
        telegramEnabled: enabled && connected,
        reminderDays: days,
        timezone,
        notifyOnStatusChange: onStatusChange,
      },
      {
        onSuccess: () => toast('Notification settings saved'),
        onError: (err) => toast(err.message, 'error'),
      },
    );
  };

  const onTest = () =>
    sendTest.mutate(
      {},
      {
        onSuccess: () => toast('Test message sent. Check Telegram!'),
        onError: (err) => toast(err.message, 'error'),
      },
    );

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <Bell className="h-4 w-4 text-zinc-500" />
          <CardTitle>Telegram notifications</CardTitle>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="tg-enabled" className="text-sm text-zinc-600">
            {enabled && connected ? 'On' : 'Off'}
          </label>
          <Switch
            id="tg-enabled"
            checked={enabled && connected}
            onChange={setEnabled}
            disabled={!connected}
            label="Enable Telegram notifications"
          />
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        <p className="text-sm text-zinc-600">
          Get a Telegram message before each application deadline. Reminders go out once a day from{' '}
          <strong>{String(settings.notifyHour).padStart(2, '0')}:00</strong> in your timezone, and
          skip offers, rejections and archived universities.
        </p>

        {settings.botTokenNeedsReentry && (
          <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            The saved bot token can no longer be read (the server&apos;s encryption key changed).
            Please connect your bot again.
          </div>
        )}

        {connected && !reconnecting ? (
          <div className="flex flex-col gap-3 rounded-lg border border-emerald-200 bg-emerald-50/60 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              <div className="text-sm">
                <div className="font-medium text-zinc-900">Connected to Telegram</div>
                <div className="text-zinc-600">
                  Chat {settings.telegramChatId} · bot{' '}
                  <span className="font-mono text-xs">{settings.telegramBotTokenMasked}</span>
                </div>
              </div>
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" onClick={onTest} loading={sendTest.isPending}>
                <Send className="h-3.5 w-3.5" /> Send test
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setReconnecting(true)}>
                Change bot
              </Button>
            </div>
          </div>
        ) : (
          <ConnectFlow
            hasSavedToken={settings.hasBotToken && !settings.botTokenNeedsReentry}
            onCancel={connected ? () => setReconnecting(false) : undefined}
          />
        )}

        <form onSubmit={onSave} className="space-y-5 border-t border-zinc-100 pt-5">
          <Field label="Remind me before a deadline">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Reminder intervals">
              {REMINDER_OPTIONS.map((d) => {
                const active = days.includes(d);
                return (
                  <label
                    key={d}
                    className={cn(
                      'flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-sm transition-colors',
                      active
                        ? 'border-zinc-900 bg-zinc-900 text-white'
                        : 'border-zinc-200 bg-white hover:bg-zinc-50',
                    )}
                  >
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={active}
                      onChange={() => toggleDay(d)}
                    />
                    {d === 1 ? '1 day' : `${d} days`}
                  </label>
                );
              })}
            </div>
          </Field>

          <label className="flex cursor-pointer items-start gap-3">
            <input
              type="checkbox"
              checked={onStatusChange}
              onChange={(e) => setOnStatusChange(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-zinc-900"
            />
            <span className="text-sm">
              <span className="font-medium text-zinc-900">
                Also notify me when a status changes
              </span>
              <span className="block text-zinc-500">
                For example, &ldquo;Applied → Interview&rdquo; when you move a card on the board.
              </span>
            </span>
          </label>

          <Field
            label="Timezone"
            htmlFor="tg-tz"
            hint="Used to count days and to pick the send time."
          >
            <Select
              id="tg-tz"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="sm:w-80"
            >
              {timeZones.map((tz) => (
                <option key={tz} value={tz}>
                  {tz.replaceAll('_', ' ')}
                </option>
              ))}
            </Select>
          </Field>

          <div className="flex justify-end">
            <Button type="submit" loading={save.isPending}>
              Save settings
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

/**
 * 1. Paste the bot token → 2. open the one-time t.me link and press Start.
 * The page polls until the server sees `/start <code>` and saves the chat.
 */
function ConnectFlow({
  hasSavedToken,
  onCancel,
}: {
  hasSavedToken: boolean;
  onCancel?: () => void;
}) {
  const toast = useToast();
  const startConnect = useStartTelegramConnect();
  const checkConnect = useCheckTelegramConnect();
  const [token, setToken] = useState('');
  const [pending, setPending] = useState<TelegramConnectStart | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [manual, setManual] = useState(false);

  // Poll while waiting for the user to message the bot (`mutate` is a stable reference).
  const check = checkConnect.mutate;
  useEffect(() => {
    if (!pending) return;
    let stopped = false;
    const timer = setInterval(() => {
      if (stopped) return;
      if (Date.parse(pending.expiresAt) < Date.now()) {
        setPending(null);
        setError('The link expired. Click "Connect" to get a new one.');
        return;
      }
      check(undefined, {
        onSuccess: (result) => {
          if (result.connected && !stopped) {
            stopped = true;
            setPending(null);
            toast(`Connected! Reminders will go to ${result.chatName} on Telegram.`);
          }
        },
        onError: (err) => {
          stopped = true;
          setPending(null);
          setError(err.message);
        },
      });
    }, POLL_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [pending, toast, check]);

  const onConnect = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    startConnect.mutate(
      { telegramBotToken: token.trim() || undefined },
      { onSuccess: setPending, onError: (err) => setError(err.message) },
    );
  };

  return (
    <div className="space-y-4">
      <ol className="space-y-4">
        <Step n={1} done={!!pending} title="Create a bot and paste its token">
          <p className="text-sm text-zinc-600">
            In Telegram, open <Code>@BotFather</Code>, send <Code>/newbot</Code>, pick a name, and
            copy the token it gives you.
          </p>
          <form onSubmit={onConnect} className="mt-2 flex flex-col gap-2 sm:flex-row">
            <Input
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder={hasSavedToken ? 'Leave empty to use the saved token' : '123456789:AAH…'}
              aria-label="Bot token"
              disabled={!!pending}
            />
            <Button
              type="submit"
              loading={startConnect.isPending}
              disabled={!!pending || (!token.trim() && !hasSavedToken)}
            >
              Connect
            </Button>
          </form>
        </Step>

        <Step n={2} done={false} active={!!pending} title="Say hi to your bot">
          {pending ? (
            <div className="space-y-3">
              <a
                href={pending.link}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(buttonClasses('default'), 'w-full sm:w-auto')}
              >
                Open @{pending.botUsername} in Telegram <ExternalLink className="h-4 w-4" />
              </a>
              <p className="flex items-center gap-2 text-sm text-zinc-600">
                <Loader2 className="h-4 w-4 animate-spin text-zinc-400" />
                Waiting… Press <strong>Start</strong> or send your bot any message. This page
                updates by itself.
              </p>
              <button
                type="button"
                onClick={() => setPending(null)}
                className="text-xs text-zinc-500 hover:text-zinc-900 hover:underline"
              >
                Cancel
              </button>
            </div>
          ) : (
            <p className="text-sm text-zinc-400">A link to your bot appears here after step 1.</p>
          )}
        </Step>
      </ol>

      {error && <ErrorMessage error={new Error(error)} />}

      <div className="flex items-center gap-4 text-xs">
        <button
          type="button"
          onClick={() => setManual((m) => !m)}
          className="text-zinc-500 hover:text-zinc-900 hover:underline"
        >
          {manual ? 'Hide manual setup' : 'Enter a chat ID manually instead'}
        </button>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="text-zinc-500 hover:text-zinc-900 hover:underline"
          >
            Keep current connection
          </button>
        )}
      </div>
      {manual && <ManualSetup token={token} hasSavedToken={hasSavedToken} />}
    </div>
  );
}

/** Fallback for groups/channels or bots with a webhook: token + chat ID by hand. */
function ManualSetup({ token, hasSavedToken }: { token: string; hasSavedToken: boolean }) {
  const toast = useToast();
  const save = useUpdateNotificationSettings();
  const sendTest = useSendTestNotification();
  const [chatId, setChatId] = useState('');
  const canSubmit = chatId.trim() !== '' && (token.trim() !== '' || hasSavedToken);

  const body = {
    telegramBotToken: token.trim() || undefined,
    telegramChatId: chatId.trim(),
  };

  return (
    <div className="space-y-3 rounded-lg border border-zinc-200 bg-zinc-50 p-4">
      <p className="text-xs text-zinc-600">
        Uses the bot token from step 1. Find a chat ID with <Code>@userinfobot</Code>, and press
        Start in your bot first. Group IDs start with a minus sign.
      </p>
      <Field label="Chat ID" htmlFor="tg-chat">
        <Input
          id="tg-chat"
          autoComplete="off"
          value={chatId}
          onChange={(e) => setChatId(e.target.value)}
          placeholder="123456789"
        />
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="secondary"
          disabled={!canSubmit}
          loading={sendTest.isPending}
          onClick={() =>
            sendTest.mutate(body, {
              onSuccess: () => toast('Test message sent. Check Telegram!'),
              onError: (err) => toast(err.message, 'error'),
            })
          }
        >
          <Send className="h-3.5 w-3.5" /> Send test
        </Button>
        <Button
          size="sm"
          disabled={!canSubmit}
          loading={save.isPending}
          onClick={() =>
            save.mutate(
              { ...body, telegramEnabled: true },
              {
                onSuccess: () => toast('Telegram connected'),
                onError: (err) => toast(err.message, 'error'),
              },
            )
          }
        >
          Save and enable
        </Button>
      </div>
    </div>
  );
}

function Step({
  n,
  title,
  done,
  active,
  children,
}: {
  n: number;
  title: string;
  done: boolean;
  active?: boolean;
  children: React.ReactNode;
}) {
  return (
    <li className="flex gap-3">
      <span
        className={cn(
          'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
          done
            ? 'bg-emerald-600 text-white'
            : active
              ? 'bg-zinc-900 text-white'
              : 'bg-zinc-100 text-zinc-500',
        )}
      >
        {done ? '✓' : n}
      </span>
      <div className="min-w-0 flex-1">
        <div className="mb-1 text-sm font-medium text-zinc-900">{title}</div>
        {children}
      </div>
    </li>
  );
}

function Code({ children }: { children: React.ReactNode }) {
  return (
    <code className="rounded bg-white px-1 py-0.5 font-mono text-[12px] ring-1 ring-zinc-200">
      {children}
    </code>
  );
}
