/**
 * Tests for the single-flight helper: concurrent callers share one run and a
 * new run starts once the previous one settled, even after a failure.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { singleFlight } from '../../../src/core/network/single-flight';

describe('singleFlight', () => {
  it('shares one in-flight run between concurrent callers', async () => {
    let finish: (value: number) => void = () => undefined;
    const task = jest.fn(() => new Promise<number>((resolve) => (finish = resolve)));
    const run = singleFlight(task);
    const first = run();
    const second = run();
    finish(7);
    await expect(Promise.all([first, second])).resolves.toEqual([7, 7]);
    expect(task).toHaveBeenCalledTimes(1);
  });

  it('starts a new run after the previous one settled', async () => {
    const task = jest.fn(async () => 1);
    const run = singleFlight(task);
    await run();
    await run();
    expect(task).toHaveBeenCalledTimes(2);
  });

  it('starts a new run after a failure', async () => {
    const task = jest
      .fn<Promise<number>, []>()
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce(2);
    const run = singleFlight(task);
    await expect(run()).rejects.toThrow('boom');
    await expect(run()).resolves.toBe(2);
  });
});
