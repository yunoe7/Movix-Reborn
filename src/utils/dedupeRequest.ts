type SharedRequest<T> = {
  controller: AbortController;
  promise: Promise<T>;
  waiters: number;
  settled: boolean;
};

const requests = new Map<string, SharedRequest<unknown>>();

const createAbortError = (): Error => {
  if (typeof DOMException === 'function') {
    return new DOMException('Request aborted', 'AbortError');
  }
  const error = new Error('Request aborted');
  error.name = 'AbortError';
  return error;
};

/**
 * Attend la promesse partagée sans propager l'annulation d'un seul appelant
 * aux autres. Le signal de l'appelant ne fait que le retirer du groupe ; le
 * contrôleur sous-jacent n'est annulé que lorsque plus personne n'attend.
 */
const waitForCaller = <T,>(
  promise: Promise<T>,
  signal: AbortSignal | undefined,
  onCallerAbort: () => void,
): Promise<T> => {
  if (!signal) return promise;
  if (signal.aborted) {
    onCallerAbort();
    return Promise.reject(createAbortError());
  }

  return new Promise<T>((resolve, reject) => {
    const handleAbort = () => {
      signal.removeEventListener('abort', handleAbort);
      onCallerAbort();
      reject(createAbortError());
    };
    const clear = () => signal.removeEventListener('abort', handleAbort);

    signal.addEventListener('abort', handleAbort, { once: true });
    promise.then(
      (value) => { clear(); resolve(value); },
      (error) => { clear(); reject(error); },
    );
  });
};

/**
 * Mutualise une requête en vol pour une même clé. Les appelants reçoivent
 * exactement le même résultat ; une annulation individuelle ne touche pas
 * les autres appelants.
 */
export const dedupeRequest = <T,>(
  key: string,
  signal: AbortSignal | undefined,
  run: (requestSignal: AbortSignal) => Promise<T>,
): Promise<T> => {
  const existing = requests.get(key) as SharedRequest<T> | undefined;
  if (existing) {
    existing.waiters += 1;
    return waitForCaller(existing.promise, signal, () => {
      existing.waiters -= 1;
      if (existing.waiters <= 0 && !existing.settled) {
        if (requests.get(key) === existing) requests.delete(key);
        existing.controller.abort();
      }
    });
  }

  const controller = new AbortController();
  const entry: SharedRequest<T> = {
    controller,
    promise: Promise.resolve(undefined) as unknown as Promise<T>,
    waiters: 1,
    settled: false,
  };

  const promise = (async () => run(controller.signal))()
    .then((value) => {
      entry.settled = true;
      return value;
    })
    .catch((error) => {
      entry.settled = true;
      throw error;
    })
    .finally(() => {
      if (requests.get(key) === entry) requests.delete(key);
    });
  entry.promise = promise;
  requests.set(key, entry);

  return waitForCaller(promise, signal, () => {
    entry.waiters -= 1;
    if (entry.waiters <= 0 && !entry.settled) {
      if (requests.get(key) === entry) requests.delete(key);
      controller.abort();
    }
  });
};
