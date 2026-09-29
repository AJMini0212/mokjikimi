'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Icon } from './Icon'

export function Header() {
  const inRoom = usePathname().startsWith('/room')
  return <header className="site-header">
    <div className="header-inner">
      <Link href="/" className="brand"><span className="brand-mark"><Icon name="leaf" size={24} /></span><span>목지키미<span className="brand-dot">.</span></span></Link>
      <div className="header-context"><span className="header-divider" /><span>{inRoom ? '스터디룸' : '나를 위한 집중 공간'}</span></div>
      <span className="demo-badge"><span />베타</span>
    </div>
  </header>
}
