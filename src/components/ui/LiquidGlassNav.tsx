import React from 'react';
import {
  Books,
  Cards,
  UserCircle,
  Plus,
  Play,
  ArrowsClockwise,
} from '@phosphor-icons/react';

export type MainTab = 'bookshelf' | 'study' | 'me';

interface LiquidGlassNavProps {
  activeTab: MainTab;
  onSelectTab: (tab: MainTab) => void;
  onOrbAction: () => void;
  hidden?: boolean;
}

const TABS: Array<{ id: MainTab; label: string; Icon: typeof Books }> = [
  { id: 'bookshelf', label: '书架', Icon: Books },
  { id: 'study', label: '背书', Icon: Cards },
  { id: 'me', label: '我的', Icon: UserCircle },
];

/**
 * Apple Maps iOS 26 / Google Play floating Split-Pill Liquid Glass navigation bar
 * with spring sliding inner droplet and detached circular Action Orb.
 */
export const LiquidGlassNav: React.FC<LiquidGlassNavProps> = ({
  activeTab,
  onSelectTab,
  onOrbAction,
  hidden = false,
}) => {
  const activeIdx = TABS.findIndex((t) => t.id === activeTab);
  const orbAria =
    activeTab === 'bookshelf' ? '导入资料' : activeTab === 'study' ? '开始复习' : '同步备份';

  return (
    <div
      aria-hidden={hidden}
      className={`fixed inset-x-0 bottom-0 z-40 flex items-center justify-center gap-2.5 sm:gap-3 px-3 sm:px-4 pb-safe pointer-events-none ${
        hidden ? 'translate-y-28 opacity-0' : 'translate-y-0 opacity-100'
      }`}
      style={{
        paddingBottom: 'max(18px, env(safe-area-inset-bottom))',
        transition: 'transform 480ms var(--ease-damped), opacity 380ms ease',
      }}
    >
      {/* Hidden subtle SVG edge refraction filter for browsers supporting filter urls */}
      <svg width="0" height="0" className="absolute pointer-events-none" aria-hidden="true">
        <defs>
          <filter id="nav-refract" x="-5%" y="-5%" width="110%" height="110%">
            <feTurbulence type="fractalNoise" baseFrequency="0.014" numOctaves="1" result="n" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale="1.5" />
          </filter>
        </defs>
      </svg>

      {/* Main 3-tab Liquid Glass capsule */}
      <nav
        aria-label="主导航"
        className="liquid-glass pointer-events-auto relative flex items-center h-[52px] sm:h-14 p-[5px] rounded-full shrink-0"
      >
        {/* Sliding inner translucent droplet */}
        <span
          aria-hidden="true"
          className="absolute top-[5px] bottom-[5px] left-[5px] rounded-full pointer-events-none"
          style={{
            width: 'calc((100% - 10px) / 3)',
            background: 'var(--accent-soft)',
            transform: `translateX(${activeIdx * 100}%)`,
            transition: 'transform 500ms var(--ease-spring)',
          }}
        />

        {TABS.map(({ id, label, Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              aria-current={isActive ? 'page' : undefined}
              className="relative z-10 flex flex-col items-center justify-center w-[70px] sm:w-[82px] h-full rounded-full cursor-pointer transition-colors duration-300 focus:outline-none focus-visible:ring-2"
              style={{
                color: isActive ? 'var(--accent)' : 'var(--ink-secondary)',
              }}
            >
              <Icon
                size={21}
                weight={isActive ? 'fill' : 'regular'}
                style={{
                  transform: isActive ? 'scale(1.06)' : 'scale(1)',
                  transition: 'transform 360ms var(--ease-spring)',
                }}
              />
              <span
                className="leading-none mt-0.5 whitespace-nowrap"
                style={{ fontSize: '13px', fontWeight: isActive ? 600 : 400 }}
              >
                {label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Detached Liquid Glass Action Pill */}
      <button
        type="button"
        onClick={onOrbAction}
        aria-label={orbAria}
        title={orbAria}
        className="liquid-glass pointer-events-auto flex items-center justify-center gap-1.5 h-[52px] sm:h-14 px-3.5 sm:px-4 rounded-full cursor-pointer active:scale-92 focus:outline-none focus-visible:ring-2 whitespace-nowrap shrink-0"
        style={{ color: 'var(--accent)' }}
      >
        <span key={activeTab} className="animate-orb-morph flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0">
          {activeTab === 'bookshelf' && (
            <>
              <Plus size={19} weight="bold" className="shrink-0" />
              <span className="font-medium leading-none whitespace-nowrap shrink-0" style={{ fontSize: '13px' }}>导入</span>
            </>
          )}
          {activeTab === 'study' && (
            <>
              <Play size={18} weight="fill" className="shrink-0" />
              <span className="font-medium leading-none whitespace-nowrap shrink-0" style={{ fontSize: '13px' }}>复习</span>
            </>
          )}
          {activeTab === 'me' && (
            <>
              <ArrowsClockwise size={18} weight="regular" className="shrink-0" />
              <span className="font-medium leading-none whitespace-nowrap shrink-0" style={{ fontSize: '13px' }}>同步</span>
            </>
          )}
        </span>
      </button>
    </div>
  );
};
