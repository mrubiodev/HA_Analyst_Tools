import changelog from '../../CHANGELOG.md?raw'

// Split using headings, not multiline end-of-line anchors.
const sections = changelog.split(/^## /m).slice(1)
export const releases = sections.map(section => {
  const [heading, ...lines] = section.split('\n')
  const [version, date] = heading.split(' — ')
  return {version,date,items:lines.filter(line => line.startsWith('- ')).map(line => line.slice(2))}
})
export const appVersion = releases[0].version
