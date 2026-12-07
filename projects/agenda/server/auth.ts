import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex')
  const hash = scryptSync(password, salt, 64).toString('hex')
  return `scrypt$${salt}$${hash}`
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export function csrfToken(sessionToken: string): string {
  return hashToken(`csrf:${sessionToken}`)
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, salt, hash] = stored.split('$')
  if (scheme !== 'scrypt' || !salt || !hash) return false
  const expected = Buffer.from(hash, 'hex')
  const actual = scryptSync(password, salt, expected.length)
  return timingSafeEqual(expected, actual)
}

export function passwordProblem(password: string): string | null {
  if (password.length < 10) return 'La contraseña debe tener al menos 10 caracteres'
  return null
}

/** Límite de intentos en memoria: se reinicia con el proceso, suficiente para la demo. */
export class LoginLimiter {
  private failures = new Map<string, number[]>()

  constructor(
    private readonly max = 5,
    private readonly windowMs = 15 * 60_000,
    private readonly now = () => Date.now(),
    private readonly maxKeys = 5000,
  ) {}

  get size(): number {
    return this.failures.size
  }

  private recent(key: string): number[] {
    const cutoff = this.now() - this.windowMs
    const list = (this.failures.get(key) ?? []).filter((at) => at > cutoff)
    if (list.length) this.failures.set(key, list)
    else this.failures.delete(key)
    return list
  }

  /** Elimina claves vencidas y, si hace falta, las más antiguas. */
  private prune(): void {
    const cutoff = this.now() - this.windowMs
    for (const [key, list] of this.failures) {
      if (!list.some((at) => at > cutoff)) this.failures.delete(key)
    }
    while (this.failures.size > this.maxKeys) {
      const oldest = this.failures.keys().next().value as string | undefined
      if (oldest === undefined) break
      this.failures.delete(oldest)
    }
  }

  blocked(key: string): boolean {
    return this.recent(key).length >= this.max
  }

  fail(key: string): void {
    this.failures.set(key, [...this.recent(key), this.now()])
    if (this.failures.size > this.maxKeys) this.prune()
  }

  reset(key: string): void {
    this.failures.delete(key)
  }
}
