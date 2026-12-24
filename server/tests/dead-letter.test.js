import { afterEach, describe, expect, it, jest } from '@jest/globals';

const queue = { add: jest.fn().mockResolvedValue({ id: 'dead_job-123' }) };
jest.unstable_mockModule('../src/jobs/monitor.queue.js', () => ({
  getDeadLetterQueue: () => queue,
  MONITOR_QUEUE_NAME: 'pulsewatch-monitor-checks',
  monitorQueueName: (region = 'global') => `pulsewatch-monitor-checks-${region}`
}));
const { archiveTerminalFailure, redactFailureMessage } =
  await import('../src/services/dead-letter.service.js');

afterEach(() => queue.add.mockClear());

describe('terminal job dead-letter handling', () => {
  it('does not archive a job while retry attempts remain', async () => {
    const archived = await archiveTerminalFailure(
      { id: 'job-1', opts: { attempts: 3 }, attemptsMade: 2, data: { monitorId: 'monitor-1' } },
      new Error('temporary')
    );
    expect(archived).toBe(false);
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('archives the final failure with a safe, bounded payload', async () => {
    const archived = await archiveTerminalFailure(
      {
        id: 'job-123',
        opts: { attempts: 2 },
        attemptsMade: 2,
        data: { monitorId: 'monitor-1', scheduledAt: '2026-12-24T00:00:00.000Z' }
      },
      Object.assign(new Error('Request https://host.example/path?token=secret failed'), {
        code: 'ECONNRESET'
      })
    );
    expect(archived).toBe(true);
    expect(queue.add).toHaveBeenCalledWith(
      'terminal-failure',
      expect.objectContaining({
        monitorId: 'monitor-1',
        attemptsMade: 2,
        failure: expect.objectContaining({ code: 'ECONNRESET' })
      }),
      expect.objectContaining({ jobId: 'dead_job-123' })
    );
    expect(JSON.stringify(queue.add.mock.calls[0])).not.toContain('token=secret');
  });

  it('redacts URLs and token-like key/value pairs from error messages', () => {
    const result = redactFailureMessage(
      'failed https://user:pass@example.com/path?api_key=abc token=very-secret'
    );
    expect(result).not.toContain('pass');
    expect(result).not.toContain('api_key=abc');
    expect(result).not.toContain('very-secret');
  });
});
