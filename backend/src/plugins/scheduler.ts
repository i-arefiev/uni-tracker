import fp from 'fastify-plugin';
import cron from 'node-cron';

/**
 * Runs the Telegram deadline reminder job on a cron schedule inside the API
 * process. Disabled with NOTIFICATIONS_CRON_ENABLED=false (e.g. in tests or when
 * running several replicas and only one should schedule — duplicates are still
 * prevented by the NotificationLog unique constraint).
 */
export default fp(
  async (app) => {
    if (!app.config.NOTIFICATIONS_CRON_ENABLED) return;

    if (!cron.validate(app.config.NOTIFICATIONS_CRON)) {
      throw new Error(`Invalid NOTIFICATIONS_CRON expression: ${app.config.NOTIFICATIONS_CRON}`);
    }

    const run = async (reason: string) => {
      try {
        const summary = await app.runReminders();
        if (summary.sent || summary.failed)
          app.log.info({ ...summary, reason }, 'Reminder check finished');
      } catch (err) {
        app.log.error({ err }, 'Reminder check crashed');
      }
    };

    const task = cron.schedule(app.config.NOTIFICATIONS_CRON, () => run('schedule'), {
      name: 'telegram-deadline-reminders',
      noOverlap: true,
    });

    // Catch up shortly after startup instead of waiting for the next tick.
    const startup = setTimeout(() => void run('startup'), 30_000);
    startup.unref();

    app.addHook('onClose', async () => {
      clearTimeout(startup);
      await task.destroy();
    });
    app.log.info({ cron: app.config.NOTIFICATIONS_CRON }, 'Telegram reminder scheduler started');
  },
  { name: 'scheduler' },
);
