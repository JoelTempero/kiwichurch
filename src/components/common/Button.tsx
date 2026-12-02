import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Loader2 } from 'lucide-react'
import { cn } from '@/utils/cn'

type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger'
type ButtonSize = 'sm' | 'md' | 'lg'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  loading?: boolean
  icon?: ReactNode
  children: ReactNode
}

const variantClasses: Record<ButtonVariant, string> = {
  // forest-dark on terracotta is AA; white on terracotta is not
  primary: 'bg-terracotta text-forest-dark hover:bg-terracotta-light',
  secondary: 'bg-forest text-cream hover:bg-forest-light',
  outline: 'bg-transparent border-2 border-forest text-forest hover:bg-forest hover:text-cream',
  ghost: 'bg-transparent text-text-primary hover:bg-cream',
  danger: 'bg-red-600 text-white hover:bg-red-700'
}

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'pl-3 pr-5 py-1.5 text-sm',
  md: 'pl-5 pr-7 py-2.5 text-base',
  lg: 'pl-7 pr-9 py-3 text-lg'
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  icon,
  children,
  className,
  disabled,
  ...props
}: ButtonProps) {
  return (
    <button
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-leaf-sm font-body font-semibold transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-forest/40 focus-visible:ring-offset-2',
        variantClasses[variant],
        sizeClasses[size],
        className
      )}
      disabled={loading || disabled}
      {...props}
    >
      {loading ? (
        <>
          <Loader2 size={16} className="animate-spin" />
          Loading...
        </>
      ) : (
        <>
          {icon}
          {children}
        </>
      )}
    </button>
  )
}
