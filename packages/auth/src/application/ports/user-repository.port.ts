import type { User } from '../../domain/entities.ts'

export interface UserRepository {
  findById(id: string): Promise<User | null>
  /** O e-mail recebido é normalizado antes da busca. */
  findByEmail(email: string): Promise<User | null>
  create(user: User): Promise<void>
  update(
    id: string,
    patch: Partial<
      Pick<
        User,
        'name' | 'passwordHash' | 'emailVerifiedAt' | 'passwordChangedAt'
      >
    >,
  ): Promise<void>
}
