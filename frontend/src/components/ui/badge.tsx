import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors',
  {
    variants: {
      variant: {
        default: 'bg-brand-navy text-white',
        teal: 'bg-brand-teal-soft text-brand-teal border border-brand-teal/15',
        amber: 'bg-brand-amber-soft text-amber-800 border border-amber-200/80',
        neutral: 'bg-slate-100 text-slate-700',
        outline: 'border border-slate-200 bg-white text-slate-700',
        dark: 'bg-white/10 text-slate-100 border border-white/15',
      },
    },
    defaultVariants: {
      variant: 'neutral',
    },
  },
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />
}

export { Badge }
