/** Banco de teste do docker-compose.yml da raiz, usado quando `DATABASE_URL` não vem do ambiente. */
const LOCAL_TEST_DATABASE_URL =
  'postgresql://capricorn:capricorn@localhost:5433/capricorn_test'

/**
 * URL do banco dos testes de integração. Recusa qualquer banco cujo nome não termine em `_test`,
 * porque os specs esvaziam as tabelas.
 */
export function testDatabaseUrl(): string {
  const url = process.env.DATABASE_URL ?? LOCAL_TEST_DATABASE_URL
  const databaseName = new URL(url).pathname.slice(1)
  if (!databaseName.endsWith('_test')) {
    throw new Error(
      `Os testes de integração esvaziam as tabelas: DATABASE_URL precisa apontar para um banco *_test (recebido: "${databaseName}").`,
    )
  }
  return url
}
