import type { CSSProperties } from 'react'

type BootEntry = readonly [time: string, label: string, status: string]

const BOOT: readonly BootEntry[] = [
  ['0.000', 'boot', 'cold start'],
  ['0.142', 'mem check', 'ok'],
  ['0.388', 'link', 'no carrier'],
  ['0.517', 'session', 'locked'],
]

const LABEL_WIDTH = 13
const LINE_START_S = 0.3
const LINE_GAP_S = 0.45

export default function Offline() {
  return (
    <main className="screen">
      <div className="terminal">
        <div className="log" aria-hidden="true">
          {BOOT.map(([time, label, status], i) => {
            const prefix = `[${time.padStart(8)}] ${label} ${'.'.repeat(LABEL_WIDTH - label.length)} `
            return (
              <span
                key={label}
                style={{
                  '--n': prefix.length + status.length,
                  '--d': `${LINE_START_S + i * LINE_GAP_S}s`,
                } as CSSProperties}
              >
                {prefix}
                <b>{status}</b>
              </span>
            )
          })}
        </div>
        <h1>SYSTEM OFFLINE</h1>
        <p className="note">check back soon.</p>
        <p className="prompt" aria-hidden="true">
          $ <span className="cursor" />
        </p>
      </div>
    </main>
  )
}
