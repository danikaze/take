/** A listener for one event of an {@link Emitter}. */
export type Listener<T> = (payload: T) => void;

/** Stops the listener {@link Emitter.on} registered. */
export type Unsubscribe = () => void;

/**
 * A minimal typed in-process event emitter: one listener set per event name,
 * payloads typed by the `Events` map. Deliberately not Node's `EventEmitter`
 * (untyped, `error`-event semantics, and `once`/`prepend` surface nothing
 * here needs). Environment-agnostic, so main's stateful layers (the job
 * manager, the binary resolver) share it from here.
 *
 * @typeParam Events - Event name → payload type.
 */
export type Emitter<Events extends Record<string, unknown>> = {
  /**
   * Registers a listener.
   *
   * @param name - The event to listen for.
   * @param listener - Called with the payload of every emission.
   * @returns A function that removes the listener.
   */
  on<K extends keyof Events>(
    name: K,
    listener: Listener<Events[K]>
  ): Unsubscribe;
  /**
   * Calls every listener of `name`, in registration order.
   *
   * @param name - The event to emit.
   * @param payload - Passed to each listener.
   */
  emit<K extends keyof Events>(name: K, payload: Events[K]): void;
};

/**
 * Creates an {@link Emitter}.
 *
 * @typeParam Events - Event name → payload type.
 * @returns A new, listener-less emitter.
 * @example
 * ```ts
 * const emitter = createEmitter<{ changed: Job; removed: string }>();
 * const stop = emitter.on('changed', (job) => console.log(job.id));
 * emitter.emit('changed', job);
 * stop();
 * ```
 */
export function createEmitter<
  Events extends Record<string, unknown>,
>(): Emitter<Events> {
  const listeners = new Map<keyof Events, Set<Listener<unknown>>>();

  return {
    on(name, listener) {
      const set = listeners.get(name) ?? new Set();
      listeners.set(name, set);
      set.add(listener as Listener<unknown>);
      return () => {
        set.delete(listener as Listener<unknown>);
      };
    },
    emit(name, payload) {
      // Copy: a listener may unsubscribe itself (or others) mid-emission.
      for (const listener of [...(listeners.get(name) ?? [])]) {
        listener(payload);
      }
    },
  };
}
