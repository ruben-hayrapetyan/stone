// Loaded into stone-ctl with `node --require`. The moment stone-ctl says it started Stone, it sends itself the
// signal named in STONE_TEST_SIGNAL, as a launcher interrupted at that instant on a busy machine was
// (decision 134). A test runner can't time that gap from outside.
const signal = process.env.STONE_TEST_SIGNAL
const write = process.stderr.write.bind(process.stderr)

process.stderr.write = (chunk, ...rest) => {
  const written = write(chunk, ...rest)
  if (signal && String(chunk).includes('Started Stone (pid')) process.kill(process.pid, signal)
  return written
}
