const READ_ONLY_TOOLS: readonly string[] = ['Read', 'Grep', 'Glob']

export interface PermissionSet {
  readonly allowedTools: readonly string[]
}

export function createPermissionSet(tools: readonly string[]): PermissionSet {
  const normalized = tools.map((tool) => tool.trim()).filter(Boolean)
  return { allowedTools: [...new Set(normalized)] }
}

export function isReadOnly(permissions: PermissionSet): boolean {
  return permissions.allowedTools.every((tool) =>
    READ_ONLY_TOOLS.includes(tool),
  )
}
