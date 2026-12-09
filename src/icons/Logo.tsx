import clsx from 'clsx'
import React from 'react'

type LogoProps = {
  width?: number
  height?: number
  className?: string
}

export function Logo({ width = 28, height = 28, className }: LogoProps) {
  return (
    <img
      src="/images/leitmotif-logo.png"
      alt="Leitmotif"
      width={width}
      height={height}
      className={clsx(
        'inline-block shrink-0 object-contain select-none dark:brightness-0 dark:invert',
        className,
      )}
    />
  )
}

export default Logo
