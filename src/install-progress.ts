import { readBuild, sameBuild, type Build } from './build.ts'

export interface InstallProgress {
  done: number
  total: number
  percent: number
}

/** Counts belong to one installer. A complete count alone never establishes readiness. */
export function readInstallProgress(
  value: unknown,
  target: Build,
  previous?: InstallProgress,
): InstallProgress | undefined {
  if (!sameBuild(readBuild(value), target)) return
  const { done, total } = value as Partial<InstallProgress>
  if (typeof total !== 'number' || !Number.isSafeInteger(total) || total <= 0) return
  if (typeof done !== 'number' || !Number.isSafeInteger(done) || done < 0 || done > total) return
  if (previous && (total !== previous.total || done <= previous.done)) return
  return { done, total, percent: done === total ? 100 : Math.min(99, Math.floor((done * 100) / total)) }
}
