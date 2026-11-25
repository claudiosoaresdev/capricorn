import bcrypt from 'bcryptjs'

import type { PasswordHasher } from '../../application/ports/password-hasher.port.ts'
import { BCRYPT_COST } from '../../domain/policies.ts'

export class BcryptPasswordHasher implements PasswordHasher {
  hash(plain: string): Promise<string> {
    return bcrypt.hash(plain, BCRYPT_COST)
  }

  verify(plain: string, hash: string): Promise<boolean> {
    return bcrypt.compare(plain, hash)
  }
}
