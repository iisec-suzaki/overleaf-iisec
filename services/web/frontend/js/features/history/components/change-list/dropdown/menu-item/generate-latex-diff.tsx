import { useTranslation } from 'react-i18next'
import DropdownMenuItem from '@/shared/components/dropdown/dropdown-menu-item'
import MaterialIcon from '@/shared/components/material-icon'
import { useGenerateLatexDiff } from '@/features/history/context/generate-latex-diff'

type GenerateLatexDiffItemProps = {
  fromV: number
  toV: number
  closeDropdown: () => void
}

function GenerateLatexDiffItem({
  fromV,
  toV,
  closeDropdown,
}: GenerateLatexDiffItemProps) {
  const { t } = useTranslation()
  const { openGenerateDiff } = useGenerateLatexDiff()
  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation()
    closeDropdown()
    openGenerateDiff({ fromV, toV })
  }
  return (
    <DropdownMenuItem
      as="button"
      leadingIcon={
        <MaterialIcon type="code" className="history-dropdown-icon" />
      }
      onClick={handleClick}
      className="dropdown-item-material-icon-small history-generate-latex-diff"
    >
      {t('history_generate_latex_diff')}
    </DropdownMenuItem>
  )
}

export default GenerateLatexDiffItem
