import { describe, expect, it } from 'vitest'
import { LoginLimiter, hashPassword, passwordProblem, verifyPassword } from './auth'

describe('password hashing', () => {
  it('never stores the plain password and verifies it', () => {
    const stored = hashPassword('Demo1234!')
    expect(stored).not.toContain('Demo1234!')
    expect(verifyPassword('Demo1234!', stored)).toBe(true)
    expect(verifyPassword('wrong-password', stored)).toBe(false)
  })

  it('produces a different hash for the same password', () => {
    expect(hashPassword('Demo1234!')).not.toBe(hashPassword('Demo1234!'))
  })
})

describe('password policy', () => {
  it('requires at least 10 characters', () => {
    expect(passwordProblem('short')).toMatch(/10/)
    expect(passwordProblem('Demo1234!x')).toBeNull()
  })
})

describe('LoginLimiter', () => {
  let now = 1_000_000
  const limiter = new LoginLimiter(3, 60_000, () => now)

  it('blocks after the configured number of failures', () => {
    limiter.fail('ip|admin')
    limiter.fail('ip|admin')
    limiter.fail('ip|admin')
    expect(limiter.blocked('ip|admin')).toBe(true)
    expect(limiter.blocked('other|admin')).toBe(false)
  })

  it('clears failures after a successful login', () => {
    limiter.reset('ip|admin')
    expect(limiter.blocked('ip|admin')).toBe(false)
  })

  it('unblocks when the window expires', () => {
    limiter.fail('ip|admin')
    limiter.fail('ip|admin')
    limiter.fail('ip|admin')
    now += 61_000
    expect(limiter.blocked('ip|admin')).toBe(false)
  })

  it('limita la cantidad de claves almacenadas', () => {
    const bounded = new LoginLimiter(5, 60_000, () => now, 2)
    bounded.fail('a')
    bounded.fail('b')
    bounded.fail('c')
    expect(bounded.size).toBeLessThanOrEqual(2)
    expect(bounded.blocked('a')).toBe(false)
  })

  it('limpia claves vencidas antes de expulsar las nuevas', () => {
    let clock = 1_000_000
    const bounded = new LoginLimiter(5, 1_000, () => clock, 1)
    bounded.fail('vieja')
    clock += 2_000
    bounded.fail('nueva')
    expect(bounded.size).toBe(1)
    expect(bounded.blocked('nueva')).toBe(false)
  })
})
