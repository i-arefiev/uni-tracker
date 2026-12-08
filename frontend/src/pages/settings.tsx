import { AlertTriangle, Bell, Send } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import {
  useNotificationSettings,
  useSendTestNotification,
  useUpdateNotificationSettings,
} from '@/api/hooks';
import type { NotificationSettings } from '@/api/types';
import { PageHeader } from '@/components/layout/app-layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, Input, Select } from '@/components/ui/input';
import { ErrorMessage, PageLoader } from '@/components/ui/misc';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';

const REMINDER_OPTIONS = [30, 14, 7, 3, 1];

const browserTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

export default function SettingsPage() {
  const settings = useNotificationSettings();
  return (
    <div className="max-w-3xl">
      <PageHeader
        title="Settings"
        description="Configure how UniTracker keeps you on top of deadlines."
      />
      <ErrorMessage error={settings.error} />
      {settings.isLoading ? (
        <PageLoader />
      ) : (
        settings.data && (
          // Re-mount the form when the server state changes so it starts from fresh values.
          <TelegramCard key={settings.data.updatedAt ?? 'new'} settings={settings.data} />
        )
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

  const [enabled, setEnabled] = useState(settings.telegramEnabled);
  const [token, setToken] = useState('');
  const [removeToken, setRemoveToken] = useState(false);
  const [chatId, setChatId] = useState(settings.telegramChatId ?? '');
  const [days, setDays] = useState<number[]>(settings.reminderDays);
  const [timezone, setTimezone] = useState(
    settings.updatedAt ? settings.timezone : browserTimeZone(),
  );

  const hasSavedToken = settings.hasBotToken && !removeToken;
  const willHaveToken = token.trim() !== '' || (hasSavedToken && !settings.botTokenNeedsReentry);
  const canTest = willHaveToken && chatId.trim() !== '';

  const toggleDay = (d: number) =>
    setDays((current) => (current.includes(d) ? current.filter((x) => x !== d) : [...current, d]));

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (enabled && days.length === 0) {
      toast('Pick at least one reminder interval.', 'error');
      return;
    }
    save.mutate(
      {
        telegramEnabled: enabled,
        telegramBotToken: token.trim() ? token.trim() : removeToken ? null : undefined,
        telegramChatId: chatId.trim() || null,
        reminderDays: days,
        timezone,
      },
      {
        onSuccess: () => toast('Notification settings saved'),
        onError: (err) => toast(err.message, 'error'),
      },
    );
  };

  const onTest = () =>
    sendTest.mutate(
      {
        telegramBotToken: token.trim() || undefined,
        telegramChatId: chatId.trim() || undefined,
      },
      {
        onSuccess: () => toast('Test message sent — check Telegram!'),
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
            {enabled ? 'On' : 'Off'}
          </label>
          <Switch
            id="tg-enabled"
            checked={enabled}
            onChange={setEnabled}
            label="Enable Telegram notifications"
          />
        </div>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-5">
          <p className="text-sm text-zinc-600">
            Get a Telegram message before each application deadline. Reminders go out once a day
            from <strong>{String(settings.notifyHour).padStart(2, '0')}:00</strong> in your timezone
            and skip offers, rejections and archived universities.
          </p>

          <ol className="space-y-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-4 py-3 text-sm text-zinc-700">
            <li>
              <span className="font-medium">1.</span> In Telegram, open <Code>@BotFather</Code>,
              send <Code>/newbot</Code> and copy the bot token it gives you.
            </li>
            <li>
              <span className="font-medium">2.</span> Open <Code>@userinfobot</Code> to see your
              Chat ID (a number).
            </li>
            <li>
              <span className="font-medium">3.</span> Open your new bot and press{' '}
              <strong>Start</strong> so it can message you, then send a test message below.
            </li>
          </ol>

          {settings.botTokenNeedsReentry && (
            <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              The saved bot token can no longer be read (the server&apos;s encryption key changed).
              Please enter it again.
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Bot token"
              htmlFor="tg-token"
              hint={
                hasSavedToken && settings.telegramBotTokenMasked
                  ? 'Saved — leave blank to keep the current token.'
                  : 'Looks like 123456789:AAH…'
              }
            >
              <Input
                id="tg-token"
                type="password"
                autoComplete="off"
                spellCheck={false}
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder={
                  hasSavedToken && settings.telegramBotTokenMasked
                    ? settings.telegramBotTokenMasked
                    : 'Paste your bot token'
                }
              />
              {settings.hasBotToken && !token && (
                <button
                  type="button"
                  onClick={() => setRemoveToken((r) => !r)}
                  className="text-xs text-zinc-500 underline-offset-2 hover:text-rose-600 hover:underline"
                >
                  {removeToken ? 'Keep saved token' : 'Remove saved token'}
                </button>
              )}
            </Field>
            <Field label="Chat ID" htmlFor="tg-chat" hint="Your numeric Telegram user ID.">
              <Input
                id="tg-chat"
                inputMode="numeric"
                autoComplete="off"
                value={chatId}
                onChange={(e) => setChatId(e.target.value)}
                placeholder="123456789"
              />
            </Field>
          </div>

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

          <div className="flex flex-col-reverse gap-2 border-t border-zinc-100 pt-4 sm:flex-row sm:justify-between">
            <Button
              variant="secondary"
              onClick={onTest}
              loading={sendTest.isPending}
              disabled={!canTest}
            >
              <Send className="h-4 w-4" /> Send test message
            </Button>
            <Button type="submit" loading={save.isPending}>
              Save settings
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function Code({ children }: { children: React.ReactNode }) {
  return (
    <code className="rounded bg-white px-1 py-0.5 font-mono text-[12px] ring-1 ring-zinc-200">
      {children}
    </code>
  );
}
