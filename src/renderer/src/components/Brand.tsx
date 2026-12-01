import logoUrl from '../assets/brand/logo.svg'

/** The app logo. Replace `logo/logo.svg` at the repo root and run `npm run logo`. */
export function Brand({ size = 32 }: { size?: number }) {
  return <img src={logoUrl} width={size} height={size} alt="" draggable={false} className="select-none" />
}
