const MAX_PROCESS_READS = 6
let active = 0
const waiting = []

export async function runBoundedRead(operation) {
  if (active >= MAX_PROCESS_READS) await new Promise((resolve) => waiting.push(resolve))
  else active += 1
  try { return await operation() }
  finally {
    if (waiting.length) waiting.shift()()
    else active -= 1
  }
}
