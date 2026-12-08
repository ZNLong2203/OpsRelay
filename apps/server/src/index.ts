import { config } from './config.js';
import { buildServer } from './server.js';

async function main(): Promise<void> {
  const { app, llm } = await buildServer(config);

  const shutdown = async () => {
    app.log.info('Shutting down OpsRelay server...');
    await app.close();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  await app.listen({
    port: config.PORT,
    host: config.HOST,
  });

  app.log.info(
    {
      port: config.PORT,
      llmProvider: llm.name,
      llmModel: llm.model,
      twilioConfigured: config.twilioConfigured,
    },
    'OpsRelay server listening',
  );
}

main().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
