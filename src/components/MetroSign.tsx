import { lineClass } from '../data/networks'

/** La M rossa e accanto le linee, ognuna con il suo colore */
export function MetroSign({ lines }: { lines: string[] }) {
  return (
    <span className="metro-sign" role="img" aria-label={`Metro ${lines.join(' e ')}`}>
      <b className="metro">M</b>
      {lines.map((line) => (
        <b key={line} className={lineClass(line)}>
          {line}
        </b>
      ))}
    </span>
  )
}
