import type { SVGProps } from 'react'

const base = (p: SVGProps<SVGSVGElement>) => ({
  width: 18,
  height: 18,
  viewBox: '0 0 18 18',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.5,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
  ...p
})

export const SidebarIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <rect x="2.5" y="3.5" width="13" height="11" rx="2" />
    <path d="M7 3.5v11" />
  </svg>
)

export const NewIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M9 4v10M4 9h10" />
  </svg>
)

export const SkillIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M3 15 11 7" />
    <path d="m10 5 1-2.5L12 5l2.5 1L12 7l-1 2.5L10 7 7.5 6z" />
    <path d="M14.5 11.5v3M13 13h3" />
  </svg>
)

export const EyeIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M1.75 9S4.5 4 9 4s7.25 5 7.25 5S13.5 14 9 14 1.75 9 1.75 9Z" />
    <circle cx="9" cy="9" r="2.25" />
  </svg>
)

export const PenIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M11.5 3.5 14.5 6.5 6 15H3v-3z" />
  </svg>
)

/** Settings: two slider tracks with knobs, so it reads as "controls", not a sun. */
export const SlidersIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M2.75 5.5h5.5M12.25 5.5h3M2.75 12.5h2.5M9.25 12.5h6" />
    <circle cx="10.25" cy="5.5" r="2" />
    <circle cx="7.25" cy="12.5" r="2" />
  </svg>
)

export const CloseIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="m4.5 4.5 9 9M13.5 4.5l-9 9" />
  </svg>
)

export const MoreIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <circle cx="4" cy="9" r="0.6" fill="currentColor" />
    <circle cx="9" cy="9" r="0.6" fill="currentColor" />
    <circle cx="14" cy="9" r="0.6" fill="currentColor" />
  </svg>
)

export const FolderIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M2.5 5.5v7a1.5 1.5 0 0 0 1.5 1.5h10a1.5 1.5 0 0 0 1.5-1.5V7A1.5 1.5 0 0 0 14 5.5H9L7.5 4H4A1.5 1.5 0 0 0 2.5 5.5Z" />
  </svg>
)

export const StackIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <rect x="3" y="3" width="12" height="12" rx="2" />
    <path d="M6 7h6M6 10h4" />
  </svg>
)

export const ChevronIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="m5.5 7.5 3.5 3.5 3.5-3.5" />
  </svg>
)

export const TrashIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M3.5 5h11M7.5 5V3.5h3V5M5 5l.75 9.5h6.5L13 5" />
  </svg>
)

export const GlobeIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <circle cx="9" cy="9" r="6.25" />
    <path d="M2.75 9h12.5M9 2.75c1.75 1.75 2.5 3.9 2.5 6.25S10.75 13.5 9 15.25C7.25 13.5 6.5 11.35 6.5 9S7.25 4.5 9 2.75Z" />
  </svg>
)

export const CopyIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <rect x="6.5" y="6.5" width="8" height="8" rx="1.75" />
    <path d="M11.5 4.25V4.5A1.5 1.5 0 0 0 10 3H5a1.75 1.75 0 0 0-1.75 1.75v5A1.5 1.5 0 0 0 4.5 11.5h.25" />
  </svg>
)

export const CheckIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="m4 9.5 3.25 3.25L14 6" />
  </svg>
)

/** Vaporize: a lightning bolt. */
export const ZapIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M10.25 2.25 4.5 10h4.25l-1 5.75L13.5 8H9.25l1-5.75Z" />
  </svg>
)
