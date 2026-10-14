export default function PageHeader({ title, children, actions }) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-2xl">
        <h1 className="font-display text-3xl font-bold leading-tight tracking-tight sm:text-[2.1rem]">{title}</h1>
        {children && <p className="mt-2 text-[15px] leading-relaxed text-muted">{children}</p>}
      </div>
      {actions}
    </header>
  )
}
