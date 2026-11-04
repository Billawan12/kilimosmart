import { useLang } from '../i18n'

export default function PageHeader({ title, children, actions }) {
  const { t } = useLang()
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-2xl">
        <h1 className="font-display text-3xl font-bold leading-tight tracking-tight sm:text-[2.1rem]">{typeof title === 'string' ? t(title) : title}</h1>
        {children && <p className="mt-2 text-[15px] leading-relaxed text-muted">{typeof children === 'string' ? t(children) : children}</p>}
      </div>
      {actions}
    </header>
  )
}
