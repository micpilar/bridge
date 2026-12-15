/**
 * Socket.IO does not validate acknowledgement slots. A client can place any
 * value there, so every handler must normalize it before invoking it. Keeping
 * this in one place prevents a non-function ack from escaping a catch block
 * and taking down the process.
 */
export function asAck<T>(callback: unknown): ((result: T) => void) | undefined {
  return typeof callback === 'function' ? (callback as (result: T) => void) : undefined;
}

/** Invoke a client acknowledgement only when the runtime value is callable. */
export function replyAck<T>(callback: unknown, result: T): void {
  asAck<T>(callback)?.(result);
}

type Logger = (event: string, error: unknown) => void;

export function safeNoAck(event: string, action: () => void, log: Logger = console.error): void {
  try {
    action();
  } catch (error) {
    log(event, error);
  }
}

export function safeAck<T>(
  event: string,
  callback: unknown,
  fallback: T,
  action: () => T,
  log: Logger = console.error
): void {
  const ack = asAck<T>(callback);
  try {
    const result = action();
    ack?.(result);
  } catch (error) {
    log(event, error);
    try {
      ack?.(fallback);
    } catch (ackError) {
      // A callback supplied by the client can itself throw. Log it but never
      // let it escape the socket handler.
      log(`${event}:ack`, ackError);
    }
  }
}
