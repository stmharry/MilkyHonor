import { readFileSync, readdirSync } from 'node:fs'

const directory = new URL('../migrations/', import.meta.url)
export const migrations = readdirSync(directory)
  .filter((file) => file.endsWith('.sql'))
  .sort()
  .map((file) => readFileSync(new URL(file, directory), 'utf8'))

export async function migrateD1(db, scripts = migrations) {
  // D1 exec splits on newlines. Keep each trigger body with its CREATE statement.
  for (const sql of scripts) await db.exec(sql.replace(/^[ \t]*--.*$/gm, '').replace(/[\r\n]+/g, ' '))
}
