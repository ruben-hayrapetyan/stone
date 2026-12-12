import { flowList, yamlScalar } from '@shared/frontmatter'

/**
 * A Notion page's property, a `Name: value` line under its title, as a frontmatter line; none when it is empty.
 * A value YAML would misread is quoted as the properties panel quotes it: a value starting with `@` broke the
 * frontmatter, and one in double quotes lost its quotes and read its backslashes as escapes. The tags are a list,
 * each tag whole and its spaces dashes, as an Evernote tag's are: written as a string, `Big idea, Work` was the
 * three tags Big, idea and Work (decision 345).
 */
export function notionProperty(name: string, value: string): string | null {
  const key = name.trim().toLowerCase().replace(/\s+/g, '-')
  const text = value.trim()
  if (!text) return null
  if (key === 'tags') return `tags: ${flowList(text.split(',').map((tag) => tag.trim().replace(/\s+/g, '-')))}`
  return `${key}: ${yamlScalar(text)}`
}
