export type PublicInfoPageId = 'about' | 'community' | 'contact' | 'docs' | 'terms' | 'privacy';

export const PUBLIC_INFO_PATHS: Record<PublicInfoPageId, string> = {
  about: '/about',
  community: '/community',
  contact: '/contact',
  docs: '/docs',
  terms: '/terms',
  privacy: '/privacy',
};

export const PUBLIC_INFO_TITLES: Record<PublicInfoPageId, string> = {
  about: 'About — LYNQQ',
  community: 'Community — LYNQQ',
  contact: 'Contact — LYNQQ',
  docs: 'Documentation — LYNQQ',
  terms: 'Terms & Conditions — LYNQQ',
  privacy: 'Privacy Policy — LYNQQ',
};

export function resolvePublicInfoPageFromPath(pathname: string): PublicInfoPageId | null {
  const normalized = pathname.replace(/\/+$/, '').toLowerCase();
  switch (normalized) {
    case '/about':
      return 'about';
    case '/community':
      return 'community';
    case '/contact':
      return 'contact';
    case '/docs':
    case '/documentation':
      return 'docs';
    case '/terms':
    case '/terms-and-conditions':
      return 'terms';
    case '/privacy':
    case '/privacy-policy':
      return 'privacy';
    default:
      return null;
  }
}

export const SITE_CONTACT = {
  phoneDisplay: '+91 9692402032',
  phoneHref: 'tel:+919692402032',
  email: 'omprakashnahak9@gmail.com',
  emailHref: 'mailto:omprakashnahak9@gmail.com',
  grievanceContactName: 'Om Prakash Nahak',
  effectiveDate: 'December 2026',
} as const;

export const SITE_SOCIALS: ReadonlyArray<{
  id: 'linkedin' | 'x' | 'instagram';
  label: string;
  handle: string;
  href: string;
}> = [
  {
    id: 'linkedin',
    label: 'LINKEDIN',
    handle: 'linkedin.com/in/omprakashnahak',
    href: 'https://www.linkedin.com/in/omprakashnahak',
  },
  {
    id: 'x',
    label: 'X',
    handle: 'x.com',
    href: 'https://x.com',
  },
  {
    id: 'instagram',
    label: 'INSTAGRAM',
    handle: '@om_prakashnahak',
    href: 'https://www.instagram.com/om_prakashnahak/',
  },
];
