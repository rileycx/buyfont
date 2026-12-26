import type { Font } from '../types.js';

interface Directory {
  name: string;
  origin: string;
  path: string;
  terms: string;
  families: string[];
  metric?: Font['metric'];
  notes?: string[];
}
interface Store extends Directory {
  metric: NonNullable<Font['metric']>;
  license: 'Web' | 'Commercial';
  variable: string;
  cartOrigin?: string;
}

// Store-specific meanings and coverage come from the linked foundry, never the checkout platform.
export const stores: Record<string, Store> = {
  mass: {
    name: 'Mass-Driver',
    origin: 'https://mass-driver.com',
    path: '/typefaces/',
    terms: '/licensing',
    families: [
      'MD Nichrome',
      'MD Lórien',
      'MD Thermochrome',
      'MD IO',
      'MD UI',
      'MD System',
      'MD Primer',
      'MD Polychrome',
    ],
    metric: 'employees',
    license: 'Commercial',
    variable: 'Licensee Size',
    cartOrigin: 'https://store.mass-driver.com',
    notes: [
      'The commercial license includes web use. Count all staff employed by the licensee. More than 300 employees requires a custom quote.',
    ],
  },
  dopestype: {
    name: 'Dopestype',
    origin: 'https://www.dopestype.com',
    path: '/fonts/',
    terms: '/licenses',
    families: [
      'Paradisian Serif',
      'Postmark',
      'Gyroscope',
      'Chocolatier',
      'Monograf',
      'Astronoma',
      'Creolia',
      'Scope Serif',
    ],
    metric: 'monthlyVisitors',
    license: 'Web',
    variable: 'Monthly visitors',
    notes: [
      'The web license covers one website. Confirm the seller’s visitor counting method and the currency at checkout.',
    ],
  },
  domicile: {
    name: 'Domicile Foundry',
    origin: 'https://domicilefoundry.com',
    path: '/typefaces/',
    terms: '/eula',
    families: ['Rondeau', 'Chauffeur', 'Beltram Mono', 'Louche', 'Dolph', 'Beltram', 'Larsen'],
    metric: 'monthlyVisitors',
    license: 'Web',
    variable: 'max amount of visitors',
    cartOrigin: 'https://store.domicilefoundry.com',
    notes: [
      'For web-only use, choose monthly unique visitors. The broader Standard license uses a different metric.',
    ],
  },
  fort: {
    name: 'Fort Foundry',
    origin: 'https://fortfoundry.com',
    path: '/fonts/',
    terms: '/licenses',
    families: [
      'Spacefuzz',
      'Shuttleblock',
      'East Bay',
      'Middlewich',
      'Route Sans',
      'Scenic Sans',
      'Abolition',
      'Cambridge',
      'Beverly Drive',
      'Grandway',
      'Alkaline',
      'Redondo Ave',
      'Molfetta',
      'Fieldstone',
      'Chapman Ave',
      'Cinder',
      'Kodachrome',
      'Bearklaw',
      'Lowdrag',
      'Silverberg',
      'Termina',
      'Industry',
    ],
    metric: 'monthlyPageviews',
    license: 'Web',
    variable: 'Pageviews per Month',
    cartOrigin: 'https://store.fortfoundry.com',
    notes: ['Use monthly pageviews for the web license. Confirm the currency at checkout.'],
  },
};

const guides: Record<string, Directory> = {
  hal: {
    name: 'HAL Typefaces',
    origin: 'https://www.haltypefaces.com',
    path: '/typeface/',
    terms: '/licensing',
    families: [
      'HAL Casino',
      'HAL Matex',
      'HAL Gap',
      'HAL Timezone',
      'HAL Four Grotesk',
      'HAL Magic',
      'HAL Typepad',
      'HAL Colant',
      'HAL Repost',
      'HAL Twins',
    ],
    metric: 'employees',
    notes: ['Check the license owner’s total company size for this license.'],
  },
  arrow: {
    name: 'ArrowType',
    origin: 'https://www.arrowtype.com',
    path: '/',
    terms: '/licensing',
    families: ['Name Sans', 'Name Mono', 'Kyrios', 'Lang', 'Lang Gothic'],
  },
  jtd: {
    name: 'JTD Type Foundry',
    origin: 'https://jtdtype.com',
    path: '/typeface/',
    terms: '',
    families: [
      'Array',
      'Chapman',
      'Cresta',
      'Elfreth',
      'Enfilade',
      'Essonnes',
      'Garvis',
      'Gastromond',
      'Oculi',
      'Parabolica',
      'Stack',
      'Transducer',
      'Ultramega',
    ],
    notes: ['Check both the desktop and website limits in the bundled offer.'],
  },
  general: {
    name: 'General Type Studio',
    origin: 'https://www.generaltypestudio.com',
    path: '/fonts/',
    terms: '/licenses',
    families: ['Cambon', 'Pilat', 'Mier', 'General Grotesque', 'Nysé', 'Radion', 'Aro', 'Senes'],
  },
  simonson: {
    name: 'Mark Simonson Studio',
    origin: 'https://www.marksimonson.com',
    path: '/fonts/view/',
    terms: '',
    families: ['Proxima Nova', 'Proxima Nova Arabic', 'Proxima Nova Devanagari'],
    metric: 'monthlyPageviews',
    notes: ['Check the seller’s Web License Terms and use the project’s monthly pageviews.'],
  },
};

export function moreListings(): Font[] {
  return Object.entries({ ...stores, ...guides }).flatMap(([key, shop]) =>
    shop.families.map((family): Font => {
      const slug = family
        .replace(/^HAL /, '')
        .normalize('NFKD')
        .replace(/\p{M}/gu, '')
        .replaceAll(' ', '-')
        .toLowerCase();
      const url =
        shop.origin + shop.path + (key === 'jtd' ? family : slug) + (key === 'simonson' ? '/' : '');
      return {
        family,
        url,
        seller: shop.name,
        id: (stores[key] ? 'fontdue:' : 'foundry:') + key + ':' + slug,
        source: 'foundry',
        metric: shop.metric,
        termsUrl: shop.terms ? shop.origin + shop.terms : undefined,
        notes: shop.notes,
      };
    }),
  );
}
