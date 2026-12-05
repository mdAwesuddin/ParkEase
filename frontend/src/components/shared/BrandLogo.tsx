import { cn } from '@/lib/utils'

interface BrandLogoProps {
  variant?: 'dark' | 'light'
  className?: string
}

export function BrandLogo({ variant = 'dark', className }: BrandLogoProps) {
  const isLight = variant === 'light'

  return (
    <span className={cn('inline-flex items-center gap-2.5 select-none', className)}>
      <span
        className={cn(
          'relative flex h-9 w-9 items-center justify-center rounded-xl transition-transform duration-200',
          isLight ? 'bg-white text-brand-navy' : 'bg-brand-navy text-white',
        )}
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M6.5 19V5H13C16.2 5 18.4 7 18.4 10C18.4 13 16.2 15 13 15H10V19H6.5ZM10 12.1H12.7C14 12.1 14.8 11.3 14.8 10C14.8 8.7 14 7.9 12.7 7.9H10V12.1Z"
            fill="currentColor"
          />
          <circle cx="18.2" cy="17.8" r="2.6" fill="#0D9488" />
        </svg>
      </span>
      <span className="flex flex-col leading-none">
        <span
          className={cn(
            'font-heading text-lg font-extrabold tracking-tight',
            isLight ? 'text-white' : 'text-brand-navy',
          )}
        >
          Parq<span className="text-brand-teal">orbit</span>
        </span>
      </span>
    </span>
  )
}
