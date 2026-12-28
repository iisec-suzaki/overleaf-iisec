type LatexDiffIconProps = {
  title?: string
  open?: boolean
  className?: string
  size?: string | number
}

/** LaTeX Diff 比較タブ・生成ボタンで共通に使う、書類＋差分記号のアイコン。 */
export default function LatexDiffIcon({
  title = 'LaTeX Diff',
  open = false,
  className,
  size = 20,
}: LatexDiffIconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      role="img"
      aria-label={title}
      fill="none"
      stroke="currentColor"
      strokeWidth={open ? 2.2 : 1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M14 2.5H6a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8.5zM14 2.5v6h6" />
      <path d="M7.5 10h5m-2.5-2.5v5M9 17h6" />
    </svg>
  )
}
