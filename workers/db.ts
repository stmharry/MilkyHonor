export type D1Connection = Pick<D1Database, 'prepare' | 'batch'>

export interface DatabaseEnv {
  DB: D1Database
  D1_READ_REPLICAS?: string
}

// Share this connection across one operation so later reads observe its writes.
export function database(env: DatabaseEnv): D1Connection {
  return env.D1_READ_REPLICAS === '1' ? env.DB.withSession('first-primary') : env.DB
}
