import { SquareBackground } from '@/components/ui/square-background';

interface SagasSkeletonProps {
  variant?: 'catalog' | 'details';
}

/**
 * Squelette propre à l'univers Sagas. Il évite le passage brutal
 * squelette noir générique → squelette vert → contenu vert.
 */
const SagasSkeleton = ({ variant = 'catalog' }: SagasSkeletonProps) => (
  <SquareBackground
    squareSize={48}
    borderColor="rgba(52, 211, 153, 0.055)"
    className="min-h-screen w-full bg-[#07100c] text-white"
    aria-hidden="true"
  >
    <div className="mx-auto w-full max-w-[1720px] px-4 pb-20 pt-6 sm:px-7 lg:px-10">
      {variant === 'details' ? (
        <>
          <div className="mb-6 h-9 w-24 animate-pulse rounded-full bg-white/[0.05]" />
          <div className="h-[340px] animate-pulse rounded-[26px] border border-white/5 bg-white/[0.035]" />
          <div className="mt-10 h-7 w-48 animate-pulse rounded bg-white/[0.06]" />
          <div className="mt-4 flex gap-4 overflow-hidden">
            {[1, 2, 3, 4, 5].map((item) => (
              <div key={item} className="h-[280px] w-[184px] flex-none animate-pulse rounded-2xl bg-white/[0.045]" />
            ))}
          </div>
        </>
      ) : (
        <div className="space-y-9 animate-skeleton-fade">
          <div className="h-[330px] animate-pulse rounded-[26px] border border-white/5 bg-white/[0.035]" />
          {[1, 2, 3].map((row) => (
            <div key={row}>
              <div className="mb-4 h-6 w-48 animate-pulse rounded bg-white/[0.06]" />
              <div className="flex gap-4 overflow-hidden">
                {[1, 2, 3, 4, 5, 6].map((card) => (
                  <div key={card} className="h-[250px] w-[164px] flex-none animate-pulse rounded-2xl bg-white/[0.045]" />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  </SquareBackground>
);

export default SagasSkeleton;
