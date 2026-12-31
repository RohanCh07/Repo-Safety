/** Run cleanup once on SIGTERM / SIGINT, and don't hang forever if it stalls. */
export function onShutdown(cleanup: () => Promise<void>, timeoutMs = 25_000) {
  let stopping = false;
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, () => {
      if (stopping) return;
      stopping = true;
      setTimeout(() => process.exit(1), timeoutMs).unref();
      cleanup().then(
        () => process.exit(0),
        (err) => {
          console.error(err);
          process.exit(1);
        },
      );
    });
  }
}
