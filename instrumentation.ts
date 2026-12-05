/**
 * Next.js runs this once when the server starts.
 *
 * The watchdog that keeps long research runs honest lives here, so it runs
 * whether or not anyone has the dashboard open.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  try {
    const { startWatchdog } = await import("./lib/mono/watchdog");
    startWatchdog();
  } catch (error) {
    // A watchdog that cannot start is not a reason to refuse to serve the
    // dashboard.
    console.error("[mono] the research-run watchdog did not start:", error);
  }
}
