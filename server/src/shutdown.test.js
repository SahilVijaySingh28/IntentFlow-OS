import { describe, expect, it, vi } from 'vitest'

const disconnectMock = vi.hoisted(() => vi.fn(async () => {}))
vi.mock('./config/database.js', () => ({ disconnectDatabase: disconnectMock }))

import { createShutdownHandler } from './shutdown.js'

describe('graceful shutdown', () => {
  it('prevents duplicate shutdown execution', async () => {
    const server = {
      listening: true,
      close: vi.fn((callback) => callback()),
    }

    const shutdown = createShutdownHandler({
      server,
      config: { shutdownTimeoutMs: 1000 },
    })

    await Promise.all([shutdown('SIGTERM'), shutdown('SIGTERM')])

    expect(server.close).toHaveBeenCalledTimes(1)
    expect(disconnectMock).toHaveBeenCalledTimes(1)
  })
})
