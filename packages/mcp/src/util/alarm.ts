/**
 * A Durable Object has one alarm, and every concern in it that wants to
 * run later shares it. So each asks for a time by `alarmBy`, which sets
 * the alarm for that time unless it is already set sooner, and the
 * earliest wanted wins: the handler runs every concern that is due and
 * asks again for what is left.
 *
 * Never a bare setAlarm, which would put off something set sooner. Above
 * all at the end of an alarm handler, whose awaits let requests in that
 * ask for their own: getAlarm is null in a running handler until one
 * does (developers.cloudflare.com/durable-objects/api/alarms), so their
 * time is kept when it is the earlier.
 */
export async function alarmBy(
  storage: DurableObjectStorage,
  at: number,
): Promise<void> {
  const set = await storage.getAlarm();
  if (set === null || set > at) {
    await storage.setAlarm(at);
  }
}
