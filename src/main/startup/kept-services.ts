import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

/** Names of the services the user turned off here. Without it they would vanish from the list, as if deleted. */
export class KeptServices {
  constructor(private readonly path: string) {}

  async list(): Promise<string[]> {
    try {
      const data: unknown = JSON.parse(await readFile(this.path, 'utf8'))
      return Array.isArray(data) ? data.filter((v): v is string => typeof v === 'string') : []
    } catch {
      return []
    }
  }

  async set(name: string, disabled: boolean): Promise<void> {
    const names = new Set(await this.list())
    if (disabled) names.add(name)
    else names.delete(name)
    await mkdir(dirname(this.path), { recursive: true })
    await writeFile(this.path, JSON.stringify([...names]))
  }
}
