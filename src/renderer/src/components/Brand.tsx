import logoUrl from '../assets/brand/logo.svg'

/** The app logo (white mark, see logo/) on a brand-coloured tile. */
export function Brand({ size = 36 }: { size?: number }) {
  return (
    <span
      className="grid shrink-0 place-items-center rounded-[28%] bg-gradient-to-br from-accent to-[#5b3df5] shadow-card"
      style={{ width: size, height: size }}
    >
      <img src={logoUrl} width={size * 0.78} height={size * 0.78} alt="" draggable={false} className="select-none" />
    </span>
  )
}
