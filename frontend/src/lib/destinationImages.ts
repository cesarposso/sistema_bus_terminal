export interface DestinationMedia {
  src: string;
  alt: string;
}

const FALLBACK_MEDIA: DestinationMedia = {
  src: '/frames/ezgif-frame-180.jpg',
  alt: 'Bus intermunicipal Viajando ya en ruta',
};

const DESTINATION_MEDIA_MAP: Record<string, DestinationMedia> = {
  bogota: {
    src: '/images/destinos/bogota.jpg',
    alt: 'Vista panorámica de Bogotá desde el Cerro de Monserrate',
  },
  medellin: {
    src: '/images/destinos/medellin.jpg',
    alt: 'Panorámica del Valle de Aburrá en Medellín, Colombia',
  },
  cartagena: {
    src: '/images/destinos/cartagena.jpg',
    alt: 'Ciudad Amurallada de Cartagena de Indias junto al Caribe',
  },
  cali: {
    src: '/images/destinos/cali.jpg',
    alt: 'Iglesia La Ermita y arquitectura del centro de Cali',
  },
  barranquilla: {
    src: '/images/destinos/barranquilla.jpg',
    alt: 'Gran Malecón del Río en Barranquilla, Atlántico',
  },
  bucaramanga: {
    src: '/images/destinos/bucaramanga.jpg',
    alt: 'Panorámica urbana de Bucaramanga, Santander',
  },
  monteria: {
    src: '/images/destinos/monteria.jpg',
    alt: 'Ronda del Sinú en Montería, Córdoba',
  },
  valledupar: {
    src: '/images/destinos/valledupar.jpg',
    alt: 'Plaza Alfonso López en Valledupar, Cesar',
  },
};

function normalizeCityKey(city: string): string {
  return city
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

export function getDestinationMedia(cityName: string): DestinationMedia {
  const key = normalizeCityKey(cityName);
  return DESTINATION_MEDIA_MAP[key] ?? FALLBACK_MEDIA;
}
