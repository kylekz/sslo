/**
 * Listening to a song takes a while, so several workers share them. `script` is the file they run, which has to answer
 * each message with one result.
 */
export const shareWork = async <Job, Result>(
  script: string,
  jobs: ReadonlyArray<Job>,
): Promise<ReadonlyArray<Result>> => {
  const results: Array<Result> = [];
  const waiting = [...jobs.entries()];
  const work = async (): Promise<void> => {
    const worker = new Worker(script);
    for (let next = waiting.shift(); next !== undefined; next = waiting.shift()) {
      const [place, job] = next;
      const { promise, resolve, reject } = Promise.withResolvers<Result>();
      worker.onmessage = ({ data }: MessageEvent<Result>) => resolve(data);
      worker.onerror = ({ message }) => reject(new Error(message));
      worker.postMessage(job);
      results[place] = await promise;
    }
    worker.terminate();
  };
  const workers = Math.min(jobs.length, Math.ceil(navigator.hardwareConcurrency / 2));
  await Promise.all(Array.from({ length: workers }, work));
  return results;
};
