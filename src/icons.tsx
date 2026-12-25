import React from "react";

export interface IconProps { className?: string; }

const S: React.FC<{ className?: string; children: React.ReactNode }> = ({ className = "h-[15px] w-[15px]", children }) => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">{children}</svg>
);

export const IconSidebar: React.FC<IconProps> = (p) => <S {...p}><rect x="1.75" y="2.5" width="12.5" height="11" rx="2.2" /><path d="M6 2.75v10.5M3.6 5.2h1M3.6 7.4h1" /></S>;
export const IconCompose: React.FC<IconProps> = (p) => <S {...p}><path d="M7.5 3H3.8A1.8 1.8 0 0 0 2 4.8v7.4A1.8 1.8 0 0 0 3.8 14h7.4a1.8 1.8 0 0 0 1.8-1.8V8.5" /><path d="M11.9 2.1a1.4 1.4 0 0 1 2 2L8.3 9.7l-2.5.6.6-2.5 5.5-5.7Z" /></S>;
export const IconFolder: React.FC<IconProps> = (p) => <S {...p}><path d="M2 4.4A1.4 1.4 0 0 1 3.4 3h2.9c.4 0 .8.2 1.1.5l.8.9h4.4A1.4 1.4 0 0 1 14 5.8v6.3a1.4 1.4 0 0 1-1.4 1.4H3.4A1.4 1.4 0 0 1 2 12.1V4.4Z" /></S>;
export const IconFolderOpen: React.FC<IconProps> = (p) => <S {...p}><path d="M2 11.8V4.4A1.4 1.4 0 0 1 3.4 3h2.8c.4 0 .8.2 1.1.5l.8.9h4.5a1.4 1.4 0 0 1 1.4 1.4v1.2" /><path d="M2.2 12.2 3.6 7h10.7l-1.4 5.2a1.2 1.2 0 0 1-1.1.8H3.3a1.1 1.1 0 0 1-1.1-.8Z" /></S>;
export const IconFolderPlus: React.FC<IconProps> = (p) => <S {...p}><path d="M2 4.4A1.4 1.4 0 0 1 3.4 3h2.9c.4 0 .8.2 1.1.5l.8.9h4.4A1.4 1.4 0 0 1 14 5.8v6.3a1.4 1.4 0 0 1-1.4 1.4H3.4A1.4 1.4 0 0 1 2 12.1V4.4Z" /><path d="M8 7.2v3.6M6.2 9h3.6" /></S>;
export const IconDoc: React.FC<IconProps> = (p) => <S {...p}><path d="M4 2h5.2L12.5 5.3V13a1.2 1.2 0 0 1-1.2 1.2H4A1.2 1.2 0 0 1 2.8 13V3.2A1.2 1.2 0 0 1 4 2Z" /><path d="M9 2.2v3.1h3.2M5.2 8.2h5.6M5.2 10.8h3.8" /></S>;
export const IconSlide: React.FC<IconProps> = (p) => <S {...p}><rect x="2" y="2.8" width="12" height="8.4" rx="1.6" /><path d="M8 11.2v2.3M5.5 13.5h5M6.8 5.5l2.8 1.5-2.8 1.5V5.5Z" /></S>;
export const IconSearch: React.FC<IconProps> = (p) => <S {...p}><circle cx="7.2" cy="7.2" r="4.4" /><path d="m10.5 10.5 3 3" /></S>;
export const IconChevronRight: React.FC<IconProps> = (p) => <S {...p}><path d="m6 3.8 4.2 4.2L6 12.2" /></S>;
export const IconChevronDown: React.FC<IconProps> = (p) => <S {...p}><path d="m3.8 6 4.2 4.2L12.2 6" /></S>;
export const IconChevronLeft: React.FC<IconProps> = (p) => <S {...p}><path d="M10 3.8 5.8 8 10 12.2" /></S>;
export const IconChevronUp: React.FC<IconProps> = (p) => <S {...p}><path d="M3.8 10 8 5.8 12.2 10" /></S>;
export const IconPlay: React.FC<IconProps> = (p) => <S {...p}><path d="M4.5 3.2 12.6 8l-8.1 4.8V3.2Z" /></S>;
export const IconSun: React.FC<IconProps> = (p) => <S {...p}><circle cx="8" cy="8" r="2.8" /><path d="M8 1.8v1.5M8 12.7v1.5M1.8 8h1.5M12.7 8h1.5M3.6 3.6l1.1 1.1M11.3 11.3l1.1 1.1M12.4 3.6l-1.1 1.1M4.7 11.3l-1.1 1.1" /></S>;
export const IconMoon: React.FC<IconProps> = (p) => <S {...p}><path d="M13.2 10.2A5.5 5.5 0 0 1 5.8 2.8a5.6 5.6 0 1 0 7.4 7.4Z" /></S>;
export const IconMonitor: React.FC<IconProps> = (p) => <S {...p}><rect x="1.8" y="2.6" width="12.4" height="8.4" rx="1.6" /><path d="M5.4 13.4h5.2M8 11v2.4" /></S>;
export const IconSliders: React.FC<IconProps> = (p) => <S {...p}><path d="M2.5 5h11M2.5 11h11" /><circle cx="6" cy="5" r="1.7" fill="var(--card)" /><circle cx="10.2" cy="11" r="1.7" fill="var(--card)" /></S>;
export const IconPlus: React.FC<IconProps> = (p) => <S {...p}><path d="M8 3.2v9.6M3.2 8h9.6" /></S>;
export const IconMinus: React.FC<IconProps> = (p) => <S {...p}><path d="M3.5 8h9" /></S>;
export const IconClose: React.FC<IconProps> = (p) => <S {...p}><path d="m4.2 4.2 7.6 7.6M11.8 4.2l-7.6 7.6" /></S>;
export const IconMore: React.FC<IconProps> = (p) => <S {...p}><circle cx="4" cy="8" r="1" fill="currentColor" stroke="none" /><circle cx="8" cy="8" r="1" fill="currentColor" stroke="none" /><circle cx="12" cy="8" r="1" fill="currentColor" stroke="none" /></S>;
export const IconCheck: React.FC<IconProps> = (p) => <S {...p}><path d="m3.2 8.3 3.1 3.1 6.5-6.8" /></S>;
export const IconTrash: React.FC<IconProps> = (p) => <S {...p}><path d="M3 4.5h10M6.2 4.5V3.2c0-.5.4-.9.9-.9h1.8c.5 0 .9.4.9.9v1.3M4.4 4.5l.6 8.2c0 .7.6 1.2 1.3 1.2h3.4c.7 0 1.2-.5 1.3-1.2l.6-8.2" /></S>;
export const IconExternal: React.FC<IconProps> = (p) => <S {...p}><path d="M6.5 3.5H3.8A1.3 1.3 0 0 0 2.5 4.8v7.4a1.3 1.3 0 0 0 1.3 1.3h7.4a1.3 1.3 0 0 0 1.3-1.3V9.5M9.5 2.5h4v4M13.3 2.7 7.5 8.5" /></S>;
export const IconEye: React.FC<IconProps> = (p) => <S {...p}><path d="M1.8 8s2.3-4.2 6.2-4.2S14.2 8 14.2 8s-2.3 4.2-6.2 4.2S1.8 8 1.8 8Z" /><circle cx="8" cy="8" r="1.9" /></S>;
export const IconEyeOff: React.FC<IconProps> = (p) => <S {...p}><path d="M2.5 2.5 13.5 13.5M6.7 6.8a1.9 1.9 0 0 0 2.5 2.5M4.2 4.5C2.7 5.6 1.8 8 1.8 8s2.3 4.2 6.2 4.2c1.4 0 2.6-.5 3.6-1.2M6.2 3.9c.6-.1 1.2-.1 1.8-.1 3.9 0 6.2 4.2 6.2 4.2a10.4 10.4 0 0 1-1.9 2.6" /></S>;
export const IconImage: React.FC<IconProps> = (p) => <S {...p}><rect x="2.2" y="2.8" width="11.6" height="10.4" rx="1.8" /><circle cx="5.7" cy="6.1" r="1.1" /><path d="m3 12 3.5-3.4a1 1 0 0 1 1.4 0L10 10.7l1.4-1.3a1 1 0 0 1 1.4 0L13.8 10.5" /></S>;
export const IconGrid: React.FC<IconProps> = (p) => <S {...p}><rect x="2.3" y="2.3" width="4.6" height="4.6" rx="1" /><rect x="9.1" y="2.3" width="4.6" height="4.6" rx="1" /><rect x="2.3" y="9.1" width="4.6" height="4.6" rx="1" /><rect x="9.1" y="9.1" width="4.6" height="4.6" rx="1" /></S>;
export const IconExpand: React.FC<IconProps> = (p) => <S {...p}><path d="M10 2.5h3.5V6M6 13.5H2.5V10M13.3 2.7 9.5 6.5M2.7 13.3 6.5 9.5" /></S>;
export const IconType: React.FC<IconProps> = (p) => <S {...p}><path d="M3 3.5V2.8h10v.7M8 2.8v10.4M5.8 13.2h4.4" /></S>;
export const IconUpload: React.FC<IconProps> = (p) => <S {...p}><path d="M8 10.8V3.2M5 5.8 8 2.8l3 3M2.8 10.8v1.4a1.3 1.3 0 0 0 1.3 1.3h7.8a1.3 1.3 0 0 0 1.3-1.3v-1.4" /></S>;
export const IconSplit: React.FC<IconProps> = (p) => <S {...p}><rect x="1.8" y="2.5" width="12.4" height="11" rx="2" /><path d="M8 2.7v10.6" /></S>;
export const IconExport: React.FC<IconProps> = (p) => <S {...p}><path d="M8 9.6V2.4M5.3 5 8 2.3 10.7 5M3.2 8.2v4a1.4 1.4 0 0 0 1.4 1.4h6.8a1.4 1.4 0 0 0 1.4-1.4v-4" /></S>;
export const IconPalette: React.FC<IconProps> = (p) => <S {...p}><path d="M8 2a6 6 0 0 0 0 12 1.3 1.3 0 0 0 1.3-1.3c0-.3-.1-.6-.3-.9-.2-.3-.2-.7 0-1 .2-.3.5-.4.9-.4h1.4A2.7 2.7 0 0 0 14 7.7C14 4.5 11.3 2 8 2Z" /><circle cx="5.3" cy="6.5" r=".75" fill="currentColor" stroke="none" /><circle cx="7.8" cy="4.8" r=".75" fill="currentColor" stroke="none" /><circle cx="10.5" cy="6.3" r=".75" fill="currentColor" stroke="none" /></S>;
export const IconCommand: React.FC<IconProps> = (p) => <S {...p}><path d="M5.2 3.5a1.7 1.7 0 1 0-1.7 1.7h9a1.7 1.7 0 1 0-1.7-1.7v9a1.7 1.7 0 1 0 1.7-1.7h-9a1.7 1.7 0 1 0 1.7 1.7v-9Z" /></S>;
export const IconFocus: React.FC<IconProps> = (p) => <S {...p}><path d="M2.5 5.2V3.6A1.1 1.1 0 0 1 3.6 2.5h1.6M10.8 2.5h1.6a1.1 1.1 0 0 1 1.1 1.1v1.6M13.5 10.8v1.6a1.1 1.1 0 0 1-1.1 1.1h-1.6M5.2 13.5H3.6a1.1 1.1 0 0 1-1.1-1.1v-1.6" /><path d="M5.2 8h5.6" /></S>;
export const IconCode: React.FC<IconProps> = (p) => <S {...p}><path d="M5.4 4.8 2.2 8l3.2 3.2M10.6 4.8 13.8 8l-3.2 3.2M8.8 3.6 7.2 12.4" /></S>;
export const IconSpinner: React.FC<IconProps> = ({ className = "h-3.5 w-3.5" }) => (
  <svg viewBox="0 0 16 16" fill="none" className={`animate-spin ${className}`} aria-hidden="true"><circle cx="8" cy="8" r="5.8" stroke="currentColor" strokeOpacity="0.25" strokeWidth="1.6" /><path d="M13.8 8a5.8 5.8 0 0 0-5.8-5.8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
);
