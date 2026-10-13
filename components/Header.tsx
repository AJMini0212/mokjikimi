'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Icon } from './Icon'

export function Header() {
  const pathname = usePathname()
  const context = pathname.startsWith('/room') ? '스터디룸' : pathname.startsWith('/dashboard') ? '나의 자세 기록' : '나를 위한 집중 공간'
  return <header className="site-header">
    <div className="header-inner">
      <Link href="/" className="brand"><span className="brand-mark"><Icon name="leaf" size={24} /></span><span>목지키미<span className="brand-dot">.</span></span></Link>
      <div className="header-context"><span className="header-divider" /><span>{context}</span></div>
      <Link href="/dashboard" className="header-link" aria-current={pathname.startsWith('/dashboard') ? 'page' : undefined}><Icon name="clock" size={16} />내 기록</Link>
      <span className="demo-badge"><span />베타</span>
    </div>
  </header>
}
