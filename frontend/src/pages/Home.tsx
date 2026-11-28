import { useRef } from 'react';

import { EditorialFooter } from '@/features/home/EditorialFooter';
import { ExclusiveServicesSection } from '@/features/home/ExclusiveServicesSection';
import { FeaturedRoutesSection } from '@/features/home/FeaturedRoutesSection';
import { ManifestoVideoSection } from '@/features/home/ManifestoVideoSection';
import { ScrollBusTrail } from '@/features/home/ScrollBusTrail';
import { ScrollFrames } from '@/features/hero-scroll/ScrollFrames';

export function Home() {
  const postHeroRef = useRef<HTMLDivElement | null>(null);

  return (
    <div>
      <ScrollFrames />

      <div ref={postHeroRef} className="relative overflow-x-clip">
        <ScrollBusTrail containerRef={postHeroRef} />

        <div className="relative z-10">
          <ManifestoVideoSection />
          <FeaturedRoutesSection />

          <div className="mx-auto mt-28 w-full max-w-[1440px] px-6 md:mt-36 md:pr-14 md:pl-24">
            <ExclusiveServicesSection />
            <div className="mt-28 md:mt-36">
              <EditorialFooter />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
