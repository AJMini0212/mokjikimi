import { Icon } from './Icon'

export function Header({ inRoom }: { inRoom: boolean }) {
  return <header className="site-header">
    <div className="header-inner">
      <div className="brand"><span className="brand-mark"><Icon name="leaf" size={24} /></span><span>목지키미<span className="brand-dot">.</span></span></div>
      <div className="header-context"><span className="header-divider" /><span>{inRoom ? '스터디룸' : '나를 위한 집중 공간'}</span></div>
      <span className="demo-badge"><span />로컬 데모</span>
    </div>
  </header>
}
