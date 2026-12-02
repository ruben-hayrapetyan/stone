/**
 * Running a block on another machine over SSH, as VS Code's Remote-SSH runs
 * a terminal there. The code travels on ssh's stdin; on the host a scratch
 * folder takes the file, the language's command runs in it, and the folder
 * goes again whatever the command did. Nothing is copied ahead and nothing
 * is left behind.
 */

const quote = (value: string): string => `'${value.replace(/'/g, `'\\''`)}'`

/** The shell script the host runs, with the language's command filled in for the scratch file. */
export function remoteScript(command: string, ext: string, name: string): string {
  const file = `"$d"/${quote(`${name}.${ext}`)}`
  const filled = command.replace(/\{file\}/g, file).replace(/\{dir\}/g, '"$d"').replace(/\{name\}/g, quote(name))
  // A subshell, so a command that calls `exit` still leaves the clean-up to run.
  return `d=$(mktemp -d) || exit 1; cat > ${file} && cd "$d" && (${filled}\n); s=$?; cd /; rm -rf "$d"; exit $s`
}

/** One word that names a host: user@host, an address, or a name from ~/.ssh/config. */
const HOST = /^[A-Za-z0-9_.@%+:[\]][A-Za-z0-9_.@%+:[\]-]*$/

/**
 * The arguments for ssh. BatchMode, because there is no terminal to type a
 * password into; a key or an agent has to be set up, as for any script.
 */
export function sshArgs(host: string, script: string): string[] {
  if (!HOST.test(host)) throw new Error(`“${host}” is not a host Stone can run code on. Use a name such as user@host.`)
  return ['-o', 'BatchMode=yes', '--', host, `sh -lc ${quote(script)}`]
}
